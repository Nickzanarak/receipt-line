import { oneOf, readFields, text, total, type Values, wrong } from "@/app/app/entries/[id]/entry-values";
import { OTHER } from "@/entries/categories";
import type { Monthly, NewMonthly } from "@/entries/monthly";
import { formatBaht } from "@/lib/money";

/** What stands in each field of the form. */
export const monthlyValues = ({ direction, description, category, total, day }: Monthly): Values => ({
  direction,
  description,
  category,
  total: formatBaht(total),
  day: String(day),
});

export const BLANK: Values = { direction: "expense", description: "", category: OTHER, total: "", day: "1" };

const DAYS = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [String(i + 1), i + 1]));
const FIELDS = [
  { name: "direction", from: ["direction"], read: oneOf({ expense: "expense", income: "income" }) },
  { name: "description", from: ["description"], read: text(200, wrong("ใส่ชื่อรายการ เช่น ค่าเช่า")) },
  { name: "total", from: ["total"], read: total },
  { name: "category", from: ["category"], read: text(200, wrong("กรุณาเลือก")) },
  { name: "day", from: ["day"], read: oneOf(DAYS) },
];

export const readMonthly = (values: Values) => readFields<NewMonthly>(FIELDS, values, () => true);
