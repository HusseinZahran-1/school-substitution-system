import type { Context } from "hono";
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";

export interface Env {
  HYPERDRIVE?: Hyperdrive;
  DATABASE_URL?: string;
  SESSION_SECRET?: string;
  LICENSE_HASH_SECRET?: string;
  REGISTRATION_ENABLED?: string;
  SCHOOL_TIMEZONE?: string;
  PUBLIC_APP_URL?: string;
  EMAIL_FROM?: string;
  EMAIL_PROVIDER?: string;
  GMAIL_APP_PASSWORD?: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  DISCORD_WEBHOOK_URL?: string;
  SUPABASE_PROJECT_URL?: string;
  BADIL_COMPUTE_SECRET?: string;
}
export type DB = Sql | TransactionSql;
export type Account = {
  id: number; school_id: number; username: string; email: string;
  teacher_id: number | null; session_version: number; role: string;
  role_name: string; permissions: string[];
};
export type App = { Bindings: Env; Variables: { db: Sql; account: Account } };
export type Ctx = Context<App>;
export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 503, public detail: string | object) {
    super(typeof detail === "string" ? detail : "Invalid request");
  }
}
export const id = z.number().int().positive().max(2147483647);
export const optId = id.nullish().transform(value => value ?? null);
export const day = z.enum(["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY"]);
export const period = z.number().int().min(1).max(7);
export const date = z.iso.date();
export const notes = z.string().max(8000).nullish().transform(value => value ?? null);
export const name = (max: number) => z.string().trim().min(1).max(max).refine(value => !value.includes("\0"));
export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(422, parsed.error.issues[0]?.message ?? "البيانات غير صالحة");
  return parsed.data;
}
export async function body<T>(c: Ctx, schema: z.ZodType<T>): Promise<T> {
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(422, "نوع الطلب غير صالح");
  }
  if (Number(c.req.header("content-length")) > 3_000_000) throw new ApiError(413, "الطلب أكبر من الحد المسموح");
  return validate(schema, await c.req.json().catch(() => null));
}
export function paramId(c: Ctx) {
  return validate(id, Number(c.req.param("id")));
}
export function schoolDay(value: string, schoolOnly = true) {
  const weekday = new Date(value + "T00:00:00Z").getUTCDay();
  if (schoolOnly && weekday > 4) throw new ApiError(400, "لا توجد حصص مجدولة يوم الجمعة أو السبت");
  return ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"][weekday];
}
export function today(env: Env) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: env.SCHOOL_TIMEZONE || "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}
export async function audit(db: DB, account: Account, entity: string, entityId: number, action: string, detail: string | null = null) {
  await db`insert into audit_logs (school_id, entity_type, entity_id, action, actor, detail)
    values (${account.school_id}, ${entity}, ${entityId}, ${action}, ${account.username}, ${detail})`;
}
export async function schoolLock(db: DB, school: number) {
  await db`select pg_advisory_xact_lock(82411, ${school})`;
}
export async function accountLocks(db: DB, username: string, email: string) {
  for (const key of [`email:${email}`, `username:${username}`].sort()) {
    await db`select pg_advisory_xact_lock(82412, hashtext(${key}))`;
  }
}
