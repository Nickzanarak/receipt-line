import { expect, test } from "vitest";
import { sameName } from "@/bill/names";

test.each([
  // the plan's cases
  ["นาย สมชาย ใ***", "สมชาย ใจดี", true],
  ["น.ส. สมหญิง ร", "นางสาวสมหญิง รักดี", true],
  ["บริษัท กาแฟดี จำกัด", "บจก. กาแฟดี", true],
  ["สมหญิง ใจดี", "สมชาย ใจดี", false],
  ["สมชาย ม***", "สมชาย ใจดี", false],
  ["", "สมชาย ใจดี", false],
  // titles and company words written without a space
  ["นายสมชาย ใจดี", "สมชาย ใจดี", true],
  ["บริษัทกาแฟดีจำกัด (มหาชน)", "บมจ.กาแฟดี", true],
  ["ร้านกาแฟดี", "กาแฟดี", true],
  // English slips
  ["MR. SOMCHAI J***", "Somchai Jaidee", true],
  ["Coffee Dee Co., Ltd.", "COFFEE DEE", true],
  ["SOMCHAI XXXXX", "Somchai Jaidee", true],
  // the AI sometimes adds a letter in front of the marks: "แ***" becomes "แก***"
  ["นาย ปกรณ์ แก***", "ปกรณ์ แสงทอง", true],
  ["MR. SOMCHAI JXXX", "Somchai Jaidee", true],
  ["นาย ปกรณ์ แก", "ปกรณ์ แสงทอง", false],
  // not enough to go on
  ["นาย ส***", "สมชาย ใจดี", false],
  ["*** ใจดี", "สมชาย ใจดี", false],
  ["บริษัท จำกัด", "บริษัท จำกัด", false],
  ["สมชาย การค้า", "สมชาย ใจดี", false],
])("sameName(%j, %j) is %s", (a, b, want) => {
  expect(sameName(a, b)).toBe(want);
  expect(sameName(b, a)).toBe(want);
});
