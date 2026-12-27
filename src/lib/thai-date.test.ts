import { describe, expect, test } from "vitest";
import { addMonths, formatThaiDay, formatThaiMonthInFull, parseThaiDate, todayInBangkok } from "@/lib/thai-date";

const today = "2026-12-24";

describe("parseThaiDate", () => {
  test.each([
    "24/12/2569",
    "24-12-2569",
    "24/12/69",
    "24/12/26",
    "24.12.2026",
    "24 ธ.ค. 2569",
    "24 ธ.ค. 69",
    "24 ธันวาคม พ.ศ. 2569",
    "๒๔/๑๒/๒๕๖๙",
    "2026-12-24",
    "24 Dec 2026",
    "24/12/2569 14:05",
    "24ธ.ค.69 14:05 น.",
    "วันที่ 24/12/2569",
    "2569-12-24",
    "วันที่ 24 เดือน ธ.ค. พ.ศ. 2569",
    "๒๔ เดือน ธันวาคม ๒๕๖๙",
    "24 / 12 / 69",
    "24 - 12 - 2569",
    "Dec 24, 2026",
    "December 24th 2026",
    "Date 24/12/2569",
    "DATE: 24/12/2569",
    "14:05 24/12/2569",
    "14:05:33 น. 24 ธ.ค. 69",
    "วันพฤหัสบดีที่ 24 ธันวาคม 2569",
    "วันพฤหัสบดี 24 ธ.ค. 2569",
    "Thu, 24 Dec 2026",
  ])("reads %s", (text) => expect(parseThaiDate(text, today)).toBe("2026-12-24"));

  test.each([
    ["ม.ค.", "มกราคม", "Jan", "01"],
    ["ก.พ.", "กุมภาพันธ์", "Feb", "02"],
    ["มี.ค.", "มีนาคม", "Mar", "03"],
    ["เม.ย.", "เมษายน", "Apr", "04"],
    ["พ.ค.", "พฤษภาคม", "May", "05"],
    ["มิ.ย.", "มิถุนายน", "June", "06"],
    ["ก.ค.", "กรกฎาคม", "July", "07"],
    ["ส.ค.", "สิงหาคม", "Aug", "08"],
    ["ก.ย.", "กันยายน", "Sept", "09"],
    ["ต.ค.", "ตุลาคม", "October", "10"],
    ["พ.ย.", "พฤศจิกายน", "NOV", "11"],
    ["ธ.ค.", "ธันวาคม", "december", "12"],
  ])("month names %s %s %s", (short, full, english, month) => {
    for (const name of [short, full, english]) {
      expect(parseThaiDate(`5 ${name} 2569`, today)).toBe(`2026-${month}-05`);
    }
  });

  test("29 February follows the converted year", () => {
    expect(parseThaiDate("29/02/2567", today)).toBe("2024-02-29");
    expect(parseThaiDate("29/02/2568", today)).toBeNull();
    expect(parseThaiDate("29/02/68", today)).toBeNull();
  });

  test.each(["31/02/2569", "Dec 32, 2026", "14:05", "13/13/2569", "12/24/2026", "24/12/1069", "24/12", "abc", ""])(
    "rejects %j",
    (text) => expect(parseThaiDate(text, today)).toBeNull(),
  );
});

test("Bangkok day starts at 17:00 UTC", () => {
  expect(todayInBangkok(new Date("2026-12-24T16:59:59Z"))).toBe("2026-12-24");
  expect(todayInBangkok(new Date("2026-12-24T18:00:00Z"))).toBe("2026-12-25");
});

test("days and months as headings", () => {
  expect(formatThaiDay("2026-12-27")).toBe("อาทิตย์ 27 ธ.ค.");
  expect(formatThaiDay("2026-01-01", { year: true })).toBe("พฤหัสบดี 1 ม.ค. 2569");
  expect(formatThaiMonthInFull("2026-12")).toBe("ธันวาคม 2569");
});

test("the months before and after", () => {
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-01", -1)).toBe("2025-12");
});
