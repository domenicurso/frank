import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function contextProcess(scenario: string) {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-context-"));
  const program = `
    import { mock } from "bun:test";
    let compactions=0;
    mock.module("@/conversation/history/compactor",()=>({compactTranscript:async options=>{
      compactions++;
      if(process.env.SCENARIO==="failure")throw new Error("provider unavailable");
      if(options.messages.some(m=>m.id==="0000" || m.id==="0001"))throw new Error("Pending exchange was compacted");
      return {summary:"Earlier chat about a chess engine; source "+options.messages[0].id,openThreads:[]};
    }}));
    const {sequelize}=await import("@/database");
    const {initializeFrankModels}=await import("@/database/stateStore");
    const {archiveMessages,loadTranscript,commitDigest}=await import("@/conversation/history/archive");
    const {prepareCharacterContext}=await import("@/conversation/history/context");
    const {TranscriptMessage}=await import("@/conversation/history/model");
    const {createConcern}=await import("@/scheduling/store");
    const {conversationMessage,conversationSnapshot}=await import("@tests/fixtures/conversation");
    initializeFrankModels();await sequelize.sync();
    const scope={guildId:"guild",channelId:"channel"};
    const large=process.env.SCENARIO!=="growing";
    const count=["compact","failure"].includes(process.env.SCENARIO)?900:process.env.SCENARIO==="routine"?180:process.env.SCENARIO==="growing"?30:process.env.SCENARIO==="medium"?20:110;
    const messages=Array.from({length:count},(_,i)=>conversationMessage({id:String(i).padStart(4,"0"),
      content:"chess engine "+i+(large?" word".repeat(120):""),createdAt:new Date(1700000000000+i*1000).toISOString()}));
    messages[1].replyToMessageId="0000";
    messages[3].replyToMessageId="0002";
    await archiveMessages(scope,messages);
    if(process.env.SCENARIO==="open")await commitDigest(scope,(await loadTranscript(scope)).version,{
      through:messages[70],retainedIds:[],digest:{summary:"Earlier chat",openThreads:[{
        messageId:"0003",authorId:messages[3].authorId,context:"Still unanswered"}]}});
    await createConcern({...scope,laneKey:"author:other",focusAuthorId:"other",sourceEventIds:[],sourceMessageIds:["0001"],
      reasonCode:"direct_mention",status:"queued"});
    const snapshot={...conversationSnapshot(),...scope,anchorMessageId:messages.at(-1).id,focusMessages:[messages.at(-1)],visibleMessages:messages.slice(-2)};
    const first=await prepareCharacterContext(snapshot,AbortSignal.timeout(5000));
    const state=await loadTranscript(scope);
    const next=conversationMessage({id:String(count).padStart(4,"0"),content:"next thought",createdAt:new Date(1700000000000+count*1000).toISOString()});
    await archiveMessages(scope,[next]);
    const second=["growing","failure"].includes(process.env.SCENARIO)?await prepareCharacterContext({...snapshot,anchorMessageId:next.id,
      visibleMessages:[next],focusMessages:[next]},AbortSignal.timeout(5000)):[];
    console.log(JSON.stringify({first,second,compactions,count,summary:state.digest?.summary??null,
      archived:await TranscriptMessage.count(),remaining:state.messages.length}));
    await sequelize.close();
  `;
  try {
    const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../../.."),
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(dir, "test.sqlite"), SCENARIO: scenario }, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit) throw new Error(stderr);
    const line = stdout.trim().split("\n").at(-1) ?? "";
    return z.object({ first: z.array(z.object({ role: z.string(), content: z.unknown() })), second: z.array(z.unknown()),
      compactions: z.number(), count: z.number(), summary: z.string().nullable(), archived: z.number(), remaining: z.number() }).parse(JSON.parse(line));
  } finally { await rm(dir, { recursive: true }); }
}

test("a small transcript appends new turns without rewriting its shared prefix", async () => {
  const result = await contextProcess("growing");
  expect(result.compactions).toBe(0);
  expect(result.first).toHaveLength(32);
  expect(JSON.stringify(result.first)).toContain("chess engine 0");
  expect(result.second.slice(0, -2)).toEqual(result.first.slice(0, -1));
  expect(result.archived).toBe(result.count + 1);
});

test("token pressure compacts older completed exchanges while retaining another person's pending reply and its parent", async () => {
  const result = await contextProcess("compact");
  expect(result.compactions).toBe(1);
  expect(result.summary).toContain("Earlier chat");
  expect(result.archived).toBe(result.count + 1);
  expect(result.remaining).toBeLessThan(result.count);
  expect(JSON.stringify(result.first)).toContain("chess engine 0");
  expect(JSON.stringify(result.first)).toContain("chess engine 1");
  expect(JSON.stringify(result.first)).toContain("chess engine 899");
  expect(JSON.stringify(result.first)).toContain("compaction is pending or failed");
});

test("a summarizer failure preserves the archive and serves a bounded request with an explicit context gap", async () => {
  const result = await contextProcess("failure");
  expect(result.summary).toBeNull();
  expect(result.compactions).toBe(1);
  expect(result.second.length).toBeGreaterThan(0);
  expect(result.remaining).toBe(result.count);
  expect(result.archived).toBe(result.count + 1);
  expect(JSON.stringify(result.first)).toContain("compaction is pending or failed");
  expect(JSON.stringify(result.first)).toContain("chess engine 0");
  expect(JSON.stringify(result.first)).toContain("chess engine 899");
});

test("a small conversation stays verbatim below the 12k budget", async () => {
  const result = await contextProcess("medium");
  expect(result.compactions).toBe(0);
  expect(result.remaining).toBe(result.count);
  expect(result.summary).toBeNull();
  expect(JSON.stringify(result.first)).toContain("chess engine 19");
});

test("checkpointed unanswered exchanges and their parents remain verbatim after the checkpoint boundary", async () => {
  const result = await contextProcess("open");
  const text = JSON.stringify(result.first);
  expect(text).toContain("chess engine 2");
  expect(text).toContain("chess engine 3");
  expect(text).not.toContain("chess engine 4 word");
  expect(result.archived).toBe(result.count + 1);
});

test("ordinary history above 12k compacts incrementally", async () => {
  const result = await contextProcess("routine");
  expect(result.compactions).toBe(1);
  expect(result.remaining).toBeLessThan(result.count);
  expect(result.archived).toBe(result.count + 1);
  expect(JSON.stringify(result.first)).toContain("chess engine 179");
});


test("a long transcript keeps at most 48 verbatim messages even when compaction fails", async () => {
  const result = await contextProcess("failure");
  const transcript = result.first.filter(message => typeof message.content === "string" && /^\[\d/.test(message.content));
  expect(transcript.length).toBeLessThanOrEqual(48);
  expect(transcript.length).toBeGreaterThan(0);
});
