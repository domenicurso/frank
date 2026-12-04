import { createHash } from "node:crypto";
import { z } from "zod";
import type { VisibleMessage } from "@/conversation/contextTypes";

export const initiativeSchema = z.object({
  action: z.enum(["quiet", "follow_up"]),
  kind: z.enum(["follow_up", "callback", "requested_reminder", "social"]),
  sourceMessageId: z.string(),
  recipientId: z.string(),
  sourceQuote: z.string().max(400),
  reason: z.string().max(300),
  dueAt: z.string(),
  notify: z.boolean(),
});
export type InitiativeProposal = z.infer<typeof initiativeSchema>;

export function groundedInitiative(proposal: InitiativeProposal, messages: VisibleMessage[], now: number) {
  if (proposal.action === "quiet") return null;
  const source = messages.find((message) => message.id === proposal.sourceMessageId);
  const due = Date.parse(proposal.dueAt);
  const social = proposal.kind === "social" || proposal.kind === "callback";
  if (!source || (!social && (source.fromBot || source.authorId !== proposal.recipientId)) ||
    !messages.some(message => !message.fromBot && message.authorId === proposal.recipientId) ||
    !proposal.sourceQuote.trim() || !source.content.includes(proposal.sourceQuote) ||
    !proposal.reason.trim() || !Number.isFinite(due) || due < now + (social ? 5 : 30) * 60_000 || due > now + (social ? 3600_000 : 86400_000)) return null;
  const requested = proposal.kind === "requested_reminder" && (source.mentionsBot || source.repliesToBot === true) &&
    !/\b(don[’']?t|do not|never|stop)\b/i.test(proposal.sourceQuote) &&
    /\b(remind me|ping me|notify me)\b/i.test(proposal.sourceQuote);
  return { ...proposal, notify: proposal.notify && requested };
}

export function initiativeAllowed(options: {
  now: number; lastActivityAt: number; recentAttempts: number[];
}) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York",
    hour: "numeric", hourCycle: "h23" }).format(new Date(options.now)));
  if (hour < 10 || hour >= 22) return false;
  if (!Number.isFinite(options.lastActivityAt) || options.now - options.lastActivityAt < 5 * 60_000 ||
    options.now - options.lastActivityAt > 86400_000) return false;
  const today = options.recentAttempts.filter((at) => options.now - at < 86400_000);
  return today.length < 2 && today.every((at) => options.now - at >= 4 * 3600_000);
}

export function notificationAllowed(options: {
  requested: boolean; optedOut: boolean; ignored: boolean; lastPingAt: number | null; now: number;
}) {
  return options.requested && !options.optedOut && !options.ignored &&
    (options.lastPingAt === null || options.now - options.lastPingAt >= 86400_000);
}

export function withoutGeneratedMentions(text: string): string {
  return text.replace(/<@!?\d+>|<@&\d+>|@everyone|@here/g, "").trim();
}

export function initiativeContextKey(messages: VisibleMessage[]): string {
  return createHash("sha256").update(JSON.stringify(messages)).digest("hex");
}
