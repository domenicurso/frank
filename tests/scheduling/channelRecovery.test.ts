import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("recovery cannot borrow another channel's queued work to keep an orphaned lane alive", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-channel-recovery-"));
  const program = `
    const {sequelize}=await import("@/database");
    const {initializeFrankModels}=await import("@/database/stateStore");
    const {upsertLane,createConcern,upsertLaneWork,reconcileLaneRuntime,getLane}=await import("@/scheduling/store");
    initializeFrankModels();await sequelize.sync();
    for(const channelId of ["orphaned","working"]){
      const scope={guildId:"guild",channelId,laneKey:"author:dom"};
      const concern=await createConcern({...scope,focusAuthorId:"dom",sourceEventIds:[],sourceMessageIds:[channelId],
        reasonCode:"direct_mention",status:"queued"});
      await upsertLane({...scope,authorId:"dom",status:"queued",activeConcernId:concern.id});
      if(channelId==="working")await upsertLaneWork("lane_generate",{concernId:concern.id},
        {...scope,concernId:concern.id,availableAt:new Date(Date.now()+60000)});
    }
    await reconcileLaneRuntime();
    console.log(JSON.stringify({orphaned:(await getLane("guild","orphaned","author:dom")).activeConcernId,
      working:!!(await getLane("guild","working","author:dom")).activeConcernId}));
    await sequelize.close();
  `;
  try {
    const child = Bun.spawn([process.execPath, "--eval", program], { cwd: import.meta.dir + "/../..",
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(dir, "test.sqlite") }, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit) throw new Error(stderr);
    expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "")).toEqual({ orphaned: null, working: true });
  } finally { await rm(dir, { recursive: true }); }
});
