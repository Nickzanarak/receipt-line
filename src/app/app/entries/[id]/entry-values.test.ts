import { describe, expect, test } from "vitest";
import { formValues, mergeForm, readEntryForm } from "@/app/app/entries/[id]/entry-values";

const entry = {
  direction: "expense",
  total: 128400,
  docDate: "2026-12-09",
  vendorName: "ร้านเมฆ",
  category: "อื่นๆ",
  description: "กล่อง",
  paid: true, dueDate: null,
  vendorTaxId: "1234567890123",
  branch: null,
  docNumber: "IV-1",
  subtotal: 120000,
  discount: null,
  vat: 8400,
  wht: null,
} as const;
const before = formValues(entry);
const read = (change: Record<string, string>) => readEntryForm({ ...before, ...change }, before);
const problems = (change: Record<string, string>) => {
  const result = read(change);
  return result.ok ? [] : Object.keys(result.fields);
};

test("the form shows an entry as people write it", () => {
  expect(before).toMatchObject({ total: "1,284.00", day: "9", month: "12", year: "2026", discount: "", paid: "yes" });
});

test("what was not touched is not sent on, even when it is wrong", () => {
  expect(read({})).toEqual({ ok: true, change: {} });
  expect(read({ vendorName: "ร้านดาว" })).toEqual({ ok: true, change: { vendorName: "ร้านดาว" } });
});

test("the day until when can be left open, but not half of it", () => {
  expect(before).toMatchObject({ dueDay: "", dueMonth: "", dueYear: "" });
  expect(read({ dueDay: "15", dueMonth: "1", dueYear: "2027" })).toEqual({ ok: true, change: { dueDate: "2027-01-15" } });
  expect(problems({ dueDay: "15" })).toEqual(["dueDate"]);
  expect(problems({ dueDay: "31", dueMonth: "2", dueYear: "2027" })).toEqual(["dueDate"]);
  const withDay = formValues({ ...entry, paid: false, dueDate: "2027-01-05" });
  expect(withDay).toMatchObject({ dueDay: "5", dueMonth: "1", dueYear: "2027" });
  expect(readEntryForm({ ...withDay, dueDay: "", dueMonth: "", dueYear: "" }, withDay)).toEqual({ ok: true, change: { dueDate: null } });
  const other = formValues({ ...entry, paid: false, dueDate: "2027-01-09" });
  expect(mergeForm({ ...withDay, dueDay: "7" }, withDay, other).fields.dueDate).toContain("9/1/2570");
});

test("all that was touched is", () => {
  expect(
    read({
      direction: "income",
      total: "๑,๐๐๐",
      day: "31",
      month: "1",
      year: "2025",
      vendorName: "  ",
      category: "ขายสินค้า",
      description: "ขนม  ปัง",
      paid: "no",
      vendorTaxId: "0-1055-61234-56-0",
      branch: "00012",
      docNumber: "",
      subtotal: "",
      discount: "0",
      vat: "65.42",
      wht: "30",
    }),
  ).toEqual({
    ok: true,
    change: {
      direction: "income",
      total: 100000,
      docDate: "2025-01-31",
      vendorName: null,
      category: "ขายสินค้า",
      description: "ขนม ปัง",
      paid: false,
      vendorTaxId: "0105561234560",
      branch: "00012",
      docNumber: null,
      subtotal: null,
      discount: 0,
      vat: 6542,
      wht: 3000,
    },
  });
});

describe("what cannot be right is refused", () => {
  test.each([
    [{ total: "" }, "total"],
    [{ total: "0" }, "total"],
    [{ total: "-5" }, "total"],
    [{ total: "12.345" }, "total"],
    [{ vat: "-1" }, "vat"],
    [{ wht: "สามบาท" }, "wht"],
    [{ month: "2", day: "30" }, "docDate"],
    [{ year: "99999" }, "docDate"],
    [{ description: " " }, "description"],
    [{ description: "ก".repeat(501) }, "description"],
    [{ vendorName: "ก".repeat(201) }, "vendorName"],
    [{ docNumber: "1".repeat(201) }, "docNumber"],
    [{ vendorTaxId: "0105561234561" }, "vendorTaxId"],
    [{ vendorTaxId: "123" }, "vendorTaxId"],
    [{ direction: "sideways" }, "direction"],
    [{ paid: "maybe" }, "paid"],
  ])("%o", (change, field) => {
    expect(problems(change)).toEqual([field]);
  });

  test("all of it at once", () => {
    expect(problems({ total: "x", vat: "x", vendorTaxId: "x" })).toEqual(["total", "vendorTaxId", "vat"]);
  });
});

test("a bill whose amount nobody knows can be saved without one", () => {
  const unread = formValues({ ...entry, total: null });
  expect(readEntryForm({ ...unread, vendorName: "ร้านดาว" }, unread)).toEqual({ ok: true, change: { vendorName: "ร้านดาว" } });
});
