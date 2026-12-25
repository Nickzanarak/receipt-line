const PERSON_TITLE = /^(?:นางสาว|น\.\s*ส\.|นส\.|นาย|นาง|คุณ|ดร\.|(?:mrs|mr|ms|miss)(?:\.|\s))\s*/;
const COMPANY_WORDS =
  /ห้างหุ้นส่วนจำกัด|บริษัท|บจก\.?|บมจ\.?|หจก\.?|\(?มหาชน\)?|จำกัด|^ร้าน|\b(?:company|co|ltd|limited|public|plc)\b/g;
const MASK = /[*x.,]/g;
const HIDDEN = /\*|x{3}/i;
/** Only the first letter is safe: the AI may add one it thinks is behind the marks. */
const HIDDEN_WORD = /(\S)[^\s*]*(?:\*|x{3})\S*/g;

/**
 * Whether a printed name is the given own name. Bank slips hide part of the
 * surname ("สมชาย ใ***"), so later words only need to agree as far as they are
 * printed. A first name alone, or extra words, can be somebody else: "maybe".
 */
export function matchName(printed: string, own: string): "yes" | "maybe" | "no" {
  const [first, ...rest] = words(printed);
  const [ownFirst, ...ownRest] = words(own);
  if (!first || first.length < 2 || first !== ownFirst) return "no";

  const agrees = rest.every((word, i) => ownRest[i] === undefined || ownRest[i].startsWith(word));
  if (!agrees) return "no";
  return rest.length === ownRest.length ? "yes" : "maybe";
}

/** Whether a bank printed marks over part of this name. */
export function hasHiddenPart(name: string): boolean {
  return HIDDEN.test(name);
}

function words(name: string): string[] {
  return name
    .toLowerCase()
    .replaceAll("ํา", "ำ") // same letter typed as two characters
    .trim()
    .replace(PERSON_TITLE, "")
    .replace(COMPANY_WORDS, " ")
    .replace(HIDDEN_WORD, "$1")
    .replace(MASK, "")
    .split(/\s+/)
    .filter(Boolean);
}
