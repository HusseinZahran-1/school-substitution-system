import { Hono } from "hono";
import { z } from "zod";
import { permit } from "./access";
import { ApiError, audit, body, date, id, notes, optId, paramId, period, schoolDay, schoolLock, today, validate, type App, type Ctx, type DB } from "./common";
import { checkClass, settings, teacher } from "./school";

const coverage = new Hono<App>();
export default coverage;
const periodInput = z.object({ period_number: period, class_id: optId });
const absenceInput = z.object({ teacher_id: id, date, reason: notes,
  periods: z.array(periodInput).min(1).max(7).refine(values =>
    new Set(values.map(value => value.period_number)).size === values.length, "لا يمكن تكرار الحصة في الغياب نفسه"),
});
const suggestionInput = periodInput.extend({ teacher_id: id, date });
const assignInput = z.object({ substitute_teacher_id: id,
  waiting_location: z.string().max(160).nullish().transform(value => value ?? null), notes,
});
const active = new Set(["ASSIGNED", "CONFIRMED", "COMPLETED"]);
function queryDate(c: Ctx, key: string) {
  const value = c.req.query(key);
  return value ? validate(date, value) : null;
}

async function candidates(db: DB, school: number, absent: number, onDate: string, slot: number, subjectId: number | null) {
  const day = schoolDay(onDate);
  const rows = await db`
    select t.id,t.name,e.notes,coalesce(load.daily,0)::int daily_assignments,
      coalesce(load.historical,0)::int historical_assignments, coalesce(spec.names,'') specialization,
      coalesce(spec.matched,false) subject_match
    from schedule_entries e join teachers t on t.id=e.teacher_id and t.school_id=e.school_id
    left join lateral (
      select count(*) filter (where a.date=${onDate}) daily, count(*) historical
      from substitution_assignments a where a.school_id=t.school_id and a.substitute_teacher_id=t.id
        and a.status in ('ASSIGNED','CONFIRMED','COMPLETED')
    ) load on true
    left join lateral (
      select string_agg(s.name, ', ' order by s.name) names,bool_or(s.id=${subjectId}::int) matched
      from teacher_subjects ts join subjects s on s.id=ts.subject_id and s.school_id=t.school_id where ts.teacher_id=t.id
    ) spec on true
    where t.school_id=${school} and t.id<>${absent} and t.is_active
      and e.day_of_week=${day} and e.period_number=${slot} and e.status='FREE'
      and not exists(select 1 from substitution_assignments a where a.school_id=t.school_id
        and a.substitute_teacher_id=t.id and a.date=${onDate} and a.period_number=${slot}
        and a.status in ('ASSIGNED','CONFIRMED','COMPLETED'))
      and not exists(select 1 from absences b join absence_periods p on p.absence_id=b.id and p.school_id=b.school_id
        where b.school_id=t.school_id and b.teacher_id=t.id and b.date=${onDate} and p.period_number=${slot})`;
  const results = rows.map(({ notes, ...row }) => {
    const value = /\bRESERVE_PRIORITY:(\d+)\b/i.exec(String(notes ?? ""));
    const reserve_priority = value ? Number(value[1]) : null;
    const reasons = [
      "متاح في هذه الحصة",
      reserve_priority === null ? "متاح في خانة فراغ عادية" : `خانة احتياط ح${reserve_priority} حسب جدول المدرسة`,
      "لا يوجد لديه تدريس أو غياب أو احتياط متعارض",
      row.subject_match ? "التخصص مطابق" : "التخصص غير مطابق",
    ];
    return { ...row, id: row.id as number, subject_match: Boolean(row.subject_match),
      daily_assignments: Number(row.daily_assignments), historical_assignments: Number(row.historical_assignments),
      reserve_priority, reasons };
  });
  results.sort((a, b) =>
    (a.reserve_priority ?? Number.MAX_SAFE_INTEGER) - (b.reserve_priority ?? Number.MAX_SAFE_INTEGER) ||
    Number(b.subject_match) - Number(a.subject_match) || a.daily_assignments - b.daily_assignments ||
    a.historical_assignments - b.historical_assignments || a.id - b.id);
  const best = results[0];
  if (best) best.reasons.push(best.reserve_priority === null
    ? "ترتيبه ناتج عن مطابقة التخصص ثم توازن عبء الاحتياط"
    : "أولوية الاحتياط المعتمدة تسبق الخانات الفارغة العادية");
  return results;
}
async function lesson(db: DB, school: number, teacherId: number, day: string, period: number) {
  const [entry] = await db`select e.class_id,e.subject_id,e.status,s.name subject
    from schedule_entries e left join subjects s on s.id=e.subject_id and s.school_id=e.school_id
    where e.school_id=${school} and e.teacher_id=${teacherId} and e.day_of_week=${day} and e.period_number=${period}`;
  return entry;
}
async function assignments(db: DB, school: number, onDate: string | null, teacherId: number | null, assignmentId: number | null = null) {
  return db`select a.*, a.date::text date, row_to_json(t) absent_teacher, row_to_json(s) substitute_teacher, row_to_json(cl) school_class
    from substitution_assignments a
    join teachers t on t.id=a.absent_teacher_id and t.school_id=a.school_id
    left join teachers s on s.id=a.substitute_teacher_id and s.school_id=a.school_id
    left join classes cl on cl.id=a.class_id and cl.school_id=a.school_id
    where a.school_id=${school} and (${onDate}::date is null or a.date=${onDate})
      and (${teacherId}::int is null or a.substitute_teacher_id=${teacherId})
      and (${assignmentId}::int is null or a.id=${assignmentId})
    order by a.date desc,a.period_number,a.id`;
}
async function absences(db: DB, school: number, from: string | null, to: string | null, absence: number | null) {
  return db`select a.*,a.date::text date,row_to_json(t) teacher,
    coalesce((select json_agg(p order by p.period_number) from absence_periods p
      where p.school_id=a.school_id and p.absence_id=a.id),'[]'::json) periods
    from absences a join teachers t on t.id=a.teacher_id and t.school_id=a.school_id
    where a.school_id=${school} and (${from}::date is null or a.date>=${from})
      and (${to}::date is null or a.date<=${to}) and (${absence}::int is null or a.id=${absence})
    order by a.date desc,a.id desc`;
}
coverage.get("/absences", permit("absences.manage"), async c =>
  c.json(await absences(c.get("db"), c.get("account").school_id, queryDate(c, "from_date"), queryDate(c, "to_date"), null)));
