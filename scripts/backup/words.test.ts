import { expect, test } from "vitest";
import { wanted } from "./words";

test("a copy is named by a plain word, with its folder or without", () => {
  expect(wanted(["restore"])).toEqual({ what: "restore" });
  for (const name of ["database/older.json.gz", "older.json.gz"]) {
    expect(wanted(["restore", name])).toEqual({ what: "restore", from: "database/older.json.gz" });
  }
  expect(wanted(["copy"])).toEqual({ what: "copy" });
});

test.each([[[]], [["everything"]], [["restore", "--from", "database/older.json.gz"]], [["restore", "one", "two"]], [["copy", "one"]]])(
  "%j is refused rather than guessed at",
  (words) => expect(() => wanted(words)).toThrow(),
);
