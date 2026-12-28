// Read by next.config.ts too, so nothing here may import with "@/".

/**
 * Who we are, on every public page. The owner decides these. `operator` is who
 * offers the service, by law a person or a company, and `contact` an email
 * address for questions about personal data.
 */
const BRAND = {
  name: "จดบิล",
  nameIsFinal: false,
  operator: null as string | null,
  contact: null as string | null,
};
export const NAME = BRAND.name;
export const ABOUT = "ส่งรูปบิลใน LINE แล้วได้รายรับรายจ่ายที่จดเสร็จ ดูยอดบนเว็บและโหลดเป็น Excel";

/** Everybody may know it. Strangers get no further than the invite code. */
const TEST_BOT = "@435apwrk";
/** Where chat apps get the preview picture of a link to the test site. */
export const TEST_ADDRESS = "https://receipt-line-lake.vercel.app";

export type Site = typeof BRAND & {
  /** For customers. Otherwise it is the test site, or this computer. */
  isLive: boolean;
  /** Without a slash at the end. */
  address: string | null;
  /** The ID that people see, with its @. */
  lineId: string | null;
};

export function siteFrom(env: Record<string, string | undefined>): Site {
  const { SITE_ADDRESS: typed, LINE_BOT_BASIC_ID: lineId } = env;
  if (!typed) return { ...BRAND, isLive: false, address: null, lineId: lineId || TEST_BOT };
  const url = URL.canParse(typed) ? new URL(typed) : null;
  const isRight = url?.protocol === "https:" && url.pathname === "/" && !url.search && !url.hostname.endsWith(".vercel.app");
  if (!isRight) throw new Error("SITE_ADDRESS must be our own domain, such as https://example.co");
  return { ...BRAND, isLive: true, address: url.origin, lineId: lineId || null };
}

/** What has to be there before customers may come. Empty when nothing is missing. */
export function missingForCustomers(site: Site, policies: Record<string, string>): string[] {
  return [
    !site.nameIsFinal && "the name (BRAND in src/site/site.ts)",
    !site.operator && "who offers the service (BRAND in src/site/site.ts)",
    !site.contact && "an email address for questions (BRAND in src/site/site.ts)",
    !site.lineId && "LINE_BOT_BASIC_ID",
    ...Object.entries(policies).map(
      ([document, version]) => version.startsWith("draft") && `the checked text of ${document} (src/accounts/policies.ts)`,
    ),
  ].filter((line) => line !== false);
}

export const site = siteFrom(process.env);

export const addOnLine = (lineId: string) => `https://line.me/R/ti/p/${encodeURIComponent(lineId)}`;
