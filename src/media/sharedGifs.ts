import type { ResponseSnapshot } from "@/character/types";
import { conversationMessages } from "@/conversation/conversationContext";

export type SharedGif = { id: string; label: string; url: string };

export function isSharedGifUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname;
    return ((host === "klipy.com" || host === "www.klipy.com") && url.pathname.startsWith("/gifs/")) ||
      ((host === "tenor.com" || host === "www.tenor.com") && url.pathname.startsWith("/view/")) ||
      ((host === "giphy.com" || host === "www.giphy.com") && url.pathname.startsWith("/gifs/")) ||
      ((host.endsWith(".discordapp.com") || host.endsWith(".discordapp.net") ||
        host.endsWith(".klipy.com") || host.endsWith(".tenor.com") || host.endsWith(".giphy.com")) &&
        /\.gif$/i.test(url.pathname));
  } catch {
    return false;
  }
}

export function collectSharedGifs(snapshot: ResponseSnapshot): SharedGif[] {
  const candidates = new Map<string, SharedGif>();
  for (const message of conversationMessages(snapshot)) {
    if (message.fromBot) continue;
    const urls: string[] = message.content.match(/https:\/\/[^\s<>()[\]]+/g) ?? [];
    // Discord's GIF preview images are not independent share links. Keep the
    // original page so Discord can reconstruct the native GIF/video embed.
    const sharedPages = urls.filter((url) => isSharedGifUrl(url) &&
      ["tenor.com", "www.tenor.com", "giphy.com", "www.giphy.com", "klipy.com", "www.klipy.com"].includes(new URL(url).hostname));
    if (sharedPages.length) urls.splice(0, urls.length, ...sharedPages);
    else for (const attachment of message.attachments ?? []) {
      if (attachment.contentType === "image/gif" || isSharedGifUrl(attachment.url)) urls.push(attachment.url);
    }
    for (const url of urls) {
      if (!isSharedGifUrl(url)) continue;
      const attachment = message.attachments?.find((item) => item.url === url);
      candidates.set(url, {
        id: `shared_${message.id}_${urls.indexOf(url)}`,
        label: `${attachment?.name ?? new URL(url).pathname.split("/").pop()} | ${message.authorName}: ${message.content}`.slice(0, 240),
        url,
      });
    }
  }
  return [...candidates.values()];
}

export function availableSharedGifs(snapshot: ResponseSnapshot): SharedGif[] {
  const byUrl = new Map((snapshot.sharedGifs ?? []).map((gif) => [gif.url, gif]));
  for (const gif of collectSharedGifs(snapshot)) byUrl.set(gif.url, gif);
  return [...byUrl.values()].filter((gif) => isSharedGifUrl(gif.url)).slice(-16);
}

export function renderSharedGifs(snapshot: ResponseSnapshot): string {
  const gifs = availableSharedGifs(snapshot);
  return gifs.length ? gifs.map(({ id, label }) => `${id}: ${label}`).join("\n") : "None available.";
}

export function removeGeneratedGifLinks(text: string): string {
  const isGif = (value: string): boolean => {
    try { return isSharedGifUrl(value) || /\.gif$/i.test(new URL(value).pathname); }
    catch { return false; }
  };
  return text.replace(/\[[^\]]*\]\((https:\/\/[^\s)]+)\)/g,
    (match, url: string) => isGif(url) ? "" : match)
    .replace(/https:\/\/[^\s<>()[\]]+/g, (url) => isGif(url) ? "" : url)
    .replace(/[ \t]+$/gm, "").trim();
}
