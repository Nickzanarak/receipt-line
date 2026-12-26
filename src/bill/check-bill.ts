import { hasHiddenPart, matchName } from "@/bill/names";
import type { DocKind, FieldName, RawBill, ReadContext } from "@/bill/types";
import { parseBaht, type Satang } from "@/lib/money";
import { isValidThaiTaxId, normalizeTaxId } from "@/lib/tax-id";
import { parseThaiDate, type IsoDate } from "@/lib/thai-date";

const ROUNDING_TOLERANCE: Satang = 100;
/** VAT is rounded once per bill or once per line, so it can be a few satang off. */
const VAT_TOLERANCE: Satang = 5;
const OTHER_CATEGORY = "อื่นๆ";
const THAI_DIGIT = /[๐-๙]/;
const BAHT_NAMES = ["", "THB", "BAHT", "บาท", "฿"];

export type Direction = "expense" | "income";
export type BillStatus = "saved" | "needs_review" | "incomplete";

export interface Doubt {
  field: FieldName | "direction" | "currency";
  why:
    | "unclear"
    | "missing"
    | "sum_mismatch"
    | "future_date"
    | "old_date"
    | "bad_tax_id"
    | "own_tax_id"
    | "not_positive"
    | "negative"
    | "too_large"
    | "foreign_currency"
    | "unsure_direction"
    | "refund"
    | "unknown_kind";
}

export interface CheckedBill {
  status: BillStatus;
  direction: Direction;
  kind: DocKind;
  handwritten: boolean;
  /** The day the bill was sent when the document shows no readable date. */
  docDate: IsoDate;
  /** The other party: the seller, or on a slip whoever is not the owner. */
  vendorName: string | null;
  vendorTaxId: string | null;
  branch: string | null;
  docNumber: string | null;
  description: string;
  category: string;
  /** Before VAT and with any service or delivery charge, however the document prints it. */
  subtotal: Satang | null;
  discount: Satang | null;
  vat: Satang | null;
  wht: Satang | null;
  total: Satang | null;
  currency: string;
  /** The total as printed, only when it is not in baht. */
  originalTotalText: string | null;
  slipRef: string | null;
  /** Whether this is a full tax invoice. A short one cannot be used to claim VAT back. */
  hasTaxInvoice: boolean;
  /** At most one per field. */
  doubts: Doubt[];
}

/**
 * Turns what the AI copied from a bill into values we can store, and flags
 * whatever a person should look at. Doubtful key fields keep their value next
 * to the warning, except a negative VAT, which is never stored. Other doubtful
 * fields are left blank.
 */
