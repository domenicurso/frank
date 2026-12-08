import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const program = `
  import {mock} from "bun:test";
  import {Collection} from "discord.js";
  let ingested=0;
  mock.module("@/client",()=>({client:{user:{id:"bot"}}}));
  mock.module("@/configuration/settings",()=>({getFrankGuildSettings:async()=>({enabled:true}),isFrankChannelAllowed:async(_guild,channel)=>channel!=="blocked"}));
  mock.module("@/configuration/ignores",()=>({isUserIgnored:async()=>false}));
  mock.module("@/conversation/ingress",()=>({ingestMessageCreate:async()=>{ingested++},ingestMessageUpdate:async()=>{},ingestMessageDelete:async()=>{}}));
  const {execute}=await import("@/events/ai");
  const {execute:edit}=await import("@/events/messageUpdate");
  const {execute:remove}=await import("@/events/messageDelete");
  const {loadTranscript}=await import("@/conversation/history/archive");
  const {sequelize}=await import("@/database");
  const {initializeFrankModels}=await import("@/database/stateStore");
  initializeFrankModels();await sequelize.sync();
  const scope={guildId:"guild",channelId:"channel"};
  function message(id,authorId,bot=false){return {id,...scope,guild:{id:"guild"},channel:{isTextBased:()=>true},partial:false,
    author:{id:authorId,username:authorId,displayName:authorId,bot},content:"hello",createdAt:new Date("2026-12-01T12:00:00Z"),editedAt:null,
    mentions:{users:new Collection(),repliedUser:null},attachments:new Collection(),embeds:[],reference:bot?{messageId:"human"}:null};}
  await execute(message("human","dom"));
  await execute(message("self","bot",true));
  await execute(message("other-bot","other",true));
  await execute({...message("debug","bot",true),embeds:[{footer:{text:"frank:debug:v1"}}]});
  await execute({...message("blocked","dom"),channelId:"blocked"});
  let state=await loadTranscript(scope);
  if(state.messages.length!==2 || ingested!==2)throw new Error("Wrong archive/ingestion routing");
  if(state.messages[1].replyToMessageId!=="human")throw new Error("Bot reply link lost");
  const updated={...message("human","dom"),content:"corrected",editedAt:new Date("2026-12-01T12:01:00Z")};
  await edit(message("human","dom"),updated);
  state=await loadTranscript(scope);
  if(state.messages.find(m=>m.id==="human")?.content!=="corrected")throw new Error("Edit not captured");
  await remove(updated);
  state=await loadTranscript(scope);
  if(state.messages.some(m=>m.id==="human"))throw new Error("Deletion not captured");
  console.log("captured");await sequelize.close();
`;

test("Discord entry points archive human and actual bot messages with edits and deletions while excluding debug and other bots", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-transcript-discord-"));
  try {
    const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../../.."),
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(dir, "test.sqlite") }, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit) throw new Error(stderr);
    expect(stdout.trim()).toBe("captured");
  } finally { await rm(dir, { recursive: true }); }
});
