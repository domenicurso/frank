import { AttachmentBuilder, EmbedBuilder, type MessageCreateOptions } from "discord.js";

export const DEBUG_FOOTER = "frank:debug:v1";
export type TraceContext = { guildId: string; channelId: string; phase: string; turnId?: string; targetMessageId?: string | null };
export type TraceEvent = { kind: "input" | "output" | "tool_call" | "tool_result" | "decision" | "error"; label: string; data: unknown };

export function isDebugMessage(message: { embeds: ReadonlyArray<{ footer: { text: string } | null }> }): boolean {
  return message.embeds.some(embed => embed.footer?.text.startsWith(DEBUG_FOOTER));
}

function redactTrace(value: unknown): string {
  const secrets = Object.entries(process.env).filter(([key, value]) => /(?:KEY|TOKEN|PASSWORD|SECRET)$/.test(key) && value && value.length > 8)
    .map(([, value]) => value).filter((value): value is string => !!value);
  let text = JSON.stringify(value, (key, item: unknown) => {
    if (/^(api_?key|authorization|access_token|refresh_token|password|secret|cookie)$/i.test(key)) return "[redacted]";
    if (item instanceof Uint8Array) return `[binary: ${item.byteLength} bytes]`;
    if (item instanceof Error) return { name: item.name, message: item.message };
    if (typeof item === "bigint") return item.toString();
    return item;
  }, 2) ?? "null";
  for (const secret of secrets) text = text.replaceAll(secret, "[redacted]");
  return text;
}

export function traceMessage(context: TraceContext, event: TraceEvent) {
  const raw = redactTrace(event.data);
  const embed = new EmbedBuilder().setColor(event.kind === "error" ? 0xc54f4f : 0x587e93)
    .setTitle(`${context.phase} · ${event.label}`.slice(0, 256))
    .setDescription(`\`\`\`json\n${raw.slice(0, 3400).replaceAll("```", "ˋˋˋ")}\n\`\`\``)
    .setFooter({ text: `${DEBUG_FOOTER} · ${context.turnId ?? "background"}`.slice(0, 2048) }).setTimestamp();
  if (context.targetMessageId) embed.setURL(`https://discord.com/channels/${context.guildId}/${context.channelId}/${context.targetMessageId}`);
  const files = raw.length > 3400 ? [new AttachmentBuilder(Buffer.from(raw), { name: "trace.json" })] : [];
  return { embeds: [embed], files, allowedMentions: { parse: [] } } satisfies MessageCreateOptions;
}
