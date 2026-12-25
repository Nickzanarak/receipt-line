import { expect, test } from "vitest";
import { matchName } from "@/bill/names";

test.each([
  // the plan's cases
  ["นาย สมชาย ใ***", "สมชาย ใจดี", "yes"],
  ["น.ส. สมหญิง ร", "นางสาวสมหญิง รักดี", "yes"],
  ["บริษัท กาแฟดี จำกัด", "บจก. กาแฟดี", "yes"],
  ["สมหญิง ใจดี", "สมชาย ใจดี", "no"],
  ["สมชาย ม***", "สมชาย ใจดี", "no"],
  ["", "สมชาย ใจดี", "no"],
  // titles and company words written without a space
  ["นายสมชาย ใจดี", "สมชาย ใจดี", "yes"],
  ["บริษัทกาแฟดีจำกัด (มหาชน)", "บมจ.กาแฟดี", "yes"],
  ["ร้านกาแฟดี", "กาแฟดี", "yes"],
  // English slips
  ["MR. SOMCHAI J***", "Somchai Jaidee", "yes"],
  ["Coffee Dee Co., Ltd.", "COFFEE DEE", "yes"],
  // the AI sometimes adds a letter in front of the marks: "แ***" becomes "แก***"
  ["นาย ปกรณ์ แก***", "ปกรณ์ แสงทอง", "yes"],
  ["MR. SOMCHAI JXXX", "Somchai Jaidee", "yes"],
  ["นาย ปกรณ์ แก", "ปกรณ์ แสงทอง", "no"],
  // a first name alone, or words we do not know, can be somebody else
  ["SOMCHAI XXXXX", "Somchai Jaidee", "maybe"],
  ["ร้านสมชาย", "สมชาย ใจดี", "maybe"],
  ["บจก. กาแฟดี เทรดดิ้ง", "บริษัท กาแฟดี จำกัด", "maybe"],
  ["นาย สมชาย ใ***", "สมชาย", "maybe"],
  // a longer surname that only starts the same way
  ["สมชาย ใจดีมาก", "สมชาย ใจดี", "no"],
  // not enough to go on
  ["นาย ส***", "สมชาย ใจดี", "no"],
  ["*** ใจดี", "สมชาย ใจดี", "no"],
  ["บริษัท จำกัด", "บริษัท จำกัด", "no"],
  ["สมชาย การค้า", "สมชาย ใจดี", "no"],
])("%j on a slip, own name %j: %s", (printed, own, want) => {
  expect(matchName(printed, own)).toBe(want);
});