export function checkBill(raw: RawBill, ctx: ReadContext): CheckedBill {
  const doubts: Doubt[] = [];
  const doubt = (field: Doubt["field"], why: Doubt["why"]) => {
    if (!doubts.some((d) => d.field === field)) doubts.push({ field, why });
  };

  const isTaxInvoice = raw.kind === "tax_invoice";
  const isCreditNote = raw.kind === "credit_note";
  const shown = (name: FieldName) => shownText(raw, name);
  const clear = (name: FieldName) => (raw.fields[name].clarity === "clear" ? shown(name) : null);
  /** For fields that must be right: keeps a doubtful value and says why. */
  const key = <T>(name: FieldName, parse: (text: string) => T | null): T | null => {
    const text = shown(name);
    const value = text === null ? null : parse(text);
    if (value === null) doubt(name, "missing");
    return value;
  };
  const hasThaiDigit = (name: FieldName) => THAI_DIGIT.test(shown(name) ?? "");
  const flagIfUnclear = (name: FieldName) => {
    if (raw.fields[name].clarity === "unclear") doubt(name, "unclear");
  };

  const amounts = readAmounts();
  const docDate = readDate();
  const direction = readDirection();
  const docNumber = isTaxInvoice ? key("docNumber", (text) => text) : clear("docNumber");
  const vendorTaxId = readTaxId();
  if (isTaxInvoice) {
    flagIfUnclear("docNumber");
    flagIfUnclear("vendorTaxId");
  }

  return {
    status: amounts.total === null ? "incomplete" : doubts.length > 0 ? "needs_review" : "saved",
    direction,
    kind: raw.kind,
    handwritten: raw.handwritten,
    docDate,
    vendorName: partyName(otherParty(raw.kind, direction)),
    vendorTaxId,
    branch: clear("branch"),
    docNumber,
    description: raw.description.trim(),
    category: pickCategory(raw.category, ctx.categories[direction]),
    ...amounts,
    slipRef: clear("slipRef"),
    hasTaxInvoice: isTaxInvoice,
    doubts,
  };

  function readAmounts() {
    const code = raw.currency.trim().toUpperCase();
    if (!BAHT_NAMES.includes(code)) {
      doubt("currency", "foreign_currency");
      return {
        subtotal: null,
        discount: null,
        vat: null,
        wht: null,
        total: null,
        currency: code,
        originalTotalText: shown("total"),
      };
    }

    // A credit note prints its amounts with or without a minus.
    const signed = isCreditNote ? absolute : (amount: Satang | null) => amount;
    const total = signed(key("total", parseBaht));
    const vat = signed(isTaxInvoice ? key("vat", parseBaht) : optionalAmount("vat"));
    const discount = absolute(optionalAmount("discount"));
    const wht = absolute(optionalAmount("wht"));
    const otherCharges = optionalAmount("otherCharges");
    const untaxed = optionalAmount("untaxed");
    let subtotal = signed(optionalAmount("subtotal"));

    if (total !== null && total <= 0) doubt("total", "not_positive");

    if (total !== null) {
      const gross = total + (wht ?? 0);
      const beforeVat = gross - (vat ?? 0) + (discount ?? 0);
      const vatFits = vat !== null && vatAgrees(gross - (untaxed ?? 0), vat, false);
      // A part that is printed but unreadable would make a correct total look wrong.
      const allRead = Object.entries({ vat, discount, wht, otherCharges }).every(
        ([name, amount]) => amount !== null || shown(name as FieldName) === null,
      );
      const canAdd = subtotal !== null && allRead;

      if (subtotal !== null && canAdd && !isClose(subtotal, beforeVat)) {
        // Shops print subtotals that include VAT or leave out other charges.
        // The total is still right when the VAT on the bill agrees with it.
        const pricesIncludeVat =
          raw.kind === "short_tax_invoice" && isClose(subtotal - (discount ?? 0), gross);
        if (
          isClose(subtotal + (otherCharges ?? 0), beforeVat) ||
          vatFits ||
          (pricesIncludeVat && vat !== null && vatAgrees(gross, vat, true))
        ) {
          subtotal = beforeVat;
        } else {
          doubt("total", "sum_mismatch");
        }
      } else if (vat !== null && allRead && vat > highestVat(gross + (discount ?? 0))) {
        doubt("vat", "too_large");
      } else if (isTaxInvoice && !canAdd && vat !== null && !vatFits) {
        doubt("total", "sum_mismatch");
      }
      // Digits such as ๗ and ๙ are misread and still called clear.
      if (hasThaiDigit("total") && !vatFits) doubt("total", "unclear");
    }
    flagIfUnclear("total");
    // The AI can take the discount on the next line for the VAT. The amounts
    // still add up then, so the comparison above does not notice.
    const isNegativeVat = vat !== null && vat < 0;
    if (isNegativeVat) doubt("vat", "negative");
    if (isTaxInvoice) flagIfUnclear("vat");

    return {
      subtotal,
      discount,
      vat: isNegativeVat ? null : vat,
      wht,
      total,
      currency: "THB",
      originalTotalText: null,
    };
  }

  function partyName(name: FieldName): string | null {
    const text = shown(name);
    // The AI may call a name unclear only because the bank hides part of it.
    const value = text !== null && hasHiddenPart(text) ? text : clear(name);
    // Cash bill forms print "ร้าน" in front of the name.
    return value?.replace(/^ร้าน\s+(?=ร้าน)/, "") ?? null;
  }

  function optionalAmount(name: FieldName): Satang | null {
    const text = clear(name);
    return text === null ? null : parseBaht(text);
  }

  function readDate(): IsoDate {
    const date = key("docDate", (text) => parseThaiDate(text, ctx.today));
    if (date === null) return ctx.today;
    if (date > ctx.today) doubt("docDate", "future_date");
    else if (date < oneYearBefore(ctx.today)) doubt("docDate", "old_date");
    flagIfUnclear("docDate");
    // The AI mixes up Thai digits such as ๗ and ๙ and still calls them clear.
    if (hasThaiDigit("docDate")) doubt("docDate", "unclear");
    return date;
  }

  function readTaxId(): string | null {
    const text = isTaxInvoice ? key("vendorTaxId", (value) => value) : clear("vendorTaxId");
    const id = text === null ? null : normalizeTaxId(text);
    // An invoice also prints the buyer's ID, and the AI can pick the wrong one.
    if (id !== null && ctx.ownTaxIds.includes(id)) {
      if (isTaxInvoice) doubt("vendorTaxId", "own_tax_id");
      return null;
    }
    const isValid = id !== null && isValidThaiTaxId(id);
    if (!isTaxInvoice) return isValid ? id : null;
    if (text !== null && !isValid) doubt("vendorTaxId", "bad_tax_id");
    return id;
  }

  /** Expense unless a slip clearly shows money coming in. */
  function readDirection(): Direction {
    const own = (name: FieldName): "yes" | "maybe" | "no" => {
      const text = shown(name);
      if (text === null) return "no";
      const matches = ctx.ownNames.map((ownName) => matchName(text, ownName));
      return matches.includes("yes") ? "yes" : matches.includes("maybe") ? "maybe" : "no";
    };

    if (isCreditNote) {
      doubt("direction", "refund");
      return own("vendorName") === "yes" ? "expense" : "income";
    }
    if (raw.kind === "transfer_slip") {
      const payer = own("payerName");
      const payee = own("payeeName");
      if (payee === "yes" && payer === "no") return "income";
      if (payer !== "yes" || payee !== "no") doubt("direction", "unsure_direction");
      return "expense";
    }
    // The owner's own receipt may be a sale, and a sender and a receiver mean
    // the AI took a slip for something else. Both can be money coming in.
    const looksLikeSlip = shown("payerName") !== null && shown("payeeName") !== null;
    if (own("vendorName") !== "no" || own("payeeName") !== "no" || looksLikeSlip) {
      doubt("direction", "unsure_direction");
    }
    if (raw.kind === "other") doubt("direction", "unknown_kind");
    return "expense";
  }
}

