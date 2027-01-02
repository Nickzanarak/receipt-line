import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgRole,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Doubt } from "@/bill/check-bill";
import { RawBillSchema } from "@/bill/types";
import type { Answer, Incoming } from "@/chat/types";
import { satang } from "@/db/satang";
import { BILLS_PER_MONTH } from "@/entries/allowance";

// Rules that must never break are written here, not only in the code that
// writes the rows. References between tables of a customer include the business,
// so that a row can never point into the data of another one.
//
// Every table has policies, or is closed. They apply to the role "app", which
// withScope uses for every query. What that role may do with a table at all is
// granted in the migrations.

/** Where something came from. Telegram and Discord join in phase 2. */
export const channel = pgEnum("channel", ["line", "web"]);
export const accountStatus = pgEnum("account_status", ["active", "suspended"]);
export const role = pgEnum("role", ["owner"]);
export const direction = pgEnum("direction", ["expense", "income"]);
export const entryStatus = pgEnum("entry_status", ["saved", "needs_review", "incomplete"]);
export const documentKind = pgEnum("document_kind", RawBillSchema.shape.kind.enum);
export const eventStatus = pgEnum("event_status", ["pending", "done", "failed"]);
export const policyDocument = pgEnum("policy_document", ["privacy", "terms"]);

const app = pgRole("app").existing();
const isMe = (id: AnyPgColumn) => sql`${id} = (select private.current_user_id())`;
const isMine = (businessId: AnyPgColumn) =>
  sql`${businessId} in (select private.allowed_business_ids())`;
/** Applies to the row as it is and as it would become. */
const only = (name: string, rows: SQL, action: "all" | "select" | "update" = "all") =>
  pgPolicy(name, {
    to: app,
    for: action,
    using: rows,
    withCheck: action === "select" ? undefined : rows,
  });

/**
 * An account that is suspended or being closed can look and download, but not add. A job of ours asks for
 * the business only, so its owner counts as well as the person who is asking.
 */
const notSuspended = (name: string, businessId: AnyPgColumn) =>
  pgPolicy(name, {
    as: "restrictive",
    to: app,
    for: "insert",
    withCheck: sql`${businessId} in (select id from businesses where status = 'active' and delete_after is null)
      and not exists (select 1 from users where status <> 'active' and (
        id = (select private.current_user_id())
        or id in (select user_id from memberships where business_id = ${businessId} and role = 'owner')))`,
  });

/** Whoever is named as the one who did it belongs to the business. */
const byOneOfUs = (name: string, userId: AnyPgColumn, businessId: AnyPgColumn) =>
  pgPolicy(name, {
    as: "restrictive",
    to: app,
    for: "insert",
    withCheck: sql`${userId} is null
      or ${userId} in (select user_id from memberships where business_id = ${businessId})`,
  });

const id = () => uuid().primaryKey().defaultRandom();
const moment = () => timestamp({ withTimezone: true });
const createdAt = () => moment().notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: id(),
    /** As their bank shows it: used to tell money in from money out on slips. */
    name: text().notNull(),
    status: accountStatus().notNull().default("active"),
    createdAt: createdAt(),
  },
  (t) => [
    // Memberships are filtered too, so these are the people of our own business.
    only(
      "users_same_business",
      sql`${isMe(t.id)} or ${t.id} in (select user_id from memberships)`,
      "select",
    ),
    only("users_myself", isMe(t.id), "update"),
  ],
);

/** How a person is known in each chat app. */
export const userIdentities = pgTable(
  "user_identities",
  {
    channel: channel().notNull(),
    externalId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "user_identities_pk", columns: [t.channel, t.externalId] }),
    index("user_identities_user_idx").on(t.userId),
    only("user_identities_my_own", isMe(t.userId)),
    only(
      "user_identities_logging_in",
      sql`${t.channel}::text = current_setting('app.identity_channel', true)
        and ${t.externalId} = current_setting('app.identity_id', true)`,
      "select",
    ),
    check("user_identities_not_web", sql`${t.channel} <> 'web'`),
  ],
);

