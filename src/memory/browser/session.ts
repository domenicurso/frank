import { z } from "zod";
import { PermissionFlagsBits, type PermissionsBitField } from "discord.js";

export const browserSession = z.object({
  owner: z.string().regex(/^\d{17,20}$/), target: z.string().regex(/^\d{17,20}$/),
  expires: z.coerce.number().int().positive(), page: z.coerce.number().int().min(0).max(1_000_000),
  filter: z.enum(["a", "h", "x"]), row: z.string().regex(/^\d*$/).max(20),
  action: z.enum(["profile", "list", "person", "self", "frank", "prev", "next", "filter", "select", "add", "edit",
    "names", "savenames", "saveadd", "saveedit", "pin", "unpin", "hide", "restore"]),
});
export type BrowserSession = z.infer<typeof browserSession>;

export function memoryId(session: BrowserSession, changes: Partial<BrowserSession> = {}) {
  const state = browserSession.parse({ ...session, expires: Math.floor(Date.now() / 1000) + 1200, ...changes });
  return `mem:${state.owner}:${state.expires}:${state.target}:${state.page}:${state.filter}:${state.row}:${state.action}`;
}

export function parseMemorySession(id: string) {
  const [prefix, owner, expires, target, page, filter, row, action, ...extra] = id.split(":");
  if (prefix !== "mem" || extra.length) throw new RangeError("Invalid memory control. Open /memory again.");
  return browserSession.parse({ owner, expires, target, page, filter, row, action });
}

export function memoryAccess(session: BrowserSession, viewer: {
  id: string; guildId: string | null; permissions: Readonly<PermissionsBitField> | null; now?: number;
}) {
  if (!viewer.guildId || viewer.id !== session.owner) return "Open your own panel with /memory.";
  if (session.expires * 1000 <= (viewer.now ?? Date.now())) return "This memory panel expired. Open /memory again.";
  if (!viewer.permissions?.has(PermissionFlagsBits.ManageGuild)) return "You need Manage Server to manage memory.";
  return null;
}
