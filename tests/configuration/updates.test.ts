import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

test("panel changes persist, respect bounds, and keep people and settings scoped to their server", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-config-"));
  const program = `
    import { sequelize, getGuildConfig } from "@/database";
    import { initializeFrankModels } from "@/database/stateStore";
    import { applyConfigAction } from "@/configuration/updates";
    import { getFrankGuildSettings } from "@/configuration/settings";
    import { isUserIgnored } from "@/configuration/ignores";
    import { isNotificationOptedOut, channelInitiativeEnabled } from "@/initiative/store";
    initializeFrankModels(); await sequelize.sync();
    const context = { owner: "123456789012345678", guildId: "one", channelId: "123456789012345679", admin: true };
    async function change(action, value = "", values = []) {
      return applyConfigAction(context, { owner: context.owner, expires: 9999999999, action, value }, values);
    }
    await change("cooldown_save", "", ["47"]);
    await change("cap", "", ["3"]);
    await change("attention", "", ["opportunistic"]);
    await change("allow", "", [context.channelId]);
    await change("deny", "", [context.channelId]);
    await change("ignore_save", context.owner, ["2h"]);
    await change("notifications", "false");
    await change("initiative", "false");
    let rejected = false;
    try { await change("cooldown_save", "", ["601"]); } catch { rejected = true; }
    const config = await getGuildConfig("one");
    console.log(JSON.stringify({ rejected, settings: await getFrankGuildSettings("one"), allow: config.whitelistedChannels,
      deny: config.blacklistedChannels, ignored: await isUserIgnored("one", context.owner),
      otherGuild: await isUserIgnored("two", context.owner), optedOut: await isNotificationOptedOut("one", context.owner),
      initiative: await channelInitiativeEnabled("one", context.channelId) }));
    await sequelize.close();
  `;
  try {
    const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(directory, "test.sqlite") }, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited,
      new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit !== 0) throw new Error(stderr);
    const result = z.object({ rejected: z.boolean(), settings: z.object({ cooldownSeconds: z.number(), maxBurstMessages: z.number(),
      attentionMode: z.string() }), allow: z.null(), deny: z.string(), ignored: z.boolean(), otherGuild: z.boolean(),
      optedOut: z.boolean(), initiative: z.boolean() }).parse(JSON.parse(stdout));
    expect(result).toMatchObject({ rejected: true, settings: { cooldownSeconds: 47, maxBurstMessages: 3, attentionMode: "opportunistic" },
      allow: null, ignored: true, otherGuild: false, optedOut: true, initiative: false });
    expect(JSON.parse(result.deny)).toEqual(["123456789012345679"]);
  } finally { await rm(directory, { recursive: true }); }
});