coverage.get("/absences/:id", permit("absences.manage"), async c => {
  const [row] = await absences(c.get("db"), c.get("account").school_id, null, null, paramId(c));
  if (!row) throw new ApiError(404, "سجل الغياب غير موجود");
  return c.json(row);
});
coverage.post("/absences", permit("absences.manage"), async c => {
  const value = await body(c, absenceInput);
  const account = c.get("account");
  const school = account.school_id;
  const day = schoolDay(value.date);
  const result = await c.get("db").begin(async db => {
    await schoolLock(db, school);
    const absent = await teacher(db, school, value.teacher_id);
    if (!absent.is_active) throw new ApiError(400, "المعلم غير نشط");
    const [absence] = await db`insert into absences (school_id,teacher_id,date,reason,created_by)
      values (${school},${absent.id},${value.date},${value.reason},${account.username}) returning id`;
    const periods = [];
    for (const input of value.periods) {
      const slot = input.period_number;
      const entry = await lesson(db, school, absent.id, day, slot);
      if (!input.class_id && entry?.status !== "TEACHING") {
        throw new ApiError(400, `لا توجد حصة تدريس مسجلة للحصة ${slot}؛ حدد الشعبة يدويًا`);
      }
      const classId = input.class_id ?? entry?.class_id ?? null;
      const schoolClass = await checkClass(db, school, classId);
      const [conflict] = await db`select a.id from substitution_assignments a
        where a.school_id=${school} and a.date=${value.date} and a.period_number=${slot} and (
          (a.absent_teacher_id=${absent.id} and a.status<>'CANCELLED') or
          (a.substitute_teacher_id=${absent.id} and a.status in ('ASSIGNED','CONFIRMED','COMPLETED'))
        ) limit 1`;
      if (conflict) throw new ApiError(409, `يوجد تكليف أو غياب قائم للمعلم في الحصة ${slot}`);
      const [absencePeriod] = await db`insert into absence_periods (school_id,absence_id,period_number,class_id)
        values (${school},${absence.id},${slot},${classId}) returning id`;
      const [assignment] = await db`insert into substitution_assignments
        (school_id,absence_period_id,absent_teacher_id,date,period_number,class_id,created_by,status)
        values (${school},${absencePeriod.id},${absent.id},${value.date},${slot},${classId},${account.username},'SUGGESTED') returning id`;
      const available = await candidates(db, school, absent.id, value.date, slot, entry?.subject_id ?? null);
      periods.push({ assignment_id: assignment.id, period: slot, class: schoolClass?.name ?? null,
        subject: entry?.subject ?? null, status: "SUGGESTED", recommended_substitute: available[0] ?? null, candidates: available });
    }
    await audit(db, account, "absence", absence.id, "CREATED", `${periods.length} حصص`);
    return { absence_id: absence.id, absent_teacher: { id: absent.id, name: absent.name }, date: value.date, day, periods };
  });
  return c.json(result, 201);
});
coverage.post("/substitutions/suggest", permit("substitutions.manage"), async c => {
  const value = await body(c, suggestionInput);
  const db = c.get("db");
  const school = c.get("account").school_id;
  const day = schoolDay(value.date);
  const absent = await teacher(db, school, value.teacher_id);
  if (!absent.is_active) throw new ApiError(400, "المعلم غير نشط");
  const entry = await lesson(db, school, absent.id, day, value.period_number);
  if (!value.class_id && entry?.status !== "TEACHING") throw new ApiError(400, "لا توجد حصة تدريس؛ حدد الشعبة يدويًا");
  const schoolClass = await checkClass(db, school, value.class_id ?? entry?.class_id ?? null);
  const available = await candidates(db, school, absent.id, value.date, value.period_number, entry?.subject_id ?? null);
  return c.json({ absent_teacher: { id: absent.id, name: absent.name }, date: value.date, day, period: value.period_number,
    class: schoolClass?.name ?? null, recommended_substitute: available[0] ?? null, alternative_candidates: available.slice(1),
    candidates: available, result: available.length ? "recommended" : "no_available_substitute" });
});
coverage.get("/substitutions", permit("substitutions.view"), async c =>
  c.json(await assignments(c.get("db"), c.get("account").school_id, queryDate(c, "on_date"), null)));
