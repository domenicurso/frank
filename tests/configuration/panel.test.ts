import * as traces from "@/diagnostics/traceSettings";
import { afterEach, expect, spyOn, test } from "bun:test";
import { MessageFlags, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import * as database from "@/database";
import * as ignores from "@/configuration/ignores";
import * as initiative from "@/initiative/store";
import { renderConfigPanel } from "@/configuration/panel";
import { configAccess, configId, parseConfigSession } from "@/configuration/session";

const owner = "123456789012345678";
const context = { owner, guildId: "guild", channelId: "channel", admin: true };
afterEach(() => {
  spyOn(database, "getGuildConfig").mockRestore();
  spyOn(traces, "getTraceSettings").mockRestore();
  spyOn(ignores, "listUserIgnores").mockRestore();
  spyOn(initiative, "channelInitiativeEnabled").mockRestore();
  spyOn(initiative, "isNotificationOptedOut").mockRestore();
});

test("the private V2 panel renders current controls without obsolete sliders or legacy embeds", async () => {
  spyOn(database, "getGuildConfig").mockResolvedValue(database.GuildConfig.build({
    allowedMentions: false, allowedReplies: true, reactionsEnabled: true, maxBurstMessages: 3,
    attentionMode: "conversation-aware", opportunismLevel: 15, cooldownDuration: 47,
  }));
  const panel = await renderConfigPanel(context, "conversation");
  const body = JSON.stringify(panel.components.map((component) => component.toJSON()));
  expect(panel.flags).toBe(MessageFlags.IsComponentsV2);
  expect(panel.components[0]?.toJSON().type).toBe(17);
  expect(body).toContain("Ambient cooldown: 47s");
  expect(body).toContain("Join open questions too");
  expect(body).toContain(":mentions:true");
  expect(body).not.toContain("Opportunism");
  expect(body).not.toContain("global cooldown");
  expect(panel).not.toHaveProperty("embeds");
  expect(panel).not.toHaveProperty("content");
});

test("ordinary members get only personal notification controls", async () => {
  spyOn(initiative, "isNotificationOptedOut").mockResolvedValue(true);
  const panel = await renderConfigPanel({ ...context, admin: false }, "conversation");
  const body = JSON.stringify(panel.components.map((component) => component.toJSON()));
  expect(body).toContain(":notifications:true");
  expect(body).not.toContain(":initiative:");
  expect(body).not.toContain("Conversation & cooldown");
});

test("channel rules and active ignores are visible in the same navigable panel", async () => {
  spyOn(database, "getGuildConfig").mockResolvedValue(database.GuildConfig.build({ whitelistedChannels: '["123456789012345678"]', blacklistedChannels: null }));
  const channels = JSON.stringify((await renderConfigPanel(context, "channels")).components.map((component) => component.toJSON()));
  expect(channels).toContain("<#123456789012345678>");
  expect(channels).toContain(":clear_channels:");
  spyOn(ignores, "listUserIgnores").mockResolvedValue([]);
  const people = JSON.stringify((await renderConfigPanel(context, "people")).components.map((component) => component.toJSON()));
  expect(people).toContain("Nobody is currently ignored");
  expect(people).toContain("Choose someone to manage");
});

test("configuration controls enforce owner, expiry, guild context, and live permissions", () => {
  const session = parseConfigSession(configId(owner, "mentions", "false", 1000));
  const viewer = { id: owner, guildId: "guild", permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild), now: 2000 };
  expect(configAccess(session, viewer)).toBeNull();
  expect(configAccess(session, { ...viewer, id: "someone-else" })).not.toBeNull();
  expect(configAccess(session, { ...viewer, now: 2_000_000 })).not.toBeNull();
  expect(configAccess(session, { ...viewer, guildId: null })).not.toBeNull();
  expect(configAccess(session, { ...viewer, permissions: null })).not.toBeNull();
  expect(configAccess({ ...session, action: "notifications" }, { ...viewer, permissions: null })).toBeNull();
  expect(() => parseConfigSession("frankcfg:bad")).toThrow();
});


test("debug controls are manager-only and expose output, inputs, tools, decisions, and destination", async () => {
  spyOn(traces, "getTraceSettings").mockResolvedValue({ enabled: true, tools: true, output: true, inputs: false, decisions: true, destination: null });
  const panel = await renderConfigPanel(context, "debug");
  const body = JSON.stringify(panel.components.map(component => component.toJSON()));
  expect(body).toContain("Raw model output");
  expect(body).toContain("Tool calls and results");
  expect(body).toContain("Same channel as the conversation");
  expect(body).toContain(":debug_inputs:true");
  expect(body).toContain(":debug_destination:");
  const session = parseConfigSession(configId(owner, "debug_enabled", "true"));
  expect(configAccess(session, { id: owner, guildId: context.guildId, permissions: null })).not.toBeNull();
});
