import { expect, test } from "vitest";
import { z } from "zod";
import { stableId } from "@/lib/stable-id";

test("the same words give the same UUID, others another one", () => {
  expect(stableId("a", "b")).toBe(stableId("a", "b"));
  expect(stableId("a", "b")).not.toBe(stableId("ab"));
  expect(z.uuid().safeParse(stableId("a")).success).toBe(true);
});
