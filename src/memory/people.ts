import type { VisibleMessage } from "@/conversation/contextTypes";

export function memoryPeople(messages: VisibleMessage[]) {
  const people = new Map<string, { id: string; names: string[] }>();
  function add(id: string, names: string[]) {
    const prior = people.get(id)?.names ?? [];
    people.set(id, { id, names: [...new Set([...prior, ...names].filter(Boolean))] });
  }
  for (const message of messages) {
    add(message.authorId, [message.authorName, message.authorUsername]);
    for (const person of message.mentionedUsers ?? []) add(person.id, [person.displayName, person.username]);
  }
  return [...people.values()];
}

export function memoryRecipients(messages: VisibleMessage[], focusUserId?: string | null) {
  const recent = [...messages].reverse().filter(message => !message.fromBot);
  return [...new Set([...(focusUserId ? [focusUserId] : []),
    ...recent.slice(0, 6).flatMap(message => (message.mentionedUsers ?? []).map(person => person.id)),
    ...recent.map(message => message.authorId)])].slice(0, 6);
}
