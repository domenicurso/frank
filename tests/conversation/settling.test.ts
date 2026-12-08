import { afterEach, expect, spyOn, test } from "bun:test";
import { settleDelayMs } from "@/conversation/settling";

afterEach(() => { spyOn(Math, "random").mockRestore(); });

test("mentions and replies settle for 4–10 seconds while ambient turns settle for 10–20 seconds", () => {
  const random = spyOn(Math, "random");
  for (const variation of [0, 0.5, 0.9999]) {
    random.mockReturnValue(variation);
    for (const directed of [{ mentionsBot: true, repliesToBot: false }, { mentionsBot: false, repliesToBot: true }]) {
      const delay = settleDelayMs(directed);
      expect(delay).toBeGreaterThanOrEqual(4000);
      expect(delay).toBeLessThan(10000);
    }
    const ambient = settleDelayMs({ mentionsBot: false, repliesToBot: false });
    expect(ambient).toBeGreaterThanOrEqual(10000);
    expect(ambient).toBeLessThan(20000);
  }
  random.mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
  const message = { mentionsBot: true, repliesToBot: false };
  expect(settleDelayMs(message)).toBeLessThan(settleDelayMs(message));
});
