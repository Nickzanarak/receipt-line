import type { Actor } from "@/auth/actor";
import { trustedItems } from "@/bill/note-reader";
import { BillReadError, type Usage } from "@/bill/types";
import { cardOf } from "@/chat/actions";
import { answerChange, answerConfirm } from "@/chat/change-answer";
import type { ChatDeps } from "@/chat/handle";
import { answerMenu, menuWord } from "@/chat/menu";
import { type ParsedChange, parseChange } from "@/chat/parse-change";
import { type Note, type ParsedNote, parseNote } from "@/chat/parse-note";
import { takeWhen, type When } from "@/chat/parse-when";
import { askAmount, monthlyAdded, refusal, SAY } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { type Tx, withScope } from "@/db/scope";
import { NOTE, NOTE_UNCLEAR, noteUsage } from "@/entries/ai-usage";
import type { Change } from "@/entries/apply-change";
import { categoriesOf, type Category, namesOf, pickCategory } from "@/entries/categories";
import { type By, changeEntry, confirmEntry, entryByShortName, entryOfMessage, trashEntry } from "@/entries/change-entry";
import { entriesOfMessage } from "@/entries/entry";
import { addMonthly } from "@/entries/monthly";
import { hasTypedTooMuch, type NewNote, saveNotes, usualCategory } from "@/entries/save-notes";
import { logError } from "@/lib/log";
import { addDays, type IsoDate, todayInBangkok } from "@/lib/thai-date";
import { isBudgetUsed } from "@/service/budget";

type TextMessage = Extract<Incoming, { kind: "text" }>;

/** "แก้ #1a2b3c ยอด 70", as our edit button begins it. */
const NAMED_ENTRY = /^(แก้(?:ไข)?|ลบ)\s*#([0-9a-f]{6})(?![0-9a-z])\s*([\s\S]*)$/i;
/** Not "แก้วน้ำ 50", which is something to buy. */
const WANTS_CHANGE = /^(?:แก้(?:ไข)?|ลบ)(?:$|[\s#])/;
/** Fields that no new entry begins with. "ร้าน แม็คโคร 500" can be one. */
const ONLY_IN_CHANGES: (keyof Change)[] = ["dueDate", "total", "docDate", "paid", "direction", "category", "docNumber"];

/** A correction when it is about an entry, otherwise something to note down. */
export async function handleText(deps: ChatDeps, actor: Actor, message: TextMessage): Promise<Answer[]> {
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: actor.userId }, run);
  const text = message.text.trim();
  const menu = menuWord(text);
  if (menu) return answerMenu(deps, actor, menu);
  // The day on which they wrote it. We may only get to it on the next.
  const today = todayInBangkok(new Date(message.at));
  const by = { ...actor, askedAt: new Date(message.at) };

  const named = NAMED_ENTRY.exec(text);
  if (named) {
    const [, verb, start, rest] = named;
    const id = await asThem((tx) => entryByShortName(tx, actor, start.toLowerCase()));
    if (!id) return [SAY.notFound];
    return change(deps, by, id, verb === "ลบ" ? { kind: "delete" } : parseChange(rest, today));
  }
  const { channel, repliesTo } = message;
  const about = repliesTo ? await asThem((tx) => entryOfMessage(tx, actor, { channel, messageId: repliesTo })) : null;
  if (about === "several") return [SAY.whichEntry];
  if (about) return change(deps, by, about, parseChange(text, today));
  if (isAboutAnEntry(text, today)) return [repliesTo ? SAY.notFound : SAY.whichEntry];

  const saved = await asThem((tx) => entriesOfMessage(tx, message, { withDeleted: true }));
  if (saved.length > 0) return saved.map((entry) => cardOf(entry));
  const when = takeWhen(text, today);
  const refused = when.kind === "none" ? null : refusal(actor, deps.webLink);
  if (refused) return [refused];
  if (when.kind === "due_unclear") return [SAY.howToDue];
  if (when.kind === "monthly_unclear") return [SAY.howToMonthly];
  const words = "rest" in when ? when.rest : message.text;
  return note(deps, actor, { ...message, text: words }, parseNote(words), today, when);
}

async function change({ db }: ChatDeps, by: By, id: string, wanted: ParsedChange): Promise<Answer[]> {
  if (wanted.kind === "unknown") return [SAY.howToChange];
  return withScope(db, { userId: by.userId }, async (tx) => {
    switch (wanted.kind) {
      case "delete":
        return answerChange(await trashEntry(tx, by, id));
      case "confirm":
        return answerConfirm(await confirmEntry(tx, by, id));
      case "change":
        return answerChange(await changeEntry(tx, by, id, wanted.change), "✏️ แก้ไขแล้ว");
    }
  });
}