export const businesses = pgTable(
  "businesses",
  {
    id: id(),
    name: text().notNull(),
    type: text(),
    vatRegistered: boolean().notNull().default(false),
    taxId: text(),
    /** Bills the AI may read per month. Typed entries do not count. */
    monthlyQuota: integer().notNull().default(BILLS_PER_MONTH),
    status: accountStatus().notNull().default("active"),
    /** Its owner has closed the account. After this moment our timer deletes all of it. */
    deleteAfter: moment(),
    /** Whether we may write first: about what has to be paid, and after the end of a month. */
    remindDue: boolean().notNull().default(true),
    monthSummary: boolean().notNull().default(true),
    /** The last month they were told about, "2026-12". */
    summarizedMonth: text(),
    createdAt: createdAt(),
  },
  (t) => [
    check("businesses_summarized_month", sql`${t.summarizedMonth} ~ '^[0-9]{4}-[0-9]{2}$'`),
    check("businesses_tax_id_digits", sql`${t.taxId} ~ '^[0-9]{13}$'`),
    check("businesses_quota_not_negative", sql`${t.monthlyQuota} >= 0`),
    only("businesses_mine", isMine(t.id)),
  ],
);

const businessId = () => uuid().references(() => businesses.id, { onDelete: "cascade" });

export const memberships = pgTable(
  "memberships",
  {
    businessId: businessId().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: role().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "memberships_pk", columns: [t.businessId, t.userId] }),
    // Phase 1 only. Drop this when one person can have several businesses.
    unique("memberships_one_per_user").on(t.userId),
    only("memberships_mine", isMine(t.businessId)),
  ],
);

/**
 * Invite codes and the waiting list. Without a code someone is waiting, with
 * one it is open, and with `usedAt` it is spent, also after the business is gone.
 */
export const invites = pgTable(
  "invites",
  {
    id: id(),
    code: text().unique("invites_code_unique"),
    name: text(),
    contact: text(),
    /** Who is waiting, when they came through a chat app. */
    userId: uuid()
      .unique("invites_user_unique")
      .references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid()
      .unique("invites_business_unique")
      .references(() => businesses.id, { onDelete: "set null" }),
    usedAt: moment(),
    createdAt: createdAt(),
  },
  (t) => [
    check("invites_used_needs_code", sql`${t.usedAt} is null or ${t.code} is not null`),
    check("invites_business_needs_used", sql`${t.businessId} is null or ${t.usedAt} is not null`),
  ],
).enableRLS();

export const categories = pgTable(
  "categories",
  {
    id: id(),
    businessId: businessId().notNull(),
    direction: direction().notNull(),
    name: text().notNull(),
    position: smallint().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("categories_name_unique").on(t.businessId, t.direction, t.name),
    // What transactions refer to.
    unique("categories_reference").on(t.businessId, t.direction, t.id),
    only("categories_mine", isMine(t.businessId)),
  ],
);

export const files = pgTable(
  "files",
  {
    id: id(),
    businessId: businessId().notNull(),
    storagePath: text().notNull().unique("files_storage_path_unique"),
    /** Fingerprint of the content. Finds a bill that was sent before. */
    sha256: text().notNull(),
    mediaType: text().notNull(),
    sizeBytes: integer().notNull(),
    /** Until then somebody is making an entry of it, and nobody else may. */
    claimedUntil: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("files_reference").on(t.businessId, t.id),
    index("files_sha256_idx").on(t.businessId, t.sha256),
    // The storage knows no customers, so the address of a file must tell whose it is.
    check("files_path_of_business", sql`${t.storagePath} like ${t.businessId}::text || '/_%'`),
    only("files_mine", isMine(t.businessId)),
    notSuspended("files_not_suspended", t.businessId),
  ],
);

