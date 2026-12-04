import { expect, test } from "bun:test";
import { buildProfileFromEvidence } from "@/memory/profile";

test("compact retrieval keeps temporary events and relationships alongside permanent traits", async () => {
  const { compactProfileLines } = await import("@/memory/profile");
  const profile = buildProfileFromEvidence({ guildId: "g", subjectType: "user", subjectId: "sam", displayName: "Sam" }, []);
  for (const category of Object.keys(profile.profile) as Array<keyof typeof profile.profile>) {
    profile.profile[category] = [category + " first", category + " second"];
  }
  const lines = compactProfileLines(profile);
  expect(lines).toContain("recent_arc: recent_arc first");
  expect(lines).toContain("relationships: relationships first");
  expect(lines.length).toBeLessThanOrEqual(8);
});
