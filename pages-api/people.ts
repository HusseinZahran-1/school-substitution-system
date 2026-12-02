import { Hono } from "hono";
import { z } from "zod";
import { manager } from "./access";
import { email, inviteDigest, newInvite, uniqueAccount, username } from "./auth";
import { ApiError, audit, body, id, name, optId, paramId, schoolLock, type App, type Ctx, type DB } from "./common";
import { emailReady, sendInvite } from "./email";
import { access, builtins, catalog, dependencies, expand, permissions } from "./permissions";

const people = new Hono<App>();
export default people;
const roleFields = { role: z.enum(["COORDINATOR", "TEACHER", "CUSTOM"]), custom_role_id: optId };
const roleSchema = z.object({
  name: name(80).transform(value => value.replace(/\s+/g, " ")).refine(value =>
    !["manager", "teacher", "coordinator", "مدير", "مدير المدرسة", "معلم", "منسق"].includes(value.toLowerCase()),
    "اختر اسمًا مميزًا للدور المخصص"),
  description: z.string().trim().max(300).default(""),
  permissions: z.array(z.string().refine(key => permissions.includes(key), "توجد صلاحية غير معروفة"))
    .max(30).default([]).transform(expand),
});
type StaffRow = {
  id: number; teacher_id: number; teacher_name: string; username: string; email: string;
  role: string; custom_name: string | null; custom_permissions: string[] | null; custom_role_id: number | null;
  is_active: boolean; invite_expires_at: Date | null;
};
async function staffRows(db: DB, school: number, staffId: number | null = null) {
  const rows = await db<StaffRow[]>`
    select a.id, a.teacher_id, a.username, a.email, a.role, a.custom_role_id, a.is_active, a.invite_expires_at,
      t.name teacher_name, r.name custom_name, r.permissions custom_permissions
    from staff_accounts a join teachers t on t.id=a.teacher_id and t.school_id=a.school_id
    left join school_roles r on r.id=a.custom_role_id and r.school_id=a.school_id
    where a.school_id=${school} and (${staffId}::int is null or a.id=${staffId}) order by a.username`;
  return rows.map(({ custom_name, custom_permissions, ...row }) => ({
    ...row, ...access(row.role, custom_name, custom_permissions ?? []),
  }));
}
async function roleId(db: DB, school: number, input: z.output<z.ZodObject<typeof roleFields>>) {
  if (input.role !== "CUSTOM") {
    if (input.custom_role_id) throw new ApiError(422, "اختر دورًا مخصصًا لإرفاق معرف الدور");
    return null;
  }
  const [role] = await db`select id from school_roles where school_id=${school} and id=${input.custom_role_id} for update`;
  if (!role) throw new ApiError(404, "الدور المخصص غير موجود في مدرستك");
  return role.id as number;
}
people.get("/staff/me", c => {
  const { username, role, role_name, permissions, teacher_id } = c.get("account");
  return c.json({ username, role, role_name, permissions, teacher_id });
});
people.get("/staff", manager, async c => c.json(await staffRows(c.get("db"), c.get("account").school_id)));
people.post("/staff", manager, async c => {
  if (!emailReady(c.env)) throw new ApiError(503, "إعدادات البريد غير مكتملة؛ تعذر إرسال الدعوة");
  const value = await body(c, z.object({ ...roleFields, teacher_id: id, username: username(3), email }));
  const account = c.get("account");
  const school = account.school_id;
  const token = newInvite();
  const digest = await inviteDigest(c, token);
  const result = await c.get("db").begin(async db => {
    await uniqueAccount(db, value.username, value.email);
    await schoolLock(db, school);
    const customRole = await roleId(db, school, value);
    const [teacher] = await db`select is_active from teachers where school_id=${school} and id=${value.teacher_id} for update`;
    if (!teacher) throw new ApiError(404, "المعلم غير موجود");
    if (!teacher.is_active) throw new ApiError(400, "فعّل المعلم قبل إنشاء حساب له");
    const [created] = await db`
      insert into staff_accounts (school_id, teacher_id, username, email, role, custom_role_id, password_hash,
        session_version, is_active, invite_token_hash, invite_expires_at)
      values (${school}, ${value.teacher_id}, ${value.username}, ${value.email}, ${value.role}, ${customRole},
        'pending-invite', 0, false, ${digest}, now() + interval '24 hours') returning id`;
    const [schoolRow] = await db`select name from schools where id=${school}`;
    const [staff] = await staffRows(db, school, created.id);
    await audit(db, account, "staff_account", staff.id, "INVITED", `teacher=${staff.teacher_id}; role=${staff.role}`);
    await sendInvite(c.env, staff.email, new URL(c.req.url).origin, token, schoolRow.name, staff.role_name);
    return staff;
  });
  return c.json(result, 201);
});
people.put("/staff/:id", manager, async c => {
  const staffId = paramId(c);
  const value = await body(c, z.object(roleFields));
  const account = c.get("account");
  const school = account.school_id;
  const result = await c.get("db").begin(async db => {
    await schoolLock(db, school);
    const customRole = await roleId(db, school, value);
    const [row] = await db`update staff_accounts set role=${value.role}, custom_role_id=${customRole},
      session_version=session_version+1 where school_id=${school} and id=${staffId} returning id`;
    if (!row) throw new ApiError(404, "حساب الموظف غير موجود");
    await audit(db, account, "staff_account", staffId, "UPDATED", `role=${value.role}`);
    return (await staffRows(db, school, staffId))[0];
  });
  return c.json(result);
});
people.delete("/staff/:id", manager, async c => {
  const staffId = paramId(c);
  const account = c.get("account");
  await c.get("db").begin(async db => {
    const rows = await db`update staff_accounts set is_active=false, session_version=session_version+1,
      invite_token_hash=null, invite_expires_at=null where school_id=${account.school_id} and id=${staffId} returning id`;
    if (!rows.length) throw new ApiError(404, "حساب الموظف غير موجود");
    await audit(db, account, "staff_account", staffId, "DEACTIVATED");
  });
  return c.body(null, 204);
});
people.post("/staff/:id/resend-invite", manager, async c => {
  const staffId = paramId(c);
  const account = c.get("account");
  const school = account.school_id;
  const token = newInvite();
  const digest = await inviteDigest(c, token);
  await c.get("db").begin(async db => {
    const [row] = await db`select is_active from staff_accounts where school_id=${school} and id=${staffId} for update`;
    if (!row) throw new ApiError(404, "حساب الموظف غير موجود");
    if (row.is_active) throw new ApiError(409, "الحساب مفعّل بالفعل");
    await db`update staff_accounts set invite_token_hash=${digest}, invite_expires_at=now() + interval '24 hours'
      where school_id=${school} and id=${staffId}`;
    const [schoolRow] = await db`select name from schools where id=${school}`;
    const [staff] = await staffRows(db, school, staffId);
    await sendInvite(c.env, staff.email, new URL(c.req.url).origin, token, schoolRow.name, staff.role_name);
  });
  return c.json({ sent: true });
});
people.get("/roles", manager, async c => {
  const db = c.get("db");
  const school = c.get("account").school_id;
  const roles = await db`select r.id,r.name,r.description,r.permissions,
    (select count(*)::int from staff_accounts a where a.school_id=r.school_id and a.custom_role_id=r.id) member_count
    from school_roles r where r.school_id=${school} order by r.name`;
  return c.json({ roles, catalog, dependencies, builtins });
});
async function saveRole(c: Ctx, roleId: number | null) {
  const value = await body(c, roleSchema);
  const account = c.get("account");
  const school = account.school_id;
  return c.get("db").begin(async db => {
    await schoolLock(db, school);
    const [duplicate] = await db`select id from school_roles where school_id=${school} and lower(name)=lower(${value.name})
      and (${roleId}::int is null or id<>${roleId})`;
    if (duplicate) throw new ApiError(409, "يوجد دور بهذا الاسم في المدرسة");
    const [row] = roleId === null
      ? await db`insert into school_roles (school_id,name,description,permissions)
        values (${school},${value.name},${value.description},${db.json(value.permissions)}) returning id,name,description,permissions`
      : await db`update school_roles set name=${value.name}, description=${value.description},
        permissions=${db.json(value.permissions)} where school_id=${school} and id=${roleId} returning id,name,description,permissions`;
    if (!row) throw new ApiError(404, "الدور غير موجود");
    await audit(db, account, "role", row.id, roleId === null ? "CREATED" : "UPDATED");
    const [count] = await db`select count(*)::int member_count from staff_accounts where school_id=${school} and custom_role_id=${row.id}`;
    return { ...row, member_count: count.member_count };
  });
}
people.post("/roles", manager, async c => c.json(await saveRole(c, null), 201));
people.put("/roles/:id", manager, async c => c.json(await saveRole(c, paramId(c))));
people.delete("/roles/:id", manager, async c => {
  const roleId = paramId(c);
  const account = c.get("account");
  const school = account.school_id;
  await c.get("db").begin(async db => {
    await schoolLock(db, school);
    const [member] = await db`select id from staff_accounts where school_id=${school} and custom_role_id=${roleId} limit 1`;
    if (member) throw new ApiError(409, "غيّر أدوار الموظفين المرتبطين بهذا الدور قبل حذفه");
    const [role] = await db`delete from school_roles where school_id=${school} and id=${roleId} returning id`;
    if (!role) throw new ApiError(404, "الدور غير موجود");
    await audit(db, account, "role", roleId, "DELETED");
  });
  return c.body(null, 204);
});