/** Money in and out. Fields read from a bill have the same names as in CheckedBill. */
export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    businessId: businessId().notNull(),
    status: entryStatus().notNull(),
    direction: direction().notNull(),
    /** Null when the entry was typed instead of read from a document. */
    kind: documentKind(),
    handwritten: boolean().notNull().default(false),
    docDate: date({ mode: "string" }).notNull(),
    vendorName: text(),
    vendorTaxId: text(),
    branch: text(),
    docNumber: text(),
    description: text().notNull(),
    categoryId: uuid().notNull(),
    subtotal: satang(),
    discount: satang(),
    vat: satang(),
    wht: satang(),
    total: satang(),
    currency: text().notNull().default("THB"),
    originalTotalText: text(),
    slipRef: text(),
    hasTaxInvoice: boolean().notNull().default(false),
    paid: boolean().notNull().default(true),
    /** Until when it has to be paid. Stays when it is. */
    dueDate: date({ mode: "string" }),
    /** What they were told about that: 1 before the day, 2 when it was over. */
    reminded: smallint().notNull().default(0),
    doubts: jsonb().$type<Doubt[]>().notNull().default([]),
    fileId: uuid(),
    sourceChannel: channel().notNull(),
    /** The chat message, or the ID a web form was opened with. */
    sourceMessageId: text().notNull(),
    /** One message can hold several entries: "กาแฟ 65 + แท็กซี่ 200". */
    sourceItem: smallint().notNull().default(0),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: createdAt().$onUpdate(() => new Date()),
    deletedAt: moment(),
  },
  (t) => [
    unique("transactions_reference").on(t.businessId, t.id),
    unique("transactions_source_unique").on(
      t.businessId,
      t.sourceChannel,
      t.sourceMessageId,
      t.sourceItem,
    ),
    foreignKey({
      name: "transactions_category_fk",
      columns: [t.businessId, t.direction, t.categoryId],
      foreignColumns: [categories.businessId, categories.direction, categories.id],
    }),
    foreignKey({
      name: "transactions_file_fk",
      columns: [t.businessId, t.fileId],
      foreignColumns: [files.businessId, files.id],
    }),
    // Totals leave out exactly the entries without an amount.
    check(
      "transactions_incomplete_without_total",
      sql`(${t.status} = 'incomplete') = (${t.total} is null)`,
    ),
    index("transactions_doc_date_idx").on(t.businessId, t.docDate),
    index("transactions_slip_ref_idx")
      .on(t.businessId, t.slipRef)
      .where(sql`${t.slipRef} is not null`),
    index("transactions_due_idx")
      .on(t.businessId, t.dueDate)
      .where(sql`not ${t.paid} and ${t.dueDate} is not null and ${t.deletedAt} is null`),
    index("transactions_deleted_at_idx")
      .on(t.deletedAt)
      .where(sql`${t.deletedAt} is not null`),
    only("transactions_mine", isMine(t.businessId)),
    notSuspended("transactions_not_suspended", t.businessId),
    byOneOfUs("transactions_by_one_of_us", t.createdBy, t.businessId),
  ],
);

/** What has to be paid, or comes in, every month. Our timer makes an entry of it a few days before. */
export const monthlyEntries = pgTable(
  "monthly_entries",
  {
    id: id(),
    businessId: businessId().notNull(),
    direction: direction().notNull(),
    description: text().notNull(),
    categoryId: uuid().notNull(),
    total: satang().notNull(),
    /** In a shorter month it is the last day. */
    day: smallint().notNull(),
    /** The next one that is not an entry yet. */
    nextDate: date({ mode: "string" }).notNull(),
    paused: boolean().notNull().default(false),
    /** The chat message, or the ID a web form was opened with. */
    sourceMessageId: text().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("monthly_entries_source_unique").on(t.businessId, t.sourceMessageId),
    foreignKey({
      name: "monthly_entries_category_fk",
      columns: [t.businessId, t.direction, t.categoryId],
      foreignColumns: [categories.businessId, categories.direction, categories.id],
    }),
    check("monthly_entries_total_positive", sql`${t.total} > 0`),
    check("monthly_entries_day_range", sql`${t.day} between 1 and 31`),
    index("monthly_entries_next_idx").on(t.nextDate).where(sql`not ${t.paused}`),
    only("monthly_entries_mine", isMine(t.businessId)),
    notSuspended("monthly_entries_not_suspended", t.businessId),
    byOneOfUs("monthly_entries_by_one_of_us", t.createdBy, t.businessId),
  ],
);

/** Which entry a card we sent is about, so that a reply to it can change the entry. */
export const channelMessages = pgTable(
  "channel_messages",
  {
    channel: channel().notNull(),
    externalId: text().notNull(),
    businessId: businessId().notNull(),
    transactionId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "channel_messages_pk", columns: [t.channel, t.externalId] }),
    foreignKey({
      name: "channel_messages_transaction_fk",
      columns: [t.businessId, t.transactionId],
      foreignColumns: [transactions.businessId, transactions.id],
    }).onDelete("cascade"),
    index("channel_messages_transaction_idx").on(t.businessId, t.transactionId),
    only("channel_messages_mine", isMine(t.businessId)),
  ],
);