function shownText(raw: RawBill, name: FieldName): string | null {
  const { text, clarity } = raw.fields[name];
  return clarity === "absent" ? null : text?.trim() || null;
}

/** On a slip the AI's vendorName is the bank that issued it. */
function otherParty(kind: DocKind, direction: Direction): FieldName {
  if (kind !== "transfer_slip") return "vendorName";
  return direction === "income" ? "payerName" : "payeeName";
}

function pickCategory(category: string, allowed: string[]): string {
  const name = category.trim();
  return allowed.includes(name) ? name : OTHER_CATEGORY;
}

/** Whether `vat` is the 7% inside `gross`, or less when only some goods may be taxed. */
export function vatAgrees(gross: Satang, vat: Satang, someUntaxed: boolean): boolean {
  const difference = (gross * 7) / 107 - vat;
  return vat > 0 && difference >= -VAT_TOLERANCE && (someUntaxed || difference <= VAT_TOLERANCE);
}

/** The most VAT a bill can carry. Vouchers taken off after VAT count as part of the price. */
export function highestVat(price: Satang): Satang {
  return ((price + ROUNDING_TOLERANCE) * 7) / 107 + VAT_TOLERANCE;
}

export function isClose(a: Satang, b: Satang): boolean {
  return Math.abs(a - b) <= ROUNDING_TOLERANCE;
}

function absolute(amount: Satang | null): Satang | null {
  return amount === null ? null : Math.abs(amount);
}

function oneYearBefore(date: IsoDate): IsoDate {
  return `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
}
