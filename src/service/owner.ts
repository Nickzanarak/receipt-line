import { type SQL, sql } from "drizzle-orm";
import { newCode, normalizeCode } from "@/accounts/invites";
import { rowsOf, type Tx } from "@/db/scope";
import { type IsoDate, startOfDay, todayInBangkok } from "@/lib/thai-date";

// What the owner of the service sees and changes. The functions of the database
// check who is asking: for everybody else the lists are empty, and a change is
// refused. Nothing here comes out of a bill or a message.

const rows = async <T>(tx: Tx, statement: SQL) => rowsOf<T>(await tx.execute(statement));
/** The two drivers we use give a moment as a text or as a Date. */
const moment = (value: string | Date) => new Date(value);
const startOfMonth = () => startOfDay(`${todayInBangkok().slice(0, 7)}-01`).toISOString();

export async function isServiceOwner(tx: Tx): Promise<boolean> {
  const [{ yes }] = await rows<{ yes: boolean }>(tx, sql`select private.is_service_owner() as yes`);
  return yes;
}

export interface Customer {
  id: string;
  name: string;
  status: "active" | "suspended";
  /** The day on which it will be deleted, when its owner has closed it. */
  closesOn: IsoDate | null;
  /** Bills per month, and read this month. */
  quota: number;
  used: number;
  createdAt: Date;
  lastEntryAt: Date | null;
}

/** The newest first. */
export async function customersOf(tx: Tx): Promise<Customer[]> {
  type Row = Pick<Customer, "id" | "name" | "status" | "quota" | "used"> &
    Record<"created_at", string> & Record<"delete_after" | "last_entry_at", string | null>;
  const found = await rows<Row>(tx, sql`select * from private.service_customers(${startOfMonth()}::timestamptz)`);
  return found.map(({ created_at, delete_after, last_entry_at, ...rest }) => ({
    ...rest,
    closesOn: delete_after && todayInBangkok(moment(delete_after)),
    createdAt: moment(created_at),
    lastEntryAt: last_entry_at ? moment(last_entry_at) : null,
  }));
}

export interface AiCost {
  day: IsoDate;
  model: string;
  outcome: string;
  calls: number;
  costUsd: number;
}

/** What the AI has cost this month. */
export async function aiCosts(tx: Tx): Promise<AiCost[]> {
  const found = await rows<Omit<AiCost, "costUsd"> & { cost_usd: number }>(
    tx,
    sql`select day::text, model, outcome, calls, cost_usd from private.service_ai_costs(${startOfMonth()}::timestamptz)`,
  );
  return found.map(({ cost_usd: costUsd, ...rest }) => ({ ...rest, costUsd }));
}

/** What the AI has cost today and may cost in a day, in US dollars. */
export async function budgetOf(tx: Tx): Promise<{ spent: number; budget: number } | null> {
  const [found] = await rows<{ spent: number; budget: number }>(tx, sql`select * from private.service_budget()`);
  return found ?? null;
}

export interface StuckWork {
  id: string;
  /** Null for somebody who has not signed up. */
  businessName: string | null;
  /** What kind of message, see Incoming. Null when we have forgotten it. */
  kind: string | null;
  /** Given up. Otherwise it still waits, for longer than it should. */
  failed: boolean;
  /** A code or the name of an error. */
  error: string | null;
  attempts: number;
  createdAt: Date;
}

/** The database names no more than this. */
export const MOST_STUCK = 50;

export async function stuckWork(tx: Tx): Promise<StuckWork[]> {
  type Row = Pick<StuckWork, "id" | "kind" | "failed" | "error" | "attempts"> & {
    business_name: string | null;
    created_at: string;
  };
  const found = await rows<Row>(tx, sql`select * from private.service_stuck_work()`);
  return found.map(({ business_name: businessName, created_at, ...rest }) => ({
    ...rest,
    businessName,
    createdAt: moment(created_at),
  }));
}

export interface OpenInvite {
  id: string;
  /** Null for somebody who waits for one. */
  code: string | null;
  /** Made for a person on the waiting list. */
  isWaiting: boolean;
  name: string | null;
  contact: string | null;
  createdAt: Date;
}

/** Codes that nobody has used yet, and who waits for one. The oldest first. */
export async function openInvites(tx: Tx): Promise<OpenInvite[]> {
  type Row = Pick<OpenInvite, "id" | "code" | "name" | "contact"> & { waiting: boolean; created_at: string };
  const found = await rows<Row>(tx, sql`select * from private.service_open_invites()`);
  return found.map(({ waiting: isWaiting, created_at, code, ...rest }) => ({
    ...rest,
    code: code && `${code.slice(0, 5)}-${code.slice(5)}`,
    isWaiting,
    createdAt: moment(created_at),
  }));
}

/** False when there is no such customer. */
export async function changeCustomer(
  tx: Tx,
  id: string,
  { quota = null, status = null }: { quota?: number | null; status?: Customer["status"] | null },
): Promise<boolean> {
  const [{ done }] = await rows<{ done: boolean }>(
    tx,
    sql`select private.service_change_customer(${id}::uuid, ${quota}::int, ${status}::text) as done`,
  );
  return done;
}

/** A new code, for this person on the waiting list or for anybody. Null when that person has one or waits no longer. */
export async function giveInvite(tx: Tx, waitingId: string | null = null): Promise<string | null> {
  const code = newCode();
  const [{ done }] = await rows<{ done: boolean }>(
    tx,
    sql`select private.service_give_invite(${normalizeCode(code)}::text, ${waitingId}::uuid) as done`,
  );
  return done ? code : null;
}

/** False when somebody has used it. */
export async function takeBackInvite(tx: Tx, id: string): Promise<boolean> {
  const [{ done }] = await rows<{ done: boolean }>(
    tx,
    sql`select private.service_take_back_invite(${id}::uuid) as done`,
  );
  return done;
}

/** Forgets somebody on the waiting list. False when they have signed up or are not there. */
export async function forgetWaiting(tx: Tx, id: string): Promise<boolean> {
  const [{ done }] = await rows<{ done: boolean }>(
    tx,
    sql`select private.service_forget_waiting(${id}::uuid) as done`,
  );
  return done;
}

export interface Backup {
  /** Null before the first one. */
  at: Date | null;
  /** Files that could not be copied. */
  problems: number;
}

/** Null for everybody but the owner. */
export async function lastBackup(tx: Tx): Promise<Backup | null> {
  const [found] = await rows<{ at: string | null; problems: number }>(tx, sql`select * from private.service_last_backup()`);
  return found ? { at: found.at ? moment(found.at) : null, problems: found.problems } : null;
}

const LATE_AFTER_MS = 2 * 24 * 60 * 60 * 1000;
/** One missed night can happen. */
export const isLate = ({ at }: Backup, now = new Date()) => !at || now.getTime() - at.getTime() > LATE_AFTER_MS;

export async function setBudget(tx: Tx, usd: number): Promise<void> {
  await tx.execute(sql`select private.service_set_budget(${usd}::float8)`);
}
