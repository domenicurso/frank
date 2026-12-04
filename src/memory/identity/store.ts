import { DataTypes, Model } from "sequelize";
import { z } from "zod";
import { sequelize } from "@/database";

export const identityNames = z.object({
  preferredName: z.string().trim().max(60), aliases: z.array(z.string().trim().min(1).max(60)).max(20),
});
export type IdentityNames = z.infer<typeof identityNames>;
const storedNames = identityNames.extend({ blockedAliases: z.array(z.string()).default([]),
  origins: z.record(z.object({ kind: z.enum(["manual", "chat"]), sourceMessageId: z.string().nullable() })).default({}) });
export type PersonIdentity = z.infer<typeof storedNames> & { id: string; username: string; displayName: string };

class PersonRecord extends Model {
  declare guildId: string;
  declare userId: string;
  declare username: string;
  declare displayName: string;
  declare names: string;
  declare seenAt: Date;
}
PersonRecord.init({ guildId: { type: DataTypes.STRING, primaryKey: true }, userId: { type: DataTypes.STRING, primaryKey: true },
  username: { type: DataTypes.STRING, allowNull: false }, displayName: { type: DataTypes.STRING, allowNull: false },
  names: { type: DataTypes.TEXT, allowNull: false }, seenAt: { type: DataTypes.DATE, allowNull: false },
}, { sequelize, tableName: "frank_people", timestamps: true });

function personIdentity(record: PersonRecord): PersonIdentity {
  return { id: record.userId, username: record.username, displayName: record.displayName,
    ...storedNames.parse(JSON.parse(record.names)) };
}

export async function listPeople(guildId: string): Promise<PersonIdentity[]> {
  return (await PersonRecord.findAll({ where: { guildId }, order: [["updatedAt", "DESC"]], limit: 500 })).map(personIdentity);
}

export async function getPerson(guildId: string, userId: string): Promise<PersonIdentity | null> {
  const record = await PersonRecord.findOne({ where: { guildId, userId } });
  return record ? personIdentity(record) : null;
}

export async function observePerson(guildId: string, person: { id: string; username: string; displayName: string; seenAt?: string }) {
  const seenAt = new Date(person.seenAt ?? Date.now());
  if (!Number.isFinite(seenAt.getTime())) return;
  const record = await PersonRecord.findOne({ where: { guildId, userId: person.id } });
  if (!record) {
    await PersonRecord.bulkCreate([{ guildId, userId: person.id, username: person.username, displayName: person.displayName, seenAt,
      names: JSON.stringify({ preferredName: "", aliases: [] }) }], { ignoreDuplicates: true });
  } else if (record.seenAt <= seenAt && (record.username !== person.username || record.displayName !== person.displayName || record.seenAt < seenAt)) {
    await record.update({ username: person.username, displayName: person.displayName, seenAt });
  }
}

export async function editPersonNames(guildId: string, userId: string, input: IdentityNames) {
  const names = identityNames.parse(input);
  const record = await PersonRecord.findOne({ where: { guildId, userId } });
  if (!record) throw new RangeError("Choose a Discord member before editing their names.");
  const current = storedNames.parse(JSON.parse(record.names));
  const aliases = [...new Set(names.aliases)];
  const blockedAliases = [...new Set([...current.blockedAliases, ...current.aliases.filter(name => !aliases.includes(name))])]
    .filter(name => !aliases.includes(name));
  const origins = Object.fromEntries(aliases.map(name => [name, { kind: "manual", sourceMessageId: null }]));
  const [changed] = await PersonRecord.update({ names: JSON.stringify({ ...names, aliases, blockedAliases, origins }) },
    { where: { guildId, userId, names: record.names } });
  if (!changed) throw new RangeError("Names changed while this panel was open. Open Names again before saving.");
}


export async function addLearnedAlias(guildId: string, userId: string, alias: { name: string; sourceMessageId: string }) {
  const record = await PersonRecord.findOne({ where: { guildId, userId } });
  if (!record) return;
  const current = storedNames.parse(JSON.parse(record.names));
  const normalized = alias.name.toLocaleLowerCase();
  if (current.aliases.length >= 20 || [...current.aliases, ...current.blockedAliases].some(name => name.toLocaleLowerCase() === normalized)) return;
  const next = storedNames.parse({ ...current, aliases: [...current.aliases, alias.name],
    origins: { ...current.origins, [alias.name]: { kind: "chat", sourceMessageId: alias.sourceMessageId } } });
  await PersonRecord.update({ names: JSON.stringify(next) }, { where: { guildId, userId, names: record.names } });
}