/** Work that came in and is not lost when something fails halfway. */
export const inboundEvents = pgTable(
  "inbound_events",
  {
    id: id(),
    channel: channel().notNull(),
    externalId: text().notNull(),
    /** Unknown until we have looked up who sent it. */
    businessId: businessId(),
    /** The person's ID in the chat app. */
    senderId: text(),
    /** Emptied when the work is done, or 30 days after it failed. */
    payload: jsonb().$type<Incoming>(),
    /** Answers we could not send, for the next time this person writes. */
    undelivered: jsonb().$type<Answer[]>(),
    /** What we are sending. Another attempt sends exactly this instead of doing the work again. */
    outbox: jsonb().$type<Answer[]>(),
    status: eventStatus().notNull().default("pending"),
    attempts: smallint().notNull().default(0),
    /** Nobody else may take it until then: someone is working on it, or it has to wait. */
    lockedUntil: moment(),
    /** A code or an error name, never text from a bill. */
    lastError: text(),
    createdAt: createdAt(),
    finishedAt: moment(),
  },
  (t) => [
    unique("inbound_events_external_unique").on(t.channel, t.externalId),
    index("inbound_events_business_idx").on(t.businessId),
    index("inbound_events_pending_idx")
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending'`),
    index("inbound_events_undelivered_idx")
      .on(t.channel, t.senderId)
      .where(sql`${t.undelivered} is not null`),
    only("inbound_events_queue", sql`current_setting('app.queue', true) = 'on'`),
  ],
);

/** What each call to the AI cost. Stays, without a name, when a customer leaves. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    businessId: uuid().references(() => businesses.id, { onDelete: "set null" }),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    /** Fractions of a cent. Not customer money, so a plain number is fine. */
    costUsd: numeric({ precision: 12, scale: 6, mode: "number" }).notNull(),
    ms: integer().notNull(),
    /** "saved", or why the bill was not. */
    outcome: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("ai_usage_business_idx").on(t.businessId, t.createdAt),
    index("ai_usage_created_at_idx").on(t.createdAt),
    only("ai_usage_mine", isMine(t.businessId)),
  ],
);

/** Who changed what. The old values of a bill go when the bill goes. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    businessId: businessId().notNull(),
    /** Null for our own jobs, and after the person has left. */
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Null when the change is to the business itself, such as its quota. */
    transactionId: uuid(),
    action: text().notNull(),
    changes: jsonb().$type<Record<string, { from: unknown; to: unknown }>>().notNull(),
    /** When the person said so. We may have come to it later, and in another order. */
    askedAt: moment(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "audit_log_transaction_fk",
      columns: [t.businessId, t.transactionId],
      foreignColumns: [transactions.businessId, transactions.id],
    }).onDelete("cascade"),
    index("audit_log_transaction_idx").on(t.businessId, t.transactionId),
    only("audit_log_mine", isMine(t.businessId)),
    byOneOfUs("audit_log_by_one_of_us", t.userId, t.businessId),
  ],
);

export const consents = pgTable(
  "consents",
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    document: policyDocument().notNull(),
    version: text().notNull(),
    acceptedAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "consents_pk", columns: [t.userId, t.document, t.version] }),
    only("consents_my_own", isMe(t.userId)),
  ],
);

// The service itself. The app reaches these only through functions of the
// database, which ask for themselves who wants to know.

/** Who may open the owner's page, by the login of their chat app. `npm run owner` writes it. */
export const serviceOwners = pgTable(
  "service_owners",
  { channel: channel().notNull(), externalId: text().notNull(), createdAt: createdAt() },
  (t) => [primaryKey({ name: "service_owners_pk", columns: [t.channel, t.externalId] })],
).enableRLS();

/** One row. */
export const serviceSettings = pgTable(
  "service_settings",
  {
    id: boolean().primaryKey().default(true),
    /** What the AI may cost in a day, for all customers together. */
    aiBudgetUsd: numeric({ precision: 8, scale: 2, mode: "number" }).notNull().default(1),
    /** When everything was last copied to the other storage. Written by scripts/backup. */
    backedUpAt: moment(),
    /** Files that could not be copied then. */
    backupProblems: integer().notNull().default(0),
  },
  (t) => [
    check("service_settings_one_row", sql`${t.id}`),
    check("service_settings_budget_range", sql`${t.aiBudgetUsd} between 0 and 1000`),
  ],
).enableRLS();

/** What the owner has been told about the budget of a day. */
export const serviceAlerts = pgTable(
  "service_alerts",
  {
    day: date({ mode: "string" }).notNull(),
    /** Per cent. */
    level: smallint().notNull(),
    aiBudgetUsd: numeric({ precision: 8, scale: 2, mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ name: "service_alerts_pk", columns: [t.day, t.level, t.aiBudgetUsd] })],
).enableRLS();
