import { pbkdf2Sync, timingSafeEqual } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
import { parseTimetable, TimetableError } from "../_shared/timetable-file.ts";

const encoder = new TextEncoder();
const maxFile = 10 * 1024 * 1024;
function reply(payload: unknown, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}
function equal(a: string, b: string) {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  return left.byteLength === right.byteLength && timingSafeEqual(left, right);
}
async function verify(password: string, hash: string, salt: string) {
  if (/^\$argon2(?:id|i|d)\$/.test(hash)) {
    const parameters = /\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash);
    if (!parameters || Number(parameters[1]) > 98304 || Number(parameters[2]) > 8 || Number(parameters[3]) > 8) return false;
    try { return await argon2Verify({ password: encoder.encode(password), hash }); }
    catch { return false; }
  }
  if (!/^(?:[a-f0-9]{2})+$/i.test(salt) || salt.length > 64 || !/^[a-f0-9]{64}$/.test(hash)) return false;
  const bytes = Uint8Array.from(salt.match(/../g)!, pair => parseInt(pair, 16));
  return equal(pbkdf2Sync(password, bytes, 420_000, 32, "sha256").toString("hex"), hash);
}
Deno.serve(async request => {
  const secret = Deno.env.get("BADIL_COMPUTE_SECRET") ?? "";
  const auth = request.headers.get("Authorization") ?? "";
  if (request.method !== "POST" || secret.length < 32 || !equal(auth, `Bearer ${secret}`)) {
    return reply({ detail: "غير مصرح" }, 403);
  }
  const action = new URL(request.url).searchParams.get("action");
  try {
    if (action === "timetable") {
      if (Number(request.headers.get("content-length")) > maxFile + 1048576) return reply({ detail: "الملف أكبر من الحد المسموح" }, 413);
      const file = (await request.formData()).get("file");
      if (!(file instanceof File)) return reply({ detail: "اختر ملف الجدول أولًا" }, 400);
      if (file.size > maxFile) return reply({ detail: "حجم ملف الجدول يجب ألا يتجاوز 10 ميغابايت" }, 413);
      return reply(parseTimetable(file.name, new Uint8Array(await file.arrayBuffer())));
    }
    if (action !== "hash" && action !== "verify") return reply({ detail: "الإجراء غير موجود" }, 404);
    const { password, hash, salt = "" } = await request.json();
    if (typeof password !== "string" || password.length === 0 || password.length > 256) {
      return reply({ detail: "كلمة المرور غير صالحة" }, 400);
    }
    if (action === "verify") {
      return reply({ valid: typeof hash === "string" && hash.length <= 128 &&
        typeof salt === "string" && await verify(password, hash, salt) });
    }
    return reply({ hash: await argon2id({
      password: encoder.encode(password), salt: crypto.getRandomValues(new Uint8Array(16)),
      parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: "encoded",
    }) });
  } catch (error) {
    if (error instanceof TimetableError) return reply({ detail: error.detail }, error.status);
    if (action === "timetable") return reply({ detail: "تعذر قراءة ملف الجدول المرفوع" }, 400);
    return reply({ detail: "تعذر معالجة الطلب" }, 503);
  }
});
