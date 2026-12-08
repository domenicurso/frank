import { expect, test } from "bun:test";

test("delivery allows the generation deadline and still honors caller cancellation", async () => {
  const program = `
    import {mock,spyOn} from "bun:test";
    const deadlines=[];
    spyOn(AbortSignal,"timeout").mockImplementation(ms=>{deadlines.push(ms);return new AbortController().signal;});
    mock.module("@/client",()=>({client:{channels:{fetch:async()=>({isTextBased:()=>true}),cache:new Map()}}}));
    const state=await import("@/database/stateStore");
    spyOn(state,"appendFrankEvent").mockResolvedValue("event");
    let cancel=false;
    const caller=new AbortController();
    mock.module("@/character/writer",()=>({createBurstPlanStream:async(_snapshot,_max,options)=>{
      if(cancel){caller.abort("manual_abort");options.abortSignal.throwIfAborted();}
      return {finalPlan:Promise.resolve({chunks:[],reactionEmoji:null}),partialObjectStream:(async function*(){})()};
    }}));
    const {executeStreamedBurstPlan}=await import("@/delivery/executor");
    const {conversationSnapshot}=await import("@tests/fixtures/conversation");
    const options={snapshot:conversationSnapshot(),laneKey:"author:dom",turnId:"turn",typingStartedAt:new Date().toISOString(),
      maxBurstMessages:5,reactionsEnabled:false,abortSignal:caller.signal};
    const completed=await executeStreamedBurstPlan(options);
    cancel=true;
    const cancelled=await executeStreamedBurstPlan(options);
    console.log(JSON.stringify({deadlines,completed:completed.aborted,cancelled:cancelled.aborted,reason:cancelled.reason}));
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: import.meta.dir + "/../..", stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit) throw new Error(stderr);
  expect(JSON.parse(stdout.trim().split("\n").at(-1) ?? "")).toEqual({
    deadlines: [90_000, 90_000], completed: false, cancelled: true, reason: "manual_abort",
  });
});
