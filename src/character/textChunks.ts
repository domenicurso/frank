import type { BurstChunk } from "@/character/types";

export function textChunks(text: string): BurstChunk[] {
  const paragraphs: string[] = [];
  let paragraph = "";
  let fenced = false;
  for (const line of text.trim().split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    if (!line.trim() && !fenced && paragraph.trim()) {
      paragraphs.push(paragraph.trim());
      paragraph = "";
    } else paragraph += `${paragraph ? "\n" : ""}${line}`;
  }
  if (paragraph.trim()) paragraphs.push(paragraph.trim());
  return paragraphs.flatMap(splitChatLines).flatMap(splitDiscordMessage).map((value) => ({ text: value }));
}

function splitDiscordMessage(text: string): string[] {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 1900) {
    const boundary = Math.max(remaining.lastIndexOf("\n", 1900), remaining.lastIndexOf(" ", 1900));
    const split = boundary > 0 ? boundary : 1900;
    chunks.push(remaining.slice(0, split));
    remaining = remaining.slice(split).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function splitChatLines(paragraph: string): string[] {
  // Keep explanations, code, lists, and quoted text intact; short plain chat lines are separate beats.
  const lines = paragraph.split("\n");
  const plainChat = lines.length > 1 && lines.every(line => line.trim().length > 0 && line.length <= 160 &&
    !/^\s*(?:```|[-*+] |\d+[.)] |>|#|\|| {2,})/.test(line) && !line.includes("```"));
  return plainChat ? lines.map(line => line.trim()) : [paragraph];
}
