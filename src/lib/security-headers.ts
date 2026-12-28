// What browsers may do on our pages. Imported by next.config.ts, so without "@/".

/** Pictures and files of bills go straight between the browser and here. */
const STORAGE = "https://*.supabase.co";

/** Nobody shows our pages inside theirs, and no form sends anything elsewhere. */
const everywhere = (frame = "'none'") => ["base-uri 'self'", "form-action 'self'", `frame-ancestors ${frame}`, "object-src 'none'"];

/**
 * React writes everything that people typed as text, so this is the second
 * lock. 'unsafe-inline' is for the scripts of Next.js itself: allowing them one
 * by one would mean that no page can be made ahead.
 */
const contentRules = (isDev: boolean) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${STORAGE}`,
  `connect-src 'self' ${STORAGE}${isDev ? " ws:" : ""}`,
  `frame-src 'self' blob: ${STORAGE}`,
];

/** For `headers` in next.config.ts. A later rule replaces the same header of an earlier one. */
export const securityHeaders = (isDev: boolean) => [
  {
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      { key: "Content-Security-Policy", value: [...contentRules(isDev), ...everywhere()].join("; ") },
    ],
  },
  // LINE's library loads more of itself from LINE, from addresses that LINE may change.
  { source: "/line", headers: [{ key: "Content-Security-Policy", value: everywhere().join("; ") }] },
  // While developing, a PDF inside the page of its entry comes from us. Online it comes from the storage.
  ...(isDev ? [{ source: "/api/local-files/:path*", headers: [{ key: "Content-Security-Policy", value: everywhere("'self'").join("; ") }] }] : []),
];
