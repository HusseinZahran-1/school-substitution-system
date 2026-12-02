import { Hono } from "hono";
import { permit } from "./access";
import { ApiError, audit, schoolLock, type App, type Ctx } from "./common";
import { type Cell } from "../supabase/functions/_shared/timetable-file";
import { readTimetable } from "./compute";

const imports = new Hono<App>();
export default imports;
const unique = <T>(values: T[]) => [...new Set(values)];
const present = (value: string | null): value is string => Boolean(value);

async function importFile(c: Ctx) {
  const { cells: parsed, layout } = await readTimetable(c);
  if (!parsed.length) throw new ApiError(400, "الملف لا يحتوي حصصًا قابلة للاستيراد");
  if (parsed.length > 15000) throw new ApiError(413, "قسّم ملف الجدول إلى ملفات أصغر تحتوي كل منها حتى 15 ألف حصة");
  const bySlot = new Map<string, Cell>();
  const errors = [];
  for (const cell of parsed) {
    if (cell.teacher.length > 160 || (cell.subject?.length ?? 0) > 120 || (cell.className?.length ?? 0) > 80) {
      throw new ApiError(400, "يوجد اسم معلم أو مادة أو شعبة أطول من الحد المسموح");
    }
    const key = JSON.stringify([cell.teacher, cell.day, cell.period]);
    const old = bySlot.get(key);
    if (!old) bySlot.set(key, cell);
    else if (old.className !== cell.className || old.subject !== cell.subject || old.status !== cell.status || old.notes !== cell.notes) {
      if (errors.length < 100) errors.push({ teacher: cell.teacher, day: cell.day, period: cell.period });
    }
  }
  if (errors.length) throw new ApiError(400, { message: "لم يتم الاستيراد؛ راجع خانات المعلم المكررة", errors });
  const cells = [...bySlot.values()];
  const teachers = unique(cells.map(cell => cell.teacher));
  const subjects = unique(cells.map(cell => cell.subject).filter(present));
  const classes = unique(cells.map(cell => cell.className).filter(present));
  const declared = new Map<string, number>();
  const teaching = new Map<string, number>();
  for (const cell of cells) {
    if (cell.declaredLoad != null) declared.set(cell.teacher, cell.declaredLoad);
    if (cell.status === "TEACHING") teaching.set(cell.teacher, (teaching.get(cell.teacher) ?? 0) + 1);
  }
  const loadWarnings = [...declared].flatMap(([teacher, declared]) => {
    const found = teaching.get(teacher) ?? 0;
    return found === declared ? [] : [{ teacher, declared, found }];
  });
  const account = c.get("account");
  const school = account.school_id;
  const replace = c.req.query("replace_existing") === "true";
  await c.get("db").begin(async db => {
    await schoolLock(db, school);
    const input = db.json(cells.map(cell => ({ teacher: cell.teacher, day: cell.day, period: cell.period,
      status: cell.status, class_name: cell.className, subject: cell.subject, notes: cell.notes })));
    const incoming = db`json_to_recordset(${input}::json)
      as i(teacher text,day text,period int,status text,class_name text,subject text,notes text)`;
    const conflicts = replace ? [] : await db`
      select i.teacher,i.day,i.period from ${incoming}
      join teachers t on t.school_id=${school} and t.name=i.teacher
      join schedule_entries e on e.school_id=t.school_id and e.teacher_id=t.id
        and e.day_of_week=i.day and e.period_number=i.period limit 100`;
    if (conflicts.length) throw new ApiError(409, {
      message: "يوجد جدول سابق لبعض المعلمين؛ فعّل خيار استبدال الجدول أو امسح الخلايا المتعارضة.", conflicts,
    });
    const [assignmentConflict] = await db`
      select a.id from substitution_assignments a join teachers t on t.id=a.substitute_teacher_id and t.school_id=a.school_id
      left join ${incoming} on t.name=i.teacher and a.period_number=i.period and
        extract(dow from a.date)=array_position(array['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY'],i.day)-1
      where a.school_id=${school} and a.status in ('ASSIGNED','CONFIRMED') and a.date >= current_date
        and (i.status<>'FREE' or (${replace} and i.teacher is null)) limit 1`;
    if (assignmentConflict) throw new ApiError(409, "يتعارض الجدول المستورد مع تكليف احتياط قائم");
    if (replace) {
      await db`delete from schedule_entries where school_id=${school}`;
      await db`delete from teacher_subjects ts using teachers t where t.id=ts.teacher_id and t.school_id=${school}`;
      await db`update teachers set is_active=false,updated_at=now()
        where school_id=${school} and not (name=any(${teachers}::text[]))`;
      await db`update classes set is_active=false where school_id=${school} and not (name=any(${classes}::text[]))`;
    }
    await db`insert into teachers (school_id,name,is_active)
      select ${school}::int,unnest(${teachers}::text[]),true
      on conflict(school_id,name) do update set is_active=true,updated_at=now()`;
    await db`insert into subjects (school_id,name) select ${school}::int,unnest(${subjects}::text[])
      on conflict(school_id,name) do nothing`;
    await db`insert into classes (school_id,name,is_active) select ${school}::int,unnest(${classes}::text[]),true
      on conflict(school_id,name) do update set is_active=true`;
    await db`insert into teacher_subjects (teacher_id,subject_id)
      select distinct t.id,s.id from ${incoming}
      join teachers t on t.school_id=${school} and t.name=i.teacher
      join subjects s on s.school_id=t.school_id and s.name=i.subject on conflict do nothing`;
    await db`insert into schedule_entries (school_id,teacher_id,day_of_week,period_number,class_id,subject_id,status,notes)
      select t.school_id,t.id,i.day,i.period,cl.id,s.id,i.status,i.notes from ${incoming}
      join teachers t on t.school_id=${school} and t.name=i.teacher
      left join subjects s on s.school_id=t.school_id and s.name=i.subject
      left join classes cl on cl.school_id=t.school_id and cl.name=i.class_name`;
    await audit(db, account, "schedule", 0, "IMPORTED", `${cells.length} cells; ${teachers.length} teachers; replace=${replace}`);
  });
  return c.json({ imported: cells.length, layout, teachers: teachers.length, subjects: subjects.length, classes: classes.length,
    replaced: replace, reserve_slots: cells.filter(cell => cell.notes?.startsWith("RESERVE_PRIORITY:")).length,
    load_warnings: loadWarnings, message: "تمت قراءة الملف وإنشاء المعلمين والتخصصات والشعب والحصص تلقائيًا." });
}
imports.post("/schedule/import-file", permit("schedule.import"), importFile);
imports.post("/schedule/import-csv", permit("schedule.import"), importFile);
