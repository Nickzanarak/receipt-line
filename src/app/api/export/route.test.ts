import { eq } from "drizzle-orm";
import { unzipSync } from "fflate";
import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { makeTicket } from "@/export/ticket";
import { addBusiness, addTransaction, createTestDb } from "../../../../tests/helpers/db";
import { memoryFiles } from "../../../../tests/helpers/files";
import { readXlsx } from "../../../../tests/helpers/xlsx";

const db = await createTestDb();
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/storage/bill-files", () => ({ billFiles: () => memoryFiles() }));
const { GET } = await import("@/app/api/export/route");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const { id } = await addTransaction(db, shop, { vendorName: "ร้านเรา" });
await addTransaction(db, other, { vendorName: "ร้านคนอื่น" });
const december = { file: "excel", from: "2026-12-01", to: "2026-12-31" } as const;
const get = (ticket: string) => GET(new NextRequest(`https://web.example/api/export?${new URLSearchParams({ ticket })}`));

test("gives the entries of the person on the ticket and of nobody else", async () => {
  const response = await get(await makeTicket(shop.userId, december));
  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": expect.stringMatching(/^attachment; filename="entries-2026-12-01-2026-12-31\.xlsx"; filename\*=UTF-8''%E0/),
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
  });
  const [everything] = readXlsx(new Uint8Array(await response.arrayBuffer()));
  const text = JSON.stringify(everything.rows);
  expect(text).toContain("ร้านเรา");
  expect(text).not.toContain("ร้านคนอื่น");
  expect(Object.values(everything.links)).toEqual([`https://web.example/app/entries/${id}`]);
});

test("a suspended account can still take its entries out", async () => {
  await db.update(schema.users).set({ status: "suspended" }).where(eq(schema.users.id, shop.userId));
  expect((await get(await makeTicket(shop.userId, december))).status).toBe(200);
});

test("gives everything as a ZIP that is not kept anywhere", async () => {
  const response = await get(await makeTicket(shop.userId, { file: "everything", part: 1 }));
  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/zip",
    "content-disposition": expect.stringMatching(/^attachment; filename="everything-[\d-]+\.zip"; filename\*=UTF-8''%E0/),
    "cache-control": "private, no-store",
  });
  const text = JSON.stringify(readXlsx(unzipSync(new Uint8Array(await response.arrayBuffer()))["รายการทั้งหมด.xlsx"]));
  expect(text).toContain("ร้านเรา");
  expect(text).not.toContain("ร้านคนอื่น");
  expect((await get(await makeTicket(shop.userId, { file: "everything", part: 2 }))).status).toBe(404);
});

test("without a ticket that is good there is only a hint", async () => {
  const session = (await sessionCookie({ userId: shop.userId })).value;
  for (const ticket of ["", "x", session, await makeTicket(crypto.randomUUID(), december)]) {
    const response = await get(ticket);
    expect(response.status).toBe(401);
    expect(await response.text()).toContain("หมดอายุ");
  }
});
