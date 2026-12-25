const PERSON_TITLE = /^(?:นางสาว|น\.\s*ส\.|นส\.|นาย|นาง|คุณ|ดร\.|(?:mrs|mr|ms|miss)(?:\.|\s))\s*/;
const COMPANY_WORDS =
  /ห้างหุ้นส่วนจำกัด|บริษัท|บจก\.?|บมจ\.?|หจก\.?|\(?มหาชน\)?|จำกัด|^ร้าน|\b(?:company|co|ltd|limited|public|plc)\b/g;
const MASK = /[*x.,]/g;

/**
 * Whether two printed names can be the same person or company. Bank slips hide
 * part of the surname ("สมชาย ใ***"), so later words only need to agree as far
 * as both show. The first word must match in full.
 */
export function sameName(a: string, b: string): boolean {
  const [first, ...rest] = words(a);
  const [otherFirst, ...otherRest] = words(b);
  if (!first || first.length < 2 || first !== otherFirst) return false;

  return rest.every((word, i) => {
    const other = otherRest[i];
    return other === undefined || word.startsWith(other) || other.startsWith(word);
  });
}

function words(name: string): string[] {
  return name
    .toLowerCase()
    .replaceAll("ํา", "ำ") // same letter typed as two characters
    .trim()
    .replace(PERSON_TITLE, "")
    .replace(COMPANY_WORDS, " ")
    .replace(MASK, "")
    .split(/\s+/)
    .filter(Boolean);
}
