import { Hono } from "hono";
import { z } from "zod";
import { permit } from "./access";
import { ApiError, body, day, id, name, notes, optId, paramId, period, schoolLock, validate, type App, type Ctx, type DB } from "./common";

const school = new Hono<App>();
export default school;
export const cellStatus = z.enum(["TEACHING", "FREE", "DUTY", "OTHER"]);
const cell = z.object({
  teacher_id: id, day_of_week: day, period_number: period, class_id: optId,
  subject_id: optId, status: cellStatus, notes,
});
const teacherInput = z.object({ name: name(160), subject_ids: z.array(id).max(100).default([]), is_active: z.boolean().default(true) });
const classInput = z.object({
  name: name(80), grade: z.string().max(40).nullish().transform(value => value ?? null),
  section: z.string().max(40).nullish().transform(value => value ?? null), is_active: z.boolean().default(true),
});
const logo = z.string().trim().max(2_800_000).nullish().transform(value => value || null).refine(value => {
  if (!value) return true;
  if (value.startsWith("data:")) {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match || match[2].length % 4) return false;
    const encoded = match[2];
    return encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : Number(encoded.endsWith("="))) <= 2_000_000;
  }
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}, "ارفع صورة PNG أو JPG أو WebP صالحة أو أدخل رابط صورة");

export async function settings(db: DB, schoolId: number) {
  const [row] = await db`select coalesce(ss.school_name,s.name) school_name, ss.school_logo_url
    from schools s left join school_settings ss on ss.school_id=s.id where s.id=${schoolId}`;
  return row ?? { school_name: "المدرسة", school_logo_url: null };
}
school.get("/school-settings", async c => c.json(await settings(c.get("db"), c.get("account").school_id)));
school.put("/school-settings", permit("settings.manage"), async c => {
  const input = await body(c, z.object({ school_name: name(160), school_logo_url: logo }));
  const [row] = await c.get("db")`insert into school_settings (school_id,school_name,school_logo_url)
    values (${c.get("account").school_id},${input.school_name},${input.school_logo_url})
    on conflict(school_id) do update set school_name=excluded.school_name,school_logo_url=excluded.school_logo_url,
      updated_at=now() returning school_name,school_logo_url`;
  return c.json(row);
});

export async function getTeachers(db: DB, schoolId: number, teacherId: number | null = null, activeOnly = false) {
  return db`select t.*, coalesce((
      select json_agg(s order by s.name) from teacher_subjects ts
      join subjects s on s.id=ts.subject_id and s.school_id=t.school_id where ts.teacher_id=t.id
    ), '[]'::json) subjects
    from teachers t where t.school_id=${schoolId}
      and (${teacherId}::int is null or t.id=${teacherId}) and (not ${activeOnly} or t.is_active) order by t.name`;
}
export async function teacher(db: DB, schoolId: number, teacherId: number) {
  const [row] = await db`select id,name,is_active from teachers where school_id=${schoolId} and id=${teacherId}`;
  if (!row) throw new ApiError(404, "المعلم غير موجود");
  return row;
}
async function saveTeacher(c: Ctx, teacherId: number | null) {
  const input = await body(c, teacherInput);
  const schoolId = c.get("account").school_id;
  const subjectIds = [...new Set(input.subject_ids)];
  return c.get("db").begin(async db => {
    await schoolLock(db, schoolId);
    if (subjectIds.length) {
      const allowed = await db`select id from subjects where school_id=${schoolId} and id=any(${subjectIds}::int[])`;
      if (allowed.length !== subjectIds.length) throw new ApiError(404, "أحد التخصصات غير موجود");
    }
    const [row] = teacherId === null
      ? await db`insert into teachers (school_id,name,is_active) values (${schoolId},${input.name},${input.is_active}) returning id`
      : await db`update teachers set name=${input.name},is_active=${input.is_active},updated_at=now()
        where school_id=${schoolId} and id=${teacherId} returning id`;
    if (!row) throw new ApiError(404, "المعلم غير موجود");
    await db`delete from teacher_subjects where teacher_id=${row.id}`;
    if (subjectIds.length) {
      await db`insert into teacher_subjects (teacher_id,subject_id) select ${row.id}::int, unnest(${subjectIds}::int[])`;
    }
    return (await getTeachers(db, schoolId, row.id))[0];
  });
}
school.get("/teachers", permit("directory.view"), async c =>
  c.json(await getTeachers(c.get("db"), c.get("account").school_id, null, c.req.query("active_only") === "true")));
school.get("/teachers/:id", permit("directory.view"), async c => {
  const [row] = await getTeachers(c.get("db"), c.get("account").school_id, paramId(c));
  if (!row) throw new ApiError(404, "المعلم غير موجود");
  return c.json(row);
});
school.post("/teachers", permit("directory.edit"), async c => c.json(await saveTeacher(c, null), 201));
school.put("/teachers/:id", permit("directory.edit"), async c => c.json(await saveTeacher(c, paramId(c))));
school.delete("/teachers/:id", permit("directory.edit"), async c => {
  const schoolId = c.get("account").school_id;
  const teacherId = paramId(c);
  await c.get("db").begin(async db => {
    await schoolLock(db, schoolId);
    const [row] = await db`update teachers set is_active=false,updated_at=now()
      where school_id=${schoolId} and id=${teacherId} returning id`;
    if (!row) throw new ApiError(404, "المعلم غير موجود");
  });
  return c.body(null, 204);
});
school.get("/subjects", permit("directory.view"), async c =>
  c.json(await c.get("db")`select * from subjects where school_id=${c.get("account").school_id} order by name`));
