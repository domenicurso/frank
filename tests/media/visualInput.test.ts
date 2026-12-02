import { afterEach, expect, spyOn, test } from "bun:test";
import sharp from "sharp";
import { prepareVisualInput } from "@/media/visualInput";

const signal = () => new AbortController().signal;
function serve(response: () => Response): void {
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async () => response(), {
    preconnect: globalThis.fetch.preconnect,
  }));
}
afterEach(() => { spyOn(globalThis, "fetch").mockRestore(); });

test("large images become bounded JPEG model inputs", async () => {
  const original = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "red" } }).png().toBuffer();
  serve(() => new Response(original));
  const result = await prepareVisualInput("https://cdn.discordapp.com/test.png", signal());
  expect(result).not.toBeNull();
  const metadata = await sharp(result ?? Buffer.alloc(0)).metadata();
  expect(metadata.format).toBe("jpeg");
  expect(metadata.width).toBe(1280);
  expect(metadata.height).toBeLessThanOrEqual(1280);
  expect(result?.byteLength).toBeLessThan(2 * 1024 * 1024);
});

test("GIF input becomes a still JPEG instead of forwarding the animation URL", async () => {
  const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "blue" } }).gif().toBuffer();
  serve(() => new Response(gif));
  const result = await prepareVisualInput("https://cdn.discordapp.com/test.gif", signal());
  expect((await sharp(result ?? Buffer.alloc(0)).metadata()).format).toBe("jpeg");
});

test("oversized downloads are skipped using either declared or streamed size", async () => {
  serve(() => new Response("unused", { headers: { "content-length": String(31 * 1024 * 1024) } }));
  expect(await prepareVisualInput("https://cdn.discordapp.com/large.gif", signal())).toBeNull();
  serve(() => new Response(new Uint8Array(13 * 1024 * 1024)));
  expect(await prepareVisualInput("https://cdn.discordapp.com/large.gif", signal())).toBeNull();
});

test("invalid images and failed downloads leave the text conversation usable", async () => {
  serve(() => new Response("not an image"));
  expect(await prepareVisualInput("https://cdn.discordapp.com/bad.png", signal())).toBeNull();
  serve(() => new Response(null, { status: 404 }));
  expect(await prepareVisualInput("https://cdn.discordapp.com/missing.png", signal())).toBeNull();
});

test("turn interruption propagates instead of continuing without the image", async () => {
  const controller = new AbortController();
  controller.abort(new Error("interrupted"));
  serve(() => new Response("unused"));
  await expect(prepareVisualInput("https://cdn.discordapp.com/test.png", controller.signal)).rejects.toThrow("interrupted");
});
