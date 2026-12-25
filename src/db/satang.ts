import { customType } from "drizzle-orm/pg-core";
import { formatBaht, type Satang } from "@/lib/money";

/** Baht with two exact decimals in the database, whole satang in our code. */
export const satang = customType<{ data: Satang; driverData: string }>({
  // Wide enough for every safe integer, so a misread total never fails to save.
  dataType: () => "numeric(16, 2)",
  toDriver(value) {
    if (!Number.isSafeInteger(value)) throw new Error(`${value} is not a whole number of satang`);
    return formatBaht(value).replaceAll(",", "");
  },
  fromDriver: (value) => Number(value.replace(".", "")),
});
