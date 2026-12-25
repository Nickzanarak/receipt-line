import { expect, test } from "vitest";
import { isValidThaiTaxId, normalizeTaxId } from "@/lib/tax-id";

test("normalizeTaxId", () => {
  expect(normalizeTaxId("0-1075-42000-01-1")).toBe("0107542000011");
  expect(normalizeTaxId(" ๐๑๐๗๕๔๒๐๐๐๐๑๑ ")).toBe("0107542000011");
  expect(normalizeTaxId("12345")).toBeNull();
  expect(normalizeTaxId("010754200001X")).toBeNull();
});

test("isValidThaiTaxId", () => {
  expect(isValidThaiTaxId("0107542000011")).toBe(true);
  expect(isValidThaiTaxId("0107542000012")).toBe(false);
  expect(isValidThaiTaxId("12345")).toBe(false);
});
