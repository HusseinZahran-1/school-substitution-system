import { ApiError, type Env } from "./common";

function base64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64Url(text: string) {
  return base64(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function escape(text: string) {
  return text.replace(/[&<>"']/g, value => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[value] ?? value
  ));
}
export function emailReady(env: Env) {
  return Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN &&
    env.EMAIL_FROM && /^[^\s<>@]+@[^\s<>@]+$/.test(env.EMAIL_FROM));
}
async function send(env: Env, to: string, subject: string, arabic: string, english: string, action: string) {
  if (!emailReady(env) || /[\r\n]/.test(to)) throw new ApiError(503, "خدمة البريد غير مهيأة");
  const heading = `<h1 style="font-size:22px;color:#173d3a">${escape(subject)}</h1>`;
  const html = `<div style="max-width:580px;margin:auto;padding:24px;background:#f4faf7;font-family:Arial"><div dir="rtl">${heading}<p>${escape(arabic)}</p></div>${action}<p dir="ltr">${escape(english)}</p></div>`;
  const mime = [
    `From: ${env.EMAIL_FROM}`, `To: ${to}`, `Subject: =?UTF-8?B?${base64(subject)}?=`,
    "MIME-Version: 1.0", "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    base64(html).match(/.{1,76}/g)?.join("\r\n"),
  ].join("\r\n");
  try {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID!, client_secret: env.GMAIL_CLIENT_SECRET!,
        refresh_token: env.GMAIL_REFRESH_TOKEN!, grant_type: "refresh_token",
      }),
    });
    if (!token.ok) throw new Error("OAuth request failed");
    const { access_token } = await token.json<{ access_token?: string }>();
    if (!access_token) throw new Error("OAuth token missing");
    const result = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: base64Url(mime) }),
    });
    if (!result.ok) throw new Error("Gmail delivery failed");
  } catch {
    throw new ApiError(503, "تعذر إرسال البريد؛ تحقق من إعدادات Gmail API");
  }
}
export function sendActivation(env: Env, email: string, code: string) {
  return send(env, email, "مفتاح تفعيل بديل", "استخدم هذا المفتاح لتفعيل حساب مدرستك.",
    "Use this key to activate your Badeel school account.",
    `<div dir="ltr" style="padding:20px;background:#173d3a;color:white;text-align:center;font:700 22px monospace">${escape(code)}</div>`);
}
export function sendInvite(env: Env, email: string, origin: string, token: string, schoolName: string, role: string) {
  const base = new URL(env.PUBLIC_APP_URL || origin);
  if (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname))) {
    throw new ApiError(503, "عنوان رابط الدعوة غير صالح");
  }
  base.hash = new URLSearchParams({ staff_invite: token }).toString();
  return send(env, email, "دعوة إلى بديل", `دعوة من ${schoolName} للانضمام بصفة ${role}. الرابط صالح لمدة 24 ساعة.`,
    `You have been invited to ${schoolName}. This link expires after 24 hours.`,
    `<p><a style="background:#173d3a;color:white;padding:12px 18px;border-radius:8px" href="${escape(base.href)}">تفعيل الحساب · Activate account</a></p>`);
}