school.post("/subjects", permit("directory.edit"), async c => {
  const input = await body(c, z.object({ name: name(120) }));
  const [row] = await c.get("db")`insert into subjects (school_id,name) values (${c.get("account").school_id},${input.name}) returning *`;
  return c.json(row, 201);
});
school.get("/classes", permit("directory.view"), async c =>
  c.json(await c.get("db")`select * from classes where school_id=${c.get("account").school_id} order by name`));
school.post("/classes", permit("directory.edit"), async c => {
  const input = await body(c, classInput);
  const [row] = await c.get("db")`insert into classes (school_id,name,grade,section,is_active)
    values (${c.get("account").school_id},${input.name},${input.grade},${input.section},${input.is_active}) returning *`;
  return c.json(row, 201);
});

export async function schedule(db: DB, schoolId: number, selectedDay: string | null, teacherId: number | null) {
  return db`select e.*, row_to_json(t) teacher, row_to_json(cl) school_class, row_to_json(s) subject
    from schedule_entries e join teachers t on t.id=e.teacher_id and t.school_id=e.school_id
    left join classes cl on cl.id=e.class_id and cl.school_id=e.school_id
    left join subjects s on s.id=e.subject_id and s.school_id=e.school_id
    where e.school_id=${schoolId} and (${selectedDay}::text is null or e.day_of_week=${selectedDay})
      and (${teacherId}::int is null or e.teacher_id=${teacherId})
    order by array_position(array['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY'],e.day_of_week::text),
      e.period_number,e.teacher_id`;
}
export async function checkClass(db: DB, schoolId: number, classId: number | null) {
  if (!classId) return null;
  const [row] = await db`select id,name from classes where school_id=${schoolId} and id=${classId}`;
  if (!row) throw new ApiError(404, "الشعبة غير موجودة");
  return row;
}
export async function checkScheduleConflict(db: DB, schoolId: number, teacherId: number, weekday: string, slot: number) {
  const [row] = await db`select id from substitution_assignments
    where school_id=${schoolId} and substitute_teacher_id=${teacherId} and period_number=${slot}
      and status in ('ASSIGNED','CONFIRMED','COMPLETED')
      and extract(dow from date)=array_position(array['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY'],${weekday}::text)-1 limit 1`;
  if (row) throw new ApiError(409, "لا يمكن وضع تدريس أو مناوبة في فترة لديها تكليف احتياط قائم");
}
async function saveCell(c: Ctx, entryId: number | null) {
  const input = await body(c, cell);
  const schoolId = c.get("account").school_id;
  return c.get("db").begin(async db => {
    await schoolLock(db, schoolId);
    const assignedTeacher = await teacher(db, schoolId, input.teacher_id);
    if (!assignedTeacher.is_active) throw new ApiError(400, "المعلم غير نشط");
    await checkClass(db, schoolId, input.class_id);
    if (input.subject_id) {
      const [subject] = await db`select id from subjects where school_id=${schoolId} and id=${input.subject_id}`;
      if (!subject) throw new ApiError(404, "المادة غير موجودة");
    }
    if (input.status !== "FREE") await checkScheduleConflict(db, schoolId, input.teacher_id, input.day_of_week, input.period_number);
    const [row] = entryId === null
      ? await db`insert into schedule_entries ${db({ ...input, school_id: schoolId })} returning *`
      : await db`update schedule_entries set ${db(input)} where school_id=${schoolId} and id=${entryId} returning *`;
    if (!row) throw new ApiError(404, "خلية الجدول غير موجودة");
    return row;
  });
}
function requestedDay(c: Ctx) {
  const value = c.req.query("day");
  return value ? validate(day, value) : null;
}
school.get("/schedule", permit("schedule.view"), async c => {
  const requestedTeacher = c.req.query("teacher_id");
  const teacherId = requestedTeacher ? validate(id, Number(requestedTeacher)) : null;
  return c.json(await schedule(c.get("db"), c.get("account").school_id, requestedDay(c), teacherId));
});
school.get("/staff/me/schedule", async c => {
  const account = c.get("account");
  return c.json(account.teacher_id ? await schedule(c.get("db"), account.school_id, requestedDay(c), account.teacher_id) : []);
});
school.post("/schedule", permit("schedule.edit"), async c => c.json(await saveCell(c, null), 201));
school.put("/schedule/:id", permit("schedule.edit"), async c => c.json(await saveCell(c, paramId(c))));
school.delete("/schedule/:id", permit("schedule.edit"), async c => {
  const schoolId = c.get("account").school_id;
  const entryId = paramId(c);
  await c.get("db").begin(async db => {
    await schoolLock(db, schoolId);
    const [row] = await db`delete from schedule_entries where school_id=${schoolId} and id=${entryId} returning id`;
    if (!row) throw new ApiError(404, "خلية الجدول غير موجودة");
  });
  return c.body(null, 204);
});
school.get("/audit", permit("audit.view"), async c => {
  const filter = c.req.query("entity_type") || null;
  return c.json(await c.get("db")`select * from audit_logs where school_id=${c.get("account").school_id}
    and (${filter}::text is null or entity_type=${filter}) order by created_at desc,id desc limit 500`);
});
