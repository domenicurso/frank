import { memoryPeople } from "@/memory/people";
import { listPeople, observePerson } from "./store";
import { knownNames, referencedPeople } from "./resolution";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function identityDirectory(guildId: string, messages: VisibleMessage[]) {
  const observed = new Map<string, { id: string; username: string; displayName: string; seenAt: string }>();
  for (const message of messages) {
    observed.set(message.authorId, { id: message.authorId, username: message.authorUsername, displayName: message.authorName, seenAt: message.createdAt });
    for (const mentioned of message.mentionedUsers ?? []) observed.set(mentioned.id, { ...mentioned, seenAt: message.createdAt });
  }
  for (const person of observed.values()) await observePerson(guildId, person);
  return listPeople(guildId);
}

export async function memoryDirectory(guildId: string, messages: VisibleMessage[]) {
  const people = await identityDirectory(guildId, messages);
  const names = new Map(memoryPeople(messages).map(person => [person.id, person.names]));
  for (const person of people) names.set(person.id, [...new Set([...(names.get(person.id) ?? []), ...knownNames(person)])]);
  return [...names].map(([id, names]) => ({ id, names }));
}

export function identityContext(people: Awaited<ReturnType<typeof identityDirectory>>, messages: VisibleMessage[]) {
  const references = referencedPeople(messages.slice(-8).map(message => message.content).join("\n"), people);
  const activeIds = new Set(messages.slice(-12).map(message => message.authorId));
  const selected = [...new Map([...references, ...people.filter(person => activeIds.has(person.id)), ...people]
    .map(person => [person.id, person])).values()].slice(0, 40);
  return selected.map(person => `${person.id}: ${knownNames(person).join(" / ")}`).join("\n");
}
