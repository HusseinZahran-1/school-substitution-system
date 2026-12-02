import { ApiError, type Ctx } from "./common";
import { parseTimetable, TimetableError } from "../supabase/functions/_shared/timetable-file";

function endpoint(c: Ctx, action: string) {
  if (!c.env.SUPABASE_PROJECT_URL && ["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname)) return null;
  let url: URL;
  try { url = new URL(c.env.SUPABASE_PROJECT_URL ?? ""); }
  catch { throw new ApiError(503, "ربط خدمة المعالجة في Supabase غير مكتمل"); }
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) &&
    ["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname);
  if ((!local && (url.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname))) ||
      url.username || url.password || !c.env.BADIL_COMPUTE_SECRET || c.env.BADIL_COMPUTE_SECRET.length < 32) {
    throw new ApiError(503, "ربط خدمة المعالجة في Supabase غير مكتمل");
  }
  return new URL(`/functions/v1/badil-compute?action=${action}`, url);
}
async function request<T>(c: Ctx, url: URL, body: BodyInit, contentType: string): Promise<T> {
  let result: Response;
  try {
    result = await fetch(url, { method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${c.env.BADIL_COMPUTE_SECRET}`, "Content-Type": contentType },
    });
  } catch (error) {
    console.warn("Compute transport failed", error instanceof Error ? error.name : "UnknownError");
    throw new ApiError(503, "تعذر الاتصال بخدمة المعالجة");
  }
  if (!result.ok) {
    if (result.status === 400 || result.status === 413) {
      const { detail } = await result.json<{ detail?: string }>().catch(() => ({ detail: undefined }));
      if (typeof detail === "string") throw new ApiError(result.status, detail);
    }
    throw new ApiError(503, "تعذر تشغيل خدمة المعالجة؛ تحقق من إعدادات Supabase");
  }
  return result.json<T>();
}
export async function passwordCompute<T>(c: Ctx, action: "hash" | "verify", input: Record<string, string>) {
  const url = endpoint(c, action);
  if (!url) return null;
  return request<T>(c, url, JSON.stringify(input), "application/json");
}
export async function readTimetable(c: Ctx) {
  const url = endpoint(c, "timetable");
  const contentType = c.req.header("content-type");
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;")) throw new ApiError(422, "اختر ملف الجدول أولًا");
  if (url) return request<ReturnType<typeof parseTimetable>>(c, url, c.req.raw.body!, contentType);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new ApiError(422, "اختر ملف الجدول أولًا");
  if (file.size > 10 * 1024 * 1024) throw new ApiError(413, "حجم ملف الجدول يجب ألا يتجاوز 10 ميغابايت");
  try { return parseTimetable(file.name, new Uint8Array(await file.arrayBuffer())); }
  catch (error) {
    if (error instanceof TimetableError) throw new ApiError(error.status, error.detail);
    throw error;
  }
}