/** Somebody who wants to correct something, but did not answer its card. */
function isAboutAnEntry(text: string, today: IsoDate): boolean {
  if (WANTS_CHANGE.test(text)) return true;
  // A number alone can be a new entry whose name is missing.
  if (parseNote(text).kind === "only_amount") return false;
  const parsed = parseChange(text, today);
  if (parsed.kind === "change") return ONLY_IN_CHANGES.some((field) => field in parsed.change);
  return parsed.kind === "delete";
}

async function note(
  deps: ChatDeps,
  actor: Actor,
  message: TextMessage,
  parsed: ParsedNote,
  today: IsoDate,
  when: When,
): Promise<Answer[]> {
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: actor.userId }, run);
  switch (parsed.kind) {
    case "other":
      return [refusal(actor, deps.webLink) ?? SAY.how];
    case "only_amount":
      return [SAY.whatFor];
    case "only_name":
      return [askAmount(parsed.name)];
    case "in_words":
      return [SAY.inDigits];
    case "price_each":
      return [SAY.wholeAmount];
    case "too_many":
      return [SAY.tooMany];
  }
  const refused = refusal(actor, deps.webLink);
  if (refused) return [refused];
  if (await asThem((tx) => hasTypedTooMuch(tx, actor))) return [SAY.tooOften];

  const { categories, usual, mayAsk } = await asThem(async (tx) => {
    const categories = await categoriesOf(tx, actor.businessId);
    const usual: (Category | null)[] = [];
    for (const item of parsed.kind === "items" ? parsed.items : []) {
      usual.push(await usualCategory(tx, categories, actor.businessId, item));
    }
    return { categories, usual, mayAsk: !(await isBudgetUsed(tx)) };
  });
  const isKnown = parsed.kind === "items" && usual.every((category) => category !== null);
  const answer = isKnown || !mayAsk ? NOT_ASKED : await askAi(deps, message, categories, today);

  let notes: NewNote[];
  if (parsed.kind === "items") {
    // What our rules understood is certain. The AI only names the category, and
    // only when it saw as many entries as we did.
    const seen = answer.items.length === parsed.items.length ? answer.items : [];
    notes = parsed.items.map((item, i) => {
      const category = usual[i] ?? pickCategory(categories, item.direction, seen[i]?.category ?? "");
      return toNewNote(item, category, today);
    });
  } else {
    notes = trustedItems(message.text, answer.items, today).map(({ category, ...item }) => ({
      ...item,
      categoryId: pickCategory(categories, item.direction, category).id,
    }));
  }
  if (notes.length === 0) {
    await asThem((tx) => noteUsage(tx, actor.businessId, answer.usage, NOTE_UNCLEAR));
    return [SAY.howToNote];
  }
  // One day, and one amount that it is about.
  const isOne = notes.length === 1;
  return asThem(async (tx) => {
    if (when.kind !== "none" && !isOne) {
      await noteUsage(tx, actor.businessId, answer.usage, NOTE_UNCLEAR);
      return [when.kind === "due" ? SAY.howToDue : SAY.howToMonthly];
    }
    await noteUsage(tx, actor.businessId, answer.usage, NOTE);
    if (when.kind === "monthly") {
      const [{ categoryId, direction, description, total }] = notes;
      const category = categories.find(({ id }) => id === categoryId)!.name;
      const added = await addMonthly(tx, actor, message.messageId, { direction, description, total, category, day: when.day }, today);
      if (!added.ok) return [SAY.tooManyMonthly];
      const { monthly, made } = added;
      return [monthlyAdded(monthly, made.length > 0, deps.webLink("/app/settings/monthly")), ...made.map((entry) => cardOf(entry))];
    }
    const due = when.kind === "due" ? { dueDate: when.date, paid: false } : {};
    const entries = await saveNotes(tx, actor, message, notes.map((one) => ({ ...one, ...due })));
    return entries.map((entry) => cardOf(entry));
  });
}

const toNewNote = ({ daysAgo, ...item }: Note, category: Category, today: IsoDate): NewNote => ({
  ...item,
  categoryId: category.id,
  docDate: addDays(today, -daysAgo),
});

const NOT_ASKED: { items: Awaited<ReturnType<ChatDeps["readNote"]>>["items"]; usage: Usage | null } = {
  items: [],
  usage: null,
};

/** Typing must work without the AI as well, so an outage is only noted. */
async function askAi(
  { channel, readNote }: ChatDeps,
  { sender, text }: TextMessage,
  categories: Category[],
  today: IsoDate,
): Promise<typeof NOT_ASKED> {
  await channel.busy(sender);
  try {
    return await readNote(text, { today, categories: namesOf(categories) });
  } catch (error) {
    logError("the AI could not read a note", error);
    return { items: [], usage: error instanceof BillReadError ? error.usage : null };
  }
}
