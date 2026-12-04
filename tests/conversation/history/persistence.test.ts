import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

async function run(database: string, body: string) {
  const program = `
    import { sequelize } from "@/database";
    import { archiveMessages, loadTranscript, commitDigest, deleteArchivedMessage } from "@/conversation/history/archive";
    import { recallConversation } from "@/conversation/history/recall";
    import { conversationMessage } from "@tests/fixtures/conversation";
    import { TranscriptMessage } from "@/conversation/history/model";
    const scope={guildId:"guild",channelId:"channel"};
    await sequelize.sync();
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit) throw new Error(stderr);
  return stdout.trim();
}

test("checkpoints survive restarts while originals remain searchable and pending replies remain verbatim", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-transcript-"));
  try {
    const database = path.join(dir, "test.sqlite");
    await run(database, `
      const messages=Array.from({length:90},(_,i)=>conversationMessage({id:String(i).padStart(4,"0"),content:"chess engine "+i,createdAt:new Date(1700000000000+i*1000).toISOString()}));
      await archiveMessages(scope,messages);
      const state=await loadTranscript(scope);
      await commitDigest(scope,state.version,{through:messages[60],digest:{summary:"A discussion of a chess engine",openThreads:[]},retainedIds:["0001"]});
    `);
    const output = await run(database, `
      const state=await loadTranscript(scope);
      if(state.messages.length!==30 || state.messages[0].id!=="0001" || !state.digest)throw new Error("Checkpoint not restored");
      const recalled=await recallConversation(scope,{query:"",messageId:"0002"});
      if(recalled[0]?.content!=="chess engine 2")throw new Error("Original archive missing");
      if((await recallConversation({...scope,guildId:"other"},{query:"chess"})).length)throw new Error("Cross-guild leak");
      if((await recallConversation({...scope,channelId:"other"},{query:"chess"})).length)throw new Error("Cross-channel leak");
      const expanded=await loadTranscript(scope,["0002"]);
      if(!expanded.messages.some(message=>message.id==="0002"))throw new Error("Compacted reply target unavailable");
      console.log("restored");
    `);
    expect(output).toBe("restored");
  } finally { await rm(dir, { recursive: true }); }
});

test("edits and deletions invalidate covered summaries and stale compaction cannot commit", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-transcript-"));
  try {
    const output = await run(path.join(dir, "test.sqlite"), `
      const first=conversationMessage({id:"first",content:"old claim",createdAt:"2026-12-01T12:00:00.000Z"});
      await archiveMessages(scope,[first]);
      const original=await loadTranscript(scope);
      await archiveMessages(scope,[{...first,content:"corrected claim",lastEdit:{oldContent:"old claim",editedAt:"2026-12-01T12:01:00.000Z"}}]);
      if(await commitDigest(scope,original.version,{through:first,digest:{summary:"old claim",openThreads:[]},retainedIds:[]}))throw new Error("Stale commit accepted");
      await archiveMessages(scope,[first]);
      const edited=await loadTranscript(scope);
      if(edited.messages[0]?.content!=="corrected claim")throw new Error("Stale snapshot replaced edit");
      await commitDigest(scope,edited.version,{through:edited.messages[0],digest:{summary:"corrected claim",openThreads:[]},retainedIds:[]});
      await deleteArchivedMessage(scope,"first");
      await archiveMessages(scope,[first]);
      const deleted=await loadTranscript(scope);
      if(deleted.digest || deleted.messages.length)throw new Error("Deleted content resurrected");
      if((await recallConversation(scope,{query:"claim"})).length)throw new Error("Deleted content recalled");
      console.log("invalidated");
    `);
    expect(output).toBe("invalidated");
  } finally { await rm(dir, { recursive: true }); }
});


test("new tail messages do not invalidate an in-flight checkpoint, but backfilled earlier messages do", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-transcript-"));
  try {
    const output = await run(path.join(dir, "test.sqlite"), `
      const first=conversationMessage({id:"first",createdAt:"2026-12-01T12:00:00.000Z"});
      await archiveMessages(scope,[first]);
      const original=await loadTranscript(scope);
      await archiveMessages(scope,[conversationMessage({id:"tail",createdAt:"2026-12-01T12:01:00.000Z"})]);
      if(!await commitDigest(scope,original.version,{through:first,digest:{summary:"Earlier",openThreads:[]},retainedIds:[]}))throw new Error("A normal append rejected the checkpoint");
      const current=await loadTranscript(scope);
      if(current.messages[0]?.id!=="tail")throw new Error("Tail message lost");
      await archiveMessages(scope,[conversationMessage({id:"earlier",createdAt:"2026-12-01T11:00:00.000Z"})]);
      if(await commitDigest(scope,current.version,{through:current.messages[0],digest:{summary:"Stale",openThreads:[]},retainedIds:[]}))throw new Error("Late history accepted stale checkpoint");
      if((await loadTranscript(scope)).digest)throw new Error("Late history did not invalidate covered checkpoint");
      console.log("append-safe");
    `);
    expect(output).toBe("append-safe");
  } finally { await rm(dir, { recursive: true }); }
});
