import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { argon2id, argon2Verify } from "./generated/hash-wasm.mjs";
import { pbkdf2Sync, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { accountLocks, ApiError, body, name, type Account, type App, type Ctx, type DB } from "./common";
import { access } from "./permissions";
import { emailReady, sendActivation } from "./email";
import { passwordCompute } from "./compute";

const auth = new Hono<App>();
export default auth;
const SESSION = "school_admin_session";
const ACTIVATION = "school_admin_activation";
const SESSION_SECONDS = 30 * 86400;
const ACTIVATION_SECONDS = 600;
const encoder = new TextEncoder();
const licenseAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const licenseKey = z.string().trim().toUpperCase().transform(value => value.replaceAll("-", ""))
  .pipe(z.string().regex(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{16}$/, "صيغة مفتاح التفعيل غير صحيحة"));
export const username = (min: number) => z.string().min(min).max(80)
  .refine(value => !/[\s\p{Cc}]/u.test(value), "اسم المستخدم لا يقبل أي مسافات أو فراغات")
  .transform(value => value.toLowerCase());
export const email = z.email().max(320).transform(value => value.toLowerCase());
const password = z.string().min(10).max(256)
  .refine(value => /\p{L}/u.test(value) && /\p{N}/u.test(value), "كلمة المرور يجب أن تحتوي على حرف ورقم على الأقل");
const registration = z.object({
  school_name: name(160).or(z.literal("")).default(""), username: username(3), email, password,
  confirm_password: z.string().max(256),
});
const login = z.object({ username: username(1), password: z.string().min(1).max(256) });

type Purpose = "session" | "staff" | "activation";
type Identity = { purpose: Purpose; username: string; version: number };
type AccountRow = {
  id: number; school_id: number; username: string; email: string; session_version: number;
  password_hash: string; password_salt?: string; teacher_id: number | null; role: string;
  active: boolean; custom_name: string | null; custom_permissions: string[] | null;
};

function secret(c: Ctx) {
  const value = c.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new ApiError(503, "إعداد جلسات الدخول غير مكتمل");
  return value;
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
function equalHex(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(encoder.encode(a), encoder.encode(b));
}
async function digest(key: string, value: string) {
  const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(value))));
}
function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export function newInvite() {
  return base64url(crypto.getRandomValues(new Uint8Array(40)));
}
export const inviteDigest = (c: Ctx, token: string) => digest(secret(c), token);
const licenseDigest = (c: Ctx, value: string) => digest(c.env.LICENSE_HASH_SECRET || secret(c), value);
function newLicense() {
  let raw = "";
  while (raw.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
      if (byte >= 256 - 256 % licenseAlphabet.length) continue;
      raw += licenseAlphabet[byte % licenseAlphabet.length];
      if (raw.length === 16) break;
    }
  }
  return raw.match(/.{4}/g)!.join("-");
}
function cookie(c: Ctx, key: string, value: string, maxAge: number) {
  setCookie(c, key, value, {
    maxAge, path: "/", sameSite: "Lax", httpOnly: true, secure: new URL(c.req.url).protocol === "https:",
  });
}
async function setIdentity(c: Ctx, purpose: Purpose, user: string, version: number) {
  const activation = purpose === "activation";
  const maxAge = activation ? ACTIVATION_SECONDS : SESSION_SECONDS;
  const encoded = base64url(encoder.encode([purpose, user, Math.floor(Date.now() / 1000) + maxAge, version].join("\n")));
  cookie(c, activation ? ACTIVATION : SESSION, `${encoded}.${await digest(secret(c), encoded)}`, maxAge);
  cookie(c, activation ? SESSION : ACTIVATION, "", 0);
}
async function identity(c: Ctx, key: string): Promise<Identity | null> {
  const token = getCookie(c, key);
  if (!token || !/^[\w-]{1,512}\.[a-f0-9]{64}$/.test(token)) return null;
  const [encoded, signature] = token.split(".");
  if (!equalHex(await digest(secret(c), encoded), signature)) return null;
  try {
    const bytes = Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), ch => ch.charCodeAt(0));
    const fields = new TextDecoder().decode(bytes).split("\n");
    const [purpose, username, expires, version] = fields.length === 2
      ? ["session", ...fields, "0"] : [...fields, ...(fields.length === 3 ? ["0"] : [])];
    if (!["session", "staff", "activation"].includes(purpose) || !username ||
        !/^\d+$/.test(expires) || !/^\d+$/.test(version) || Number(expires) <= Date.now() / 1000) return null;
    return { purpose: purpose as Purpose, username, version: Number(version) };
  } catch {
    return null;
  }
}
async function passwordHash(c: Ctx, value: string) {
  const computed = await passwordCompute<{ hash: string }>(c, "hash", { password: value });
  if (computed) return computed.hash;
  return argon2id({
    password: encoder.encode(value), salt: crypto.getRandomValues(new Uint8Array(16)),
    parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: "encoded",
  });
}
async function verifyPassword(c: Ctx, row: AccountRow, value: string) {
  const computed = await passwordCompute<{ valid: boolean }>(c, "verify", {
    password: value, hash: row.password_hash, salt: row.password_salt ?? "",
  });
  if (computed) return computed.valid;
  if (row.password_hash.startsWith("$argon2")) {
    try { return await argon2Verify({ password: encoder.encode(value), hash: row.password_hash }); }
    catch { return false; }
  }
  const salt = row.password_salt;
  if (!salt || !/^(?:[a-f0-9]{2})+$/i.test(salt)) return false;
  const bytes = Uint8Array.from(salt.match(/../g)!, pair => parseInt(pair, 16));
  return equalHex(row.password_hash, pbkdf2Sync(value, bytes, 420_000, 32, "sha256").toString("hex"));
}
async function admin(db: DB, user: string) {
  const [row] = await db<AccountRow[]>`
    select a.*, null::int teacher_id, 'MANAGER' role, null::text custom_name, null::json custom_permissions,
      exists (select 1 from license_keys l where l.assigned_user_id=a.id and l.status='ACTIVATED') active
    from admin_accounts a where lower(a.username)=${user} limit 1`;
  return row;
}
async function staff(db: DB, user: string) {
  const [row] = await db<AccountRow[]>`
    select a.*, (a.is_active and t.is_active) active, r.name custom_name, r.permissions custom_permissions
    from staff_accounts a join teachers t on t.id=a.teacher_id and t.school_id=a.school_id
    left join school_roles r on r.id=a.custom_role_id and r.school_id=a.school_id
    where lower(a.username)=${user} limit 1`;
  return row;
}
function profile(row: AccountRow): Account {
  const { id, school_id, username, email, teacher_id, session_version } = row;
  return { id, school_id, username, email, teacher_id, session_version,
    ...access(row.role, row.custom_name, row.custom_permissions ?? []) };
}
export async function authenticated(c: Ctx) {
  const token = await identity(c, SESSION);
  if (!token || token.purpose === "activation") return null;
  const db = c.get("db");
  const row = token.purpose === "session" ? await admin(db, token.username.toLowerCase()) : await staff(db, token.username.toLowerCase());
  return row?.active && row.session_version === token.version ? profile(row) : null;
}
async function pending(c: Ctx) {
  const token = await identity(c, ACTIVATION);
  if (token?.purpose !== "activation") return null;
  const row = await admin(c.get("db"), token.username.toLowerCase());
  return row?.session_version === token.version ? row : null;
}
export async function uniqueAccount(db: DB, user: string, mail: string) {
  await accountLocks(db, user, mail);
  const rows = await db<{ username: string; email: string }[]>`
    select lower(username) username, lower(email) email from admin_accounts
    where lower(username)=${user} or lower(email)=${mail}
    union all select lower(username), lower(email) from staff_accounts
    where lower(username)=${user} or lower(email)=${mail}`;
  if (rows.some(row => row.username === user)) throw new ApiError(409, "اسم المستخدم مستخدم مسبقًا");
  if (rows.length) throw new ApiError(409, "البريد الإلكتروني مستخدم مسبقًا");
}
async function rateLimit(c: Ctx, action: string, limit: number, seconds: number) {
  const ip = c.req.header("cf-connecting-ip") || "local";
  const key = await digest(secret(c), `rate:${action}:${ip}`);
  const [row] = await c.get("db")<{ attempts: number }[]>`
    insert into pages_auth_limits (key, attempts, expires_at) values (${key}, 1, now() + ${seconds} * interval '1 second')
    on conflict (key) do update set
      attempts=case when pages_auth_limits.expires_at<=now() then 1 else least(pages_auth_limits.attempts+1, 1000) end,
      expires_at=case when pages_auth_limits.expires_at<=now() then excluded.expires_at else pages_auth_limits.expires_at end
    returning attempts`;
  if (crypto.getRandomValues(new Uint8Array(1))[0] === 0) {
    await c.get("db")`delete from pages_auth_limits where key in
      (select key from pages_auth_limits where expires_at <= now() limit 1000)`;
  }
  if (row.attempts > limit) throw new ApiError(429, "محاولات كثيرة؛ انتظر قليلًا ثم حاول مرة أخرى");
}
async function notifyDiscord(c: Ctx, message: string) {
  if (!c.env.DISCORD_WEBHOOK_URL) return;
  const url = new URL(c.env.DISCORD_WEBHOOK_URL);
  if (url.protocol !== "https:" || url.hostname !== "discord.com" || !url.pathname.startsWith("/api/webhooks/")) return;
  await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
  });
}
const registrationOpen = (c: Ctx) => c.env.REGISTRATION_ENABLED === undefined
  || c.env.REGISTRATION_ENABLED.trim().toLowerCase() === "true";

