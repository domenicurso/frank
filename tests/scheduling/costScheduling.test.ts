import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

const program = `
  import {mock,setSystemTime} from "bun:test";
  import {setTimeout as pause} from "node:timers/promises";
  let assessments=0,writes=0;
  mock.module("@/configuration/settings",()=>({getFrankGuildSettings:async()=>({enabled:true,
    attentionMode:"opportunistic",opportunismLevel:1,allowedMentions:true,allowedReplies:true,cooldownSeconds:0}),
    isFrankChannelAllowed:async()=>true}));
  mock.module("@/configuration/ignores",()=>({isUserIgnored:async()=>false}));
  mock.module("@/conversation/attentionClassifier",()=>({assessAttention:async()=>{
    assessments++;return {addressee:"frank",relation:"followup_to_frank",content:"unfinished",invitation:"none"};
  }}));
  mock.module("@/conversation/discordContext",()=>({hydrateConversation:async runtime=>runtime}));
  mock.module("@/media/library",()=>({retrieveArchivedGifs:async()=>[]}));
  mock.module("@/delivery/executor",()=>({abortAllActiveExecutions:async()=>{},getActiveExecutionState:()=>null,
    hasActiveExecution:()=>false,interruptLaneExecution:()=>{},executeStreamedBurstPlan:async()=>{writes++;throw new Error("Unexpected writer");}}));
  const {sequelize}=await import("@/database");
  const {initializeFrankModels,appendFrankEvent,getChannelRuntime}=await import("@/database/stateStore");
  const {upsertLaneWork,getChannelControl,FrankConcernRecord,FrankQueueItemRecord}=await import("@/scheduling/store");
  const {startFrankWorker,stopFrankWorker}=await import("@/scheduling/worker");
  const {conversationSnapshot}=await import("@tests/fixtures/conversation");
  const snapshots=await import("@/conversation/snapshot");
  const {spyOn}=await import("bun:test");
  spyOn(Math,"random").mockReturnValue(0.5);
  spyOn(snapshots,"buildResponseSnapshot").mockImplementation(async ({runtime,concern})=>({...conversationSnapshot(),
    ...runtime,id:"snapshot",anchorMessageId:concern.anchorMessageId,
    focusMessages:runtime.visibleMessages.filter(m=>concern.sourceMessageIds.includes(m.id)),
    attentionDecision:{reason:"continuation",shouldRespond:true,targetMessageId:concern.anchorMessageId,opportunismScore:1}}));
  initializeFrankModels();await sequelize.sync();
  async function until(predicate){
    for(let i=0;i<100;i++){if(await predicate())return;await pause(25);}
    throw new Error("Worker did not reach expected state");
  }
  async function send(channelId,id,mentionsBot=false,repliesToBot=false){
    const event={type:"message_create",eventKey:"message_create:"+id,guildId:"guild",channelId,
      messageId:id,authorId:"dom",authorName:"dom",authorUsername:"dom",content:"a substantive thought",
      mentionsBot,repliesToBot,replyToMessageId:repliesToBot?"bot-message":null,
      mentionsUserIds:[],mentionedUsers:[],mentionedChannels:[],replyPreview:null,attachments:[],createdAt:new Date().toISOString()};
    const eventId=await appendFrankEvent(event);
    const job=await upsertLaneWork("lane_update",{eventId},{guildId:"guild",channelId});
    await until(async()=>(await FrankQueueItemRecord.findByPk(job.id))?.state==="completed");
    return getChannelControl("guild",channelId);
  }
  startFrankWorker();await pause(100);
  ${"SCENARIO"}
  await stopFrankWorker();await pause(300);await sequelize.close();
`;

async function workerScenario(scenario: string): Promise<unknown> {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-cost-scheduling-"));
  try {
    const child = Bun.spawn([process.execPath, "--eval", program.replace("SCENARIO", scenario)], {
      cwd: path.join(import.meta.dir, "../.."),
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(dir, "test.sqlite") }, stdout: "pipe", stderr: "pipe",
    });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit) throw new Error(stderr);
    return JSON.parse(stdout.trim().split("\n").at(-1) ?? "");
  } finally { await rm(dir, { recursive: true }); }
}

test("direct and ambient bursts settle separately and a same-author continuation resets the deadline", async () => {
  const result = z.object({ directDelay: z.number(), replyDelay: z.number(), ambientDelay: z.number(),
    reset: z.number(), ids: z.array(z.string()), writes: z.number() }).parse(await workerScenario(`
    const direct=await send("direct","one",true);
    const directDelay=Date.parse(direct.pendingSettleAt)-Date.now();
    const reply=await send("reply","reply",false,true);
    const replyDelay=Date.parse(reply.pendingSettleAt)-Date.now();
    const ambient=await send("ambient","ambient");
    const ambientDelay=Date.parse(ambient.pendingSettleAt)-Date.now();
    setSystemTime(new Date(Date.now()+500));
    const next=await send("direct","two",true);
    const concerns=await FrankConcernRecord.findAll({where:{channelId:"direct",status:"queued"}});
    console.log(JSON.stringify({directDelay,replyDelay,ambientDelay,
      reset:Date.parse(next.pendingSettleAt)-Date.parse(direct.pendingSettleAt),
      ids:JSON.parse(concerns[0].sourceMessageIds),writes}));
  `));
  expect(result.directDelay).toBeGreaterThan(6650);
  expect(result.directDelay).toBeLessThanOrEqual(7000);
  expect(result.replyDelay).toBeGreaterThan(6650);
  expect(result.replyDelay).toBeLessThanOrEqual(7000);
  expect(result.ambientDelay).toBeGreaterThan(14650);
  expect(result.ambientDelay).toBeLessThanOrEqual(15000);
  expect(result.reset).toBeGreaterThan(500);
  expect(result.ids).toEqual(["one", "two"]);
  expect(result.writes).toBe(0);
});

test("an unchanged unfinished burst is assessed once without calling the writer", async () => {
  const result = z.object({ assessments: z.number(), writes: z.number() }).parse(await workerScenario(`
    await send("ambient","one");
    setSystemTime(new Date(Date.now()+16000));
    await until(async()=>await FrankConcernRecord.count({where:{status:"dismissed"}})===1);
    console.log(JSON.stringify({assessments,writes}));
  `));
  expect(result).toEqual({ assessments: 1, writes: 0 });
});
