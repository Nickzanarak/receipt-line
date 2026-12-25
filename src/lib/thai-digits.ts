/** Replaces Thai digits (๐-๙) with 0-9 and leaves everything else alone. */
export function toArabicDigits(text: string): string {
  return text.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
}
