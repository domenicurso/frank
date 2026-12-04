import { expect, test } from "bun:test";
import { textChunks } from "@/character/textChunks";

test("plain replies split short chat lines and separate distinct paragraphs", () => {
  expect(textChunks("nah\nnot anymore\n\nthose are free now")).toEqual([
    { text: "nah" }, { text: "not anymore" }, { text: "those are free now" },
  ]);
  expect(textChunks("  \n ")).toEqual([]);
});

test("blank lines inside fenced code do not create extra Discord messages", () => {
  expect(textChunks("```ts\nconst x = 1;\n\nconsole.log(x);\n```")).toHaveLength(1);
});

test("long replies are split at Discord boundaries without losing their ending", () => {
  const source = "a long explanation ".repeat(220) + "the end";
  const chunks = textChunks(source);
  expect(chunks.every((chunk) => chunk.text.length <= 1900)).toBe(true);
  expect(chunks.map((chunk) => chunk.text).join(" ")).toBe(source);
});

test("lists and longer explanations retain their internal line breaks", () => {
  expect(textChunks("- first\n- second")).toEqual([{ text: "- first\n- second" }]);
  const explanation = "long sentence ".repeat(20) + "\ncontinued here";
  expect(textChunks(explanation)).toEqual([{ text: explanation }]);
});
