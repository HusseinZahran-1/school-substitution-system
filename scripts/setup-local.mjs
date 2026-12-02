import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { argon2id } from "hash-wasm";
import postgres from "postgres";

const configFile = ".dev.vars";
const localPrefix = "postgresql://badil_local:";
const localSuffix = "@127.0.0.1:55432/badil_local";
const createTestAccount = process.argv.includes("--test-account");

async function setup() {
  if (!existsSync(configFile)) {
    const dbPassword = randomBytes(24).toString("hex");
    writeFileSync(configFile, [
      `DATABASE_URL=${localPrefix}${dbPassword}${localSuffix}`,
      `LOCAL_POSTGRES_PASSWORD=${dbPassword}`,
      `SESSION_SECRET=${randomBytes(32).toString("hex")}`,
      `LICENSE_HASH_SECRET=${randomBytes(32).toString("hex")}`,
      "REGISTRATION_ENABLED=true",
      "SCHOOL_TIMEZONE=Asia/Amman",
      "",
    ].join("\n"), { flag: "wx", mode: 0o600 });
  }
  const config = parseEnv(readFileSync(configFile, "utf8"));
  const dbPassword = config.LOCAL_POSTGRES_PASSWORD;
  if (!dbPassword || !/^[a-f0-9]{48}$/.test(dbPassword) ||
      config.DATABASE_URL !== `${localPrefix}${dbPassword}${localSuffix}` ||
      (config.SESSION_SECRET?.length ?? 0) < 32) {
    throw new Error("إعداد .dev.vars الحالي لا يشير إلى قاعدة Docker المحلية الخاصة ببديل.");
  }
  const result = spawnSync("docker", ["compose", "--env-file", configFile, "-f", "compose.local.yml",
    "up", "-d", "--wait", "--wait-timeout", "90", "db"], {
    stdio: "inherit", env: { ...process.env, LOCAL_POSTGRES_PASSWORD: dbPassword },
  });
  if (result.status !== 0) throw new Error("تعذر تشغيل PostgreSQL المحلي. افتح Docker Desktop وحاول مرة أخرى.");

  const sql = postgres(config.DATABASE_URL, { max: 1, connect_timeout: 5 });
  try {
    const credentials = await sql.begin(async db => {
      await db`select pg_advisory_xact_lock(82413, 1)`;
      const [existing] = await db`select id from public.admin_accounts limit 1`;
      if (existing && !createTestAccount) return null;
      const username = createTestAccount ? `test_${randomBytes(5).toString("hex")}` : "admin";
      const email = `${username}@badil.invalid`;
      const schoolName = createTestAccount ? "مدرسة اختبار بديل" : "مدرسة بديل التجريبية";
      const password = `Badil-${randomBytes(16).toString("hex")}`;
      const hash = await argon2id({ password, salt: randomBytes(16), parallelism: 1, iterations: 2,
        memorySize: 19456, hashLength: 32, outputType: "encoded" });
      const [school] = await db`insert into public.schools(name) values (${schoolName}) returning id,name`;
      const [account] = await db`insert into public.admin_accounts(school_id,username,email,password_hash,password_salt,session_version)
        values (${school.id},${username},${email},${hash},'',0) returning id`;
      await db`insert into public.school_settings(school_id,school_name) values (${school.id},${school.name})`;
      await db`insert into public.license_keys(assigned_user_id,key_hash,status,activated_at)
        values (${account.id},${randomBytes(32).toString("hex")},'ACTIVATED',now())`;
      return { username, password };
    });
    if (credentials) {
      console.log(`اسم المستخدم المحلي: ${credentials.username}\nكلمة المرور المحلية: ${credentials.password}`);
    } else {
      console.log("قاعدة بديل المحلية جاهزة. استخدم حساب المدير الموجود.");
    }
    console.log("شغّل npm run dev وافتح http://localhost:8788/");
  } finally {
    await sql.end();
  }
}

setup().catch(error => {
  // Avoid printing connection strings or full errors containing configuration values.
  console.error(error.code
    ? `تعذر إعداد قاعدة بديل المحلية (رمز PostgreSQL: ${error.code}).`
    : error.message);
  process.exitCode = 1;
});
