import { z } from "zod";

const Before = z.string().transform((text) => JSON.parse(text)).pipe(z.record(z.string(), z.string()));

/** What the fields said when the page was opened, from a hidden field of the form. */
export function readBefore(text: string | undefined): Record<string, string> {
  try {
    return Before.parse(text);
  } catch {
    return {};
  }
}