auth.get("/status", async c => {
  const account = await authenticated(c);
  const activation = account ? null : await pending(c);
  const [row] = await c.get("db")`select not exists(select 1 from admin_accounts) setup_required`;
  return c.json({ setup_required: row.setup_required, registration_available: registrationOpen(c),
    registration_email_ready: emailReady(c.env),
    authenticated: Boolean(account), activation_required: Boolean(activation && !activation.active),
    username: account?.username ?? activation?.username ?? null, role: account?.role ?? null });
});

async function register(c: Ctx) {
  if (!registrationOpen(c)) throw new ApiError(403, "التسجيل مغلق حاليًا");
  if (!emailReady(c.env)) throw new ApiError(503, "خدمة بريد التفعيل غير مهيأة؛ تواصل مع إدارة النظام");
  await rateLimit(c, "register", 5, 3600);
  const value = await body(c, registration);
  if (value.password !== value.confirm_password) throw new ApiError(400, "كلمتا المرور غير متطابقتين");
  const schoolName = value.school_name || `مدرسة ${value.username}`;
  const code = newLicense();
  const codeHash = await licenseDigest(c, code.replaceAll("-", ""));
  const hash = await passwordHash(c, value.password);
  await c.get("db").begin(async db => {
    await uniqueAccount(db, value.username, value.email);
    const [school] = await db`insert into schools (name) values (${schoolName}) returning id`;
    const [account] = await db`insert into admin_accounts (school_id, username, email, password_hash, password_salt, session_version)
      values (${school.id}, ${value.username}, ${value.email}, ${hash}, '', 0) returning id`;
    await db`insert into school_settings (school_id, school_name) values (${school.id}, ${schoolName})`;
    await db`insert into license_keys (assigned_user_id, key_hash, status) values (${account.id}, ${codeHash}, 'UNUSED')`;
    await sendActivation(c.env, value.email, code);
  });
  await notifyDiscord(c, "تم إنشاء حساب مدرسة جديد في بديل.").catch(() => {});
  return c.json({ registered: true, activation_required: true, email: value.email }, 201);
}
auth.post("/register", register);
auth.post("/setup", register);
auth.post("/login", async c => {
  await rateLimit(c, "login", 10, 300);
  const value = await body(c, login);
  const db = c.get("db");
  const row = await admin(db, value.username) ?? await staff(db, value.username);
  if (!row || !await verifyPassword(c, row, value.password)) throw new ApiError(401, "اسم المستخدم أو كلمة المرور غير صحيحة");
  if (row.role !== "MANAGER" && !row.active) throw new ApiError(403, "الحساب غير نشط؛ راجع مدير المدرسة");
  if (row.role === "MANAGER" && row.password_salt && !row.password_hash.startsWith("$argon2")) {
    const hash = await passwordHash(c, value.password);
    await db`update admin_accounts set password_hash=${hash}, password_salt='' where id=${row.id} and password_hash=${row.password_hash}`;
  }
  const purpose = row.role !== "MANAGER" ? "staff" : row.active ? "session" : "activation";
  await setIdentity(c, purpose, row.username, row.session_version);
  return c.json({ authenticated: row.active, activation_required: !row.active, username: row.username, role: row.active ? row.role : null });
});
auth.post("/accept-staff-invite", async c => {
  await rateLimit(c, "invite", 10, 600);
  const value = await body(c, z.object({
    token: z.string().regex(/^[\w-]{32,128}$/), password, confirm_password: z.string().max(256),
  }));
  if (value.password !== value.confirm_password) throw new ApiError(400, "كلمتا المرور غير متطابقتين");
  const db = c.get("db");
  const token = await inviteDigest(c, value.token);
  const eligible = db`a.invite_token_hash=${token} and a.invite_expires_at>now() and not a.is_active
    and exists (select 1 from teachers t where t.id=a.teacher_id and t.school_id=a.school_id and t.is_active)`;
  const [pending] = await db`select id from staff_accounts a where ${eligible}`;
  if (!pending) throw new ApiError(400, "رابط الدعوة غير صالح أو انتهت صلاحيته");
  const hash = await passwordHash(c, value.password);
  const [row] = await db`update staff_accounts a set password_hash=${hash}, is_active=true, invite_token_hash=null, invite_expires_at=null
    where id=${pending.id} and ${eligible} returning username, role, session_version`;
  if (!row) throw new ApiError(400, "رابط الدعوة غير صالح أو انتهت صلاحيته");
  await setIdentity(c, "staff", row.username, row.session_version);
  return c.json({ authenticated: true, username: row.username, role: row.role });
});
auth.post("/activate-license", async c => {
  await rateLimit(c, "activation", 10, 600);
  const row = await pending(c);
  if (!row) throw new ApiError(401, "انتهت جلسة التفعيل؛ سجل الدخول مرة أخرى");
  const value = await body(c, z.object({ license_key: licenseKey }));
  const hash = await licenseDigest(c, value.license_key);
  if (!row.active) {
    const [activated] = await c.get("db")`update license_keys set assigned_user_id=${row.id}, status='ACTIVATED', activated_at=now()
      where key_hash=${hash} and status='UNUSED' and (assigned_user_id is null or assigned_user_id=${row.id}) returning id`;
    if (!activated) throw new ApiError(400, "مفتاح التفعيل غير صحيح أو مستخدم مسبقًا");
    await notifyDiscord(c, "تم تفعيل حساب مدرسة في بديل.").catch(() => {});
  }
  await setIdentity(c, "session", row.username, row.session_version);
  return c.json({ authenticated: true, activated: true });
});
auth.post("/logout", async c => {
  const token = await identity(c, SESSION);
  if (token?.purpose === "session" || token?.purpose === "staff") {
    const db = c.get("db");
    const table = token.purpose === "session" ? "admin_accounts" : "staff_accounts";
    await db`update ${db(table)} set session_version=session_version+1
      where username=${token.username} and session_version=${token.version}`;
  }
  cookie(c, SESSION, "", 0);
  cookie(c, ACTIVATION, "", 0);
  return c.json({ authenticated: false });
});