coverage.get("/staff/me/assignments", async c => {
  const account = c.get("account");
  return c.json(account.teacher_id ? await assignments(c.get("db"), account.school_id, queryDate(c, "on_date"), account.teacher_id) : []);
});
coverage.post("/substitutions/:id/:action", permit("substitutions.manage"), async c => {
  const assignmentId = paramId(c);
  const action = validate(z.enum(["assign", "confirm", "complete", "cancel"]), c.req.param("action"));
  const input = action === "assign" ? await body(c, assignInput) : null;
  const account = c.get("account");
  const school = account.school_id;
  const result = await c.get("db").begin(async db => {
    await schoolLock(db, school);
    const [row] = await db`select *,date::text date from substitution_assignments
      where school_id=${school} and id=${assignmentId} for update`;
    if (!row) throw new ApiError(404, "تكليف الاحتياط غير موجود");
    let status: string;
    let detail: string | null = null;
    if (input) {
      if (["CANCELLED", "COMPLETED"].includes(row.status)) throw new ApiError(409, "لا يمكن تغيير تكليف ملغى أو مكتمل");
      const assigned = await teacher(db, school, input.substitute_teacher_id);
      if (!assigned.is_active) throw new ApiError(400, "المعلم غير نشط");
      if (assigned.id !== row.substitute_teacher_id) {
        const available = await candidates(db, school, row.absent_teacher_id, row.date, row.period_number, null);
        if (!available.some(candidate => candidate.id === assigned.id)) throw new ApiError(409, "المعلم غير متاح في هذه الحصة أو لديه تعارض");
      }
      status = "ASSIGNED";
      detail = `substitute=${assigned.id}`;
      await db`update substitution_assignments set status=${status},substitute_teacher_id=${assigned.id},
        approved_at=now(),approved_by=${account.username},waiting_location=${input.waiting_location},notes=${input.notes}
        where school_id=${school} and id=${assignmentId}`;
    } else if (action === "cancel") {
      status = "CANCELLED";
      detail = `former_substitute=${row.substitute_teacher_id}`;
      await db`update substitution_assignments set status=${status},substitute_teacher_id=null
        where school_id=${school} and id=${assignmentId}`;
    } else {
      if (!row.substitute_teacher_id || !["ASSIGNED", "CONFIRMED"].includes(row.status)) {
        throw new ApiError(409, "يجب إسناد التكليف قبل تأكيده أو إنهائه");
      }
      status = action === "confirm" ? "CONFIRMED" : "COMPLETED";
      const signature = action === "confirm" ? account.username : row.signature;
      await db`update substitution_assignments set status=${status},signature=${signature}
        where school_id=${school} and id=${assignmentId}`;
    }
    await audit(db, account, "substitution", assignmentId, status, detail);
    return (await assignments(db, school, null, null, assignmentId))[0];
  });
  return c.json(result);
});
coverage.get("/dashboard/today", permit("dashboard.view"), async c => {
  const target = queryDate(c, "on_date") ?? today(c.env);
  const rows = await assignments(c.get("db"), c.get("account").school_id, target, null);
  const assignedRows = rows.filter(row => active.has(row.status));
  const pending = rows.filter(row => row.status === "SUGGESTED").length;
  const workload = new Map<number, { teacher: string; assignments: number }>();
  for (const row of assignedRows) {
    if (!row.substitute_teacher) continue;
    const unit = workload.get(row.substitute_teacher_id) ?? { teacher: row.substitute_teacher.name, assignments: 0 };
    unit.assignments++;
    workload.set(row.substitute_teacher_id, unit);
  }
  return c.json({ date: target, total_absent_teachers: new Set(rows.map(row => row.absent_teacher_id)).size,
    affected_periods: rows.length, substitutions_required: rows.length, assigned: assignedRows.length, pending,
    unassigned: pending, workload: [...workload.values()].sort((a, b) => b.assignments - a.assignments), assignments: rows });
});
coverage.get("/dashboard/overview", permit("dashboard.view"), async c => {
  const school = c.get("account").school_id;
  const [row] = await c.get("db")`
    with slots as (
      select e.status,e.day_of_week,e.period_number from schedule_entries e
      join teachers t on t.school_id=e.school_id and t.id=e.teacher_id and t.is_active where e.school_id=${school}
    ), days as (select max(period_number) periods from slots group by day_of_week)
    select (select count(*)::int from teachers where school_id=${school} and is_active) active_teachers,
      (select count(*)::int from subjects where school_id=${school}) subjects,
      (select count(*)::int from classes where school_id=${school} and is_active) classes,
      (select case when count(*)=5 then sum(periods)::int else 35 end from days) week,
      count(*)::int configured_slots,
      count(*) filter (where status='TEACHING')::int teaching_slots,
      count(*) filter (where status='FREE')::int free_slots,
      count(*) filter (where status='DUTY')::int duty_slots,
      count(*) filter (where status='OTHER')::int other_slots
    from slots`;
  const { week, ...metrics } = row;
  const expected = row.active_teachers * week;
  return c.json({ ...metrics, expected_slots: expected, missing_slots: Math.max(0, expected - row.configured_slots),
    completion_percent: expected ? Math.round(row.configured_slots * 100 / expected) : 0 });
});
coverage.get("/reports/daily-substitutions", permit("reports.view"), async c => {
  const target = validate(date, c.req.query("on_date"));
  const db = c.get("db");
  const school = c.get("account").school_id;
  const { school_name } = await settings(db, school);
  return c.json({ date: target, day: schoolDay(target, false), school_name, assignments: await assignments(db, school, target, null) });
});
