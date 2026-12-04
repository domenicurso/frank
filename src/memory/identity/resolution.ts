import type { PersonIdentity } from "./store";

export function knownNames(person: PersonIdentity): string[] {
  return [...new Set([person.preferredName, ...person.aliases, person.displayName, person.username].filter(Boolean))];
}

export function containsPersonName(content: string, name: string): boolean {
  const escaped = name.normalize("NFKC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!escaped && new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, "iu")
    .test(content.normalize("NFKC"));
}

export function referencedPeople(content: string, people: PersonIdentity[]) {
  return people.filter(person => knownNames(person).some(name => containsPersonName(content, name)));
}

export function uniqueNameReference(content: string, personId: string, people: Array<{ id: string; names: string[] }>) {
  const target = people.find(person => person.id === personId);
  return target?.names.some(name => containsPersonName(content, name) &&
    people.filter(person => person.names.some(alias => alias.toLocaleLowerCase() === name.toLocaleLowerCase())).length === 1) ?? false;
}
