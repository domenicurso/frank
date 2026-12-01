import sharp from "sharp";

const MAX_DOWNLOAD_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

async function downloadVisual(url: URL, signal: AbortSignal): Promise<Buffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Visual download failed with HTTP ${response.status}`);
  if (Number(response.headers.get("content-length")) > MAX_DOWNLOAD_BYTES) {
    await response.body?.cancel();
    throw new Error("Visual exceeds the download limit");
  }
  if (!response.body) throw new Error("Visual download had no body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_DOWNLOAD_BYTES) throw new Error("Visual exceeds the download limit");
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

export async function prepareVisualInput(url: string, signal: AbortSignal): Promise<Buffer | null> {
  signal.throwIfAborted();
  try {
    const source = new URL(url);
    if (source.protocol !== "https:") throw new Error("Visual requires an HTTPS URL");
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
    const bytes = await downloadVisual(source, timeout);
    // Decode one frame so an animated GIF never expands into the model's entire input.
    const image = await sharp(bytes, { animated: false, limitInputPixels: 40_000_000 })
      .rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).timeout({ seconds: 2 }).toBuffer();
    signal.throwIfAborted();
    if (image.byteLength > MAX_IMAGE_BYTES) throw new Error("Prepared visual exceeds the input limit");
    return image;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    // A missing visual should leave the conversation usable without guessing what it shows.
    console.warn("[Frank] Visual unavailable", error instanceof Error ? error.message : "unknown");
    return null;
  }
}
