import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import postgres from "postgres";
import auth, { authenticated } from "./auth";
import { ApiError, type App, type Env } from "./common";
import school from "./school";
import people from "./people";
import coverage from "./coverage";
import scheduleImport from "./schedule-import";

export type { Env };
export const app = new Hono<App>({ strict: false });
const writeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

app.onError((error, c) => {
  if (error instanceof ApiError) return c.json({ detail: error.detail }, error.status);
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  if (["23503", "23505", "23514"].includes(code)) {
    return c.json({ detail: "البيانات متعارضة أو مكررة؛ لم تُحفظ التغييرات" }, 409);
  }
  console.error("Pages API error", error.name, code);
  return c.json({ detail: "تعذر تنفيذ الطلب حاليًا" }, 503);
});
app.notFound(c => c.json({ detail: "المسار غير موجود" }, 404));
app.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store, max-age=0");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (writeMethods.has(c.req.method) && c.req.header("origin") !== new URL(c.req.url).origin) {
    throw new ApiError(403, "تعذر التحقق من مصدر الطلب؛ أعد تحميل الصفحة وحاول مجددًا");
  }
  await next();
});
app.use("/api/*", bodyLimit({
  maxSize: 11 * 1024 * 1024,
  onError: () => { throw new ApiError(413, "حجم الطلب أكبر من الحد المسموح"); },
}));
app.post("/api/assistant/chat", () => {
  throw new ApiError(503, "مساعد بديل قيد التطوير حاليًا");
});
app.use("*", async (c, next) => {
  const connection = c.env.HYPERDRIVE?.connectionString || c.env.DATABASE_URL;
  if (!connection) throw new ApiError(503, "ربط قاعدة البيانات غير مكتمل");
  const db = postgres(connection, { max: 1, prepare: false, fetch_types: false, connect_timeout: 10 });
  c.set("db", db);
  try {
    await next();
  } finally {
    await db.end({ timeout: 1 }).catch(() => {});
  }
});
app.get("/healthz", async c => {
  const [schema] = await c.get("db")`select to_regclass('public.admin_accounts') is not null
    and to_regclass('public.pages_auth_limits') is not null as ready`;
  if (!schema.ready) throw new ApiError(503, "اتصال قاعدة البيانات قائم؛ طبّق ترحيل Pages أولًا");
  return c.json({ status: "ok", database: "connected" });
});
app.route("/api/auth", auth);
app.use("/api/*", async (c, next) => {
  const account = await authenticated(c);
  if (!account) throw new ApiError(401, "يلزم تسجيل الدخول للمتابعة");
  c.set("account", account);
  await next();
});
app.get("/api/health", async c => {
  if (c.get("account").role !== "MANAGER") throw new ApiError(403, "ليس لديك صلاحية لتنفيذ هذا الإجراء");
  await c.get("db")`select 1`;
  return c.json({ status: "ok", database: "connected" });
});
app.route("/api", school);
app.route("/api", people);
app.route("/api", coverage);
app.route("/api", scheduleImport);
