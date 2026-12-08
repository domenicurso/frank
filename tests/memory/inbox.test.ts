import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function learningProcess(database: string, body: string): Promise<unknown> {
  const program = `
    import {setSystemTime} from "bun:test";
    import {sequelize} from "@/database";
    import {initializeFrankModels} from "@/database/stateStore";
    import {stageLearningMessages,pendingLearningBatch,completeLearningBatch,deleteLearningMessage} from "@/memory/inbox";
    import {enqueueLearningMessages,scheduleLearning} from "@/memory/scheduling";
    import {FrankQueueItemRecord,claimLaneWork,completeLaneWork} from "@/scheduling/store";
    import {conversationMessage} from "@tests/fixtures/conversation";
    initializeFrankModels();await sequelize.sync();
    const scope={guildId:"guild",channelId:"channel"};
    const messages=Array.from({length:75},(_,i)=>conversationMessage({id:String(i).padStart(3,"0"),
      content:"message "+i,createdAt:new Date(1700000000000+i*1000).toISOString()}));
    const bot=conversationMessage({id:"bot",authorId:"bot",fromBot:true,createdAt:"2020-01-01T00:00:00Z"});
    await stageLearningMessages(scope,[bot]);await completeLearningBatch(scope,[bot]);
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit) throw new Error(stderr);
  return JSON.parse(stdout);
}

test("learning survives restart and drains more than the runtime window without reprocessing completed messages", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-learning-"));
  const database = path.join(dir, "test.sqlite");
  try {
    const first = await learningProcess(database, `
      await enqueueLearningMessages(scope,messages);
      const batch=await pendingLearningBatch(scope);
      await completeLearningBatch(scope,batch.messages);
      console.log(JSON.stringify(batch.messages.map(m=>m.id)));
    `);
    expect(first).toEqual(Array.from({ length: 20 }, (_, i) => String(i).padStart(3, "0")));
    const result = z.object({ seen: z.array(z.string()), empty: z.boolean(), repeats: z.number() }).parse(await learningProcess(database, `
      const seen=[];
      for(let pass=0;pass<3;pass++){
        const batch=await pendingLearningBatch(scope);seen.push(...batch.messages.map(m=>m.id));
        await completeLearningBatch(scope,batch.messages);
      }
      const empty=(await pendingLearningBatch(scope)).dueAt===null;
      await stageLearningMessages(scope,messages.map(m=>({...m,authorName:"renamed"})));
      console.log(JSON.stringify({seen,empty,repeats:(await pendingLearningBatch(scope)).messages.length}));
    `));
    expect(result.seen).toEqual(Array.from({ length: 55 }, (_, i) => String(i + 20).padStart(3, "0")));
    expect(result.empty).toBe(true);
    expect(result.repeats).toBe(0);
  } finally { await rm(dir, { recursive: true }); }
});

test("twenty arrivals accelerate the first five-minute deadline and a leased job cannot swallow new work", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-learning-"));
  try {
    const result = z.object({ initialDelay: z.number(), due: z.boolean(), firstJobs: z.number(),
      pendingJobs: z.number(), remaining: z.array(z.string()) }).parse(await learningProcess(path.join(dir, "test.sqlite"), `
      await enqueueLearningMessages(scope,messages.slice(0,1));
      const initialDelay=(await pendingLearningBatch(scope)).dueAt.getTime()-Date.now();
      await enqueueLearningMessages(scope,messages.slice(1,20));
      const firstJobs=await FrankQueueItemRecord.count({where:{state:"pending"}});
      const due=(await pendingLearningBatch(scope)).dueAt.getTime()<=Date.now();
      const [lease]=await claimLaneWork("memory_refresh","test",1,40000);
      const batch=await pendingLearningBatch(scope);
      await enqueueLearningMessages(scope,messages.slice(20,21));
      await completeLearningBatch(scope,batch.messages);
      await completeLaneWork(lease.id,lease.leaseOwner);
      console.log(JSON.stringify({initialDelay,due,firstJobs,
        pendingJobs:await FrankQueueItemRecord.count({where:{state:"pending"}}),
        remaining:(await pendingLearningBatch(scope)).messages.map(m=>m.id)}));
    `));
    expect(result.initialDelay).toBeGreaterThan(290_000);
    expect(result.initialDelay).toBeLessThanOrEqual(300_000);
    expect(result.due).toBe(true);
    expect(result.firstJobs).toBe(1);
    expect(result.pendingJobs).toBe(1);
    expect(result.remaining).toEqual(["020"]);
  } finally { await rm(dir, { recursive: true }); }
});

test("edits during extraction remain pending, stale snapshots cannot undo them, and deleted messages stay deleted", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-learning-"));
  try {
    const result = z.object({ edited: z.string(), remaining: z.number(), due: z.boolean(), scoped: z.number() })
      .parse(await learningProcess(path.join(dir, "test.sqlite"), `
      await stageLearningMessages(scope,messages.slice(0,1));
      const original=await pendingLearningBatch(scope);
      const edited={...messages[0],content:"corrected",lastEdit:{oldContent:messages[0].content,editedAt:new Date().toISOString()}};
      await stageLearningMessages(scope,[edited]);
      await stageLearningMessages(scope,[messages[0]]);
      await completeLearningBatch(scope,original.messages);
      const batch=await pendingLearningBatch(scope);
      setSystemTime(new Date(Date.now()+300001));
      const due=(await pendingLearningBatch(scope)).dueAt.getTime()<=Date.now();
      await deleteLearningMessage(scope,edited.id);
      await stageLearningMessages(scope,[edited]);
      console.log(JSON.stringify({edited:batch.messages[0].content,due,
        remaining:(await pendingLearningBatch(scope)).messages.length,
        scoped:(await pendingLearningBatch({...scope,guildId:"other"})).messages.length}));
    `));
    expect(result).toEqual({ edited: "corrected", remaining: 0, due: true, scoped: 0 });
  } finally { await rm(dir, { recursive: true }); }
});

test("archiving a channel where Frank has never participated does not schedule paid learning", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-learning-"));
  try {
    const result = z.object({ queued: z.number(), retained: z.number() }).parse(await learningProcess(path.join(dir, "test.sqlite"), `
      const quiet={...scope,channelId:"quiet"};
      await enqueueLearningMessages(quiet,messages);
      console.log(JSON.stringify({queued:await FrankQueueItemRecord.count({where:{channelId:"quiet"}}),
        retained:(await pendingLearningBatch(quiet)).messages.length}));
    `));
    expect(result).toEqual({ queued: 0, retained: 20 });
  } finally { await rm(dir, { recursive: true }); }
});
