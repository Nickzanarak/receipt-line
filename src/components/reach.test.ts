import { redirect } from "next/navigation";
import { expect, test } from "vitest";
import { reach } from "@/components/reach";

test("without an answer what was typed stays, and says what to do", async () => {
  const last = { values: { total: "65" } };
  expect(await reach(Promise.reject(new TypeError("Failed to fetch")), last)).toEqual({ ...last, problem: expect.stringContaining("อินเทอร์เน็ต") });
  expect(await reach(Promise.resolve({ values: {} }), last)).toEqual({ values: {} });
});

test("going to another page still works", async () => {
  await expect(reach((async (): Promise<object> => redirect("/login"))(), {})).rejects.toThrow("NEXT_REDIRECT");
});
