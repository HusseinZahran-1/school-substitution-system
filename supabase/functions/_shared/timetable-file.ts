import { unzipSync } from "fflate";
import { XMLParser } from "fast-xml-parser";
export class TimetableError extends Error {
  constructor(public status: 400 | 413, public detail: string) {
    super(detail);
  }
}

export type Cell = {
  teacher: string; day: string; period: number; status: string;
  className: string | null; subject: string | null; notes: string | null; declaredLoad: number | null;
};
const maxCells = 15000;
function appendCell(cells: Cell[], value: Cell) {
  if (cells.length >= maxCells) throw new TimetableError(413, "قسّم ملف الجدول إلى ملفات تحوي حتى 15 ألف حصة لكل ملف");
  cells.push(value);
}
const clean = (value: unknown) => String(value ?? "").normalize("NFKC")
  .replace(/[٠-٩۰-۹]/g, digit => String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(digit) % 10))
  .trim().replace(/\s+/g, " ");
const key = (value: unknown) => clean(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const dayNames = new Map([
  ["sunday", "SUNDAY"], ["sun", "SUNDAY"], ["الأحد", "SUNDAY"], ["الاحد", "SUNDAY"],
  ["monday", "MONDAY"], ["mon", "MONDAY"], ["الاثنين", "MONDAY"], ["الإثنين", "MONDAY"], ["الأثنين", "MONDAY"],
  ["tuesday", "TUESDAY"], ["tue", "TUESDAY"], ["الثلاثاء", "TUESDAY"],
  ["wednesday", "WEDNESDAY"], ["wed", "WEDNESDAY"], ["الأربعاء", "WEDNESDAY"], ["الاربعاء", "WEDNESDAY"],
  ["thursday", "THURSDAY"], ["thu", "THURSDAY"], ["الخميس", "THURSDAY"],
]);
function weekday(value: string) {
  const words = value.toLowerCase().replaceAll("ـ", "").split(/[^\p{L}]+/u);
  return words.map(word => dayNames.get(word)).find(Boolean) ?? null;
}
const period = (value: string) => Number(/(?<!\d)([1-7])(?!\d)/.exec(value)?.[1] ?? 0);
const dayColumn = (value: string) => Number(/(?:period|الحصة).*?([1-7])|([1-7]).*(?:period|الحصة)/i.exec(value)?.slice(1).find(Boolean) ?? 0);
const fields = new Map(Object.entries({
  teacher: ["teacher", "teachername", "name", "اسم المعلم", "المعلم", "اسم الأستاذ", "اسم الاستاذ", "المعلم/ة"],
  subject: ["subject", "specialization", "التخصص", "المادة", "المادة/التخصص"],
  day: ["day", "dayofweek", "weekday", "اليوم"], period: ["period", "periodnumber", "رقم الحصة", "الحصة", "رقم الفترة"],
  status: ["status", "cellstatus", "الحالة", "نوع الحصة"],
  class: ["class", "section", "classname", "classnumber", "sectionnumber", "class/section", "الشعبة", "رقم الشعبة", "الفصل", "رقم الفصل", "الصف", "الصف/الشعبة"],
  notes: ["notes", "note", "ملاحظات", "ملاحظة"],
}).flatMap(([field, aliases]) => aliases.map(alias => [key(alias), field] as const)));
const statuses = new Map(Object.entries({
  TEACHING: "TEACHING", تدريس: "TEACHING", درس: "TEACHING",
  FREE: "FREE", فراغ: "FREE", حرة: "FREE", متاح: "FREE",
  DUTY: "DUTY", مناوبة: "DUTY", احتياط: "DUTY", ح: "DUTY",
  OTHER: "OTHER", أخرى: "OTHER", اخرى: "OTHER",
}));
function cellValue(raw: string, explicit: string, notes: string) {
  const reserve = /^ح\s*([1-5])$/.exec(raw)?.[1];
  const status = explicit ? statuses.get(explicit.toUpperCase()) : reserve || ["", "-", "—", "ــــ"].includes(raw)
    ? "FREE" : statuses.get(raw.toUpperCase()) ?? "TEACHING";
  if (!status) throw new TimetableError(400, `حالة الحصة غير معروفة: ${explicit}`);
  return { status, className: (status === "FREE" || (!explicit && status === "DUTY")) ? null : raw || null,
    notes: reserve && status === "FREE" ? [`RESERVE_PRIORITY:${reserve}`, notes].filter(Boolean).join(" ") : notes || null };
}
function csvRows(content: Uint8Array) {
  let decoded: string;
  try { decoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(content); }
  catch {
    // Cloudflare's TextDecoder only provides UTF-8 in some runtime versions.
    const high = "€پ‚ƒ„…†‡ˆ‰ٹ‹Œچژڈگ‘’“”•–—ک™ڑ›œ‌‍ں ،¢£¤¥¦§¨©ھ«¬\u00ad®¯°±²³´µ¶·¸¹؛»¼½¾؟ہءآأؤإئابةتثجحخدذرزسشصض×طظعغـفقكàلâمنهوçèéêëىيîïًٌٍَôُِ÷ّùْûü‎‏ے";
    const chunks: string[] = [];
    for (let offset = 0; offset < content.length; offset += 4096) {
      chunks.push(Array.from(content.subarray(offset, offset + 4096),
        byte => byte < 128 ? String.fromCharCode(byte) : high[byte - 128]).join(""));
    }
    decoded = chunks.join("");
  }
  const samples = decoded.slice(0, 8192).split(/\r?\n/, 5).map(line => line.replace(/"(?:[^"]|"")*"/g, ""));
  const score = (candidate: string) => Math.max(...samples.map(line => line.split(candidate).length));
  const delimiter = [",", ";", "\t"].sort((a, b) => score(b) - score(a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < decoded.length; index++) {
    const ch = decoded[index];
    if (ch === '"') {
      if (quoted && decoded[index + 1] === '"') {
        field += '"';
        index++;
      } else if (quoted || field.length === 0) {
        quoted = !quoted;
      } else {
        field += ch;
      }
    } else if (!quoted && (ch === delimiter || ch === "\n" || ch === "\r")) {
      row.push(clean(field));
      field = "";
      if (ch !== delimiter) {
        if (ch === "\r" && decoded[index + 1] === "\n") index++;
        rows.push(row);
        row = [];
      }
    } else {
      field += ch;
    }
  }
  if (quoted) throw new TimetableError(400, "ملف CSV يحتوي علامات اقتباس غير مكتملة");
  if (field || row.length) rows.push([...row, clean(field)]);
  return rows;
}

// OOXML uses either a single node or a repeated node at each level.
type Xml = string | number | Record<string, unknown>;
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function nodes(value: unknown): Xml[] {
  return value == null ? [] : Array.isArray(value) ? value : [value as Xml];
}
const parser = new XMLParser({
  removeNSPrefix: true, ignoreAttributes: false, parseTagValue: false, trimValues: false,
  processEntities: { enabled: true, maxEntitySize: 128, maxExpansionDepth: 2, maxTotalExpansions: 100000, maxExpandedLength: 16 * 1024 * 1024 },
});
function readXml(bytes: Uint8Array) {
  const xml = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new TimetableError(400, "ملف Office يحتوي تعريفات XML غير مدعومة");
  return record(parser.parse(xml));
}
function collectText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(collectText).join("");
  const element = record(value);
  const parts = ["#text", "p", "r", "t"].flatMap(part => nodes(element[part]));
  return parts.map(collectText).join("");
}
function xlsxRows(files: Record<string, Uint8Array>) {
  const read = (path: string) => files[path] ? readXml(files[path]) : {};
  const workbook = record(read("xl/workbook.xml").workbook);
  const rel = record(read("xl/_rels/workbook.xml.rels").Relationships);
  const shared = nodes(record(read("xl/sharedStrings.xml").sst).si).map(collectText);
  for (const sheet of nodes(record(workbook.sheets).sheet)) {
    const sheetId = record(sheet)["@_id"];
    const target = nodes(rel.Relationship).map(record).find(row => row["@_Id"] === sheetId)?.["@_Target"];
    if (typeof target !== "string") continue;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    if (!/^xl\/worksheets\/[^/]+\.xml$/.test(path)) continue;
    const xml = record(read(path).worksheet);
    const rows = nodes(record(xml.sheetData).row).map(row => {
      const output: string[] = [];
      for (const value of nodes(record(row).c).map(record)) {
        const letters = /^[A-Z]{1,3}/.exec(String(value["@_r"] ?? ""))?.[0];
        const column = letters ? [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 : output.length;
        if (column >= 128) continue;
        const type = value["@_t"];
        if (type === "e") continue;
        const raw = type === "s" ? shared[Number(value.v)] : type === "inlineStr" ? collectText(value.is) : value.v;
        output[column] = clean(raw);
      }
      return Array.from(output, value => value ?? "");
    });
    if (rows.some(row => row.some(Boolean))) return rows;
  }
  throw new TimetableError(400, "ملف Excel لا يحتوي جدولًا قابلاً للقراءة");
}
function docxCells(document: unknown) {
  const tables = nodes(record(record(document).body).tbl);
  for (const table of tables) {
    const rows = nodes(record(table).tr).map(row => {
      const spans: number[] = [];
      const values: string[] = [];
      for (const raw of nodes(record(row).tc)) {
        const cell = record(raw);
        const span = Number(record(record(cell.tcPr).gridSpan)["@_val"] ?? 1);
        if (!Number.isInteger(span) || span < 1 || values.length + span > 128) throw new TimetableError(400, "أعمدة جدول Word غير صالحة");
        spans.push(span);
        values.push(...Array<string>(span).fill(clean(collectText(cell.p))));
      }
      const width = nodes(record(record(table).tblGrid).gridCol).length;
      if (width > 128) throw new TimetableError(400, "أعمدة جدول Word أكثر من الحد المسموح");
      while (values.length < width) values.push("");
      return { spans, values };
    });
    const header = rows.findIndex(row => new Set(row.values.map(weekday).filter(Boolean)).size >= 4);
    if (header < 0) continue;
    let current: string | null = null;
    const days = rows[header].values.map(value => current = weekday(value) ?? current);
    const slotIndex = rows.findIndex((row, index) =>
      index > header && index <= header + 3 && row.values.filter((value, column) => column >= 3 && days[column] && period(value)).length >= 20);
    if (slotIndex < 0) continue;
    const slots = rows[slotIndex].values.flatMap((value, index) => (
      index >= 3 && days[index] && period(value) ? [{ index, day: days[index]!, period: period(value) }] : []
    ));
    let lastSubject = "";
    const cells: Cell[] = [];
    for (const { spans, values } of rows.slice(slotIndex + 1)) {
      const [teacher, load, subject] = values;
      if (spans.slice(0, 3).join(",") !== "1,1,1" || values.length < days.length || !teacher ||
          ["اسمالمعلم", "المشرفالعام", "الاشرافوالمناوبةاليومية"].includes(key(teacher))) continue;
      lastSubject = subject || lastSubject;
      for (const slot of slots) {
        const raw = values[slot.index] || "";
        appendCell(cells, { teacher, day: slot.day, period: slot.period, ...cellValue(raw, "", raw === "ح" ? "احتياط مسجل في الجدول" : ""),
          subject: lastSubject || null, declaredLoad: /^\d+$/.test(load) ? Number(load) : null });
      }
    }
    if (cells.length) return cells;
  }
  throw new TimetableError(400, "لم أجد جدول معلمين أسبوعيًا واضحًا في ملف Word");
}
function tabularCells(rows: string[][]) {
  for (let headerIndex = 0; headerIndex < Math.min(5, rows.length); headerIndex++) {
    const header = rows[headerIndex];
    const columns = new Map(header.flatMap((value, index) => {
      const field = fields.get(key(value));
      return field ? [[field, index] as const] : [];
    }));
    if (!columns.has("teacher")) continue;
    const slots: { column: number; day: string | null; period: number }[] = [];
    let inherited: string | null = null;
    let merged = false;
    const next = rows[headerIndex + 1] ?? [];
    for (let column = 0; column < Math.max(header.length, next.length); column++) {
      const value = header[column] ?? "";
      const fixedDay = weekday(value);
      inherited = fixedDay ?? inherited;
      const slot = period(value);
      if (fixedDay && slot) {
        slots.push({ column, day: fixedDay, period: slot });
      } else if (inherited && !fields.has(key(value)) && period(next[column] ?? "") && (fixedDay || !value)) {
        slots.push({ column, day: inherited, period: period(next[column] ?? "") });
        merged = true;
      }
    }
    if (!slots.length && columns.has("day")) header.forEach((value, column) => {
      if (dayColumn(value)) slots.push({ column, day: null, period: dayColumn(value) });
    });
    if (!slots.length && !(columns.has("day") && columns.has("period"))) continue;
    const cells: Cell[] = [];
    let lastSubject = "";
    for (let rowIndex = headerIndex + (merged ? 2 : 1); rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];
      const get = (field: string) => row[columns.get(field) ?? -1] ?? "";
      const teacher = get("teacher");
      if (!teacher) continue;
      lastSubject = get("subject") || lastSubject;
      const byDay = weekday(get("day"));
      const rowSlots = slots.length ? slots : [{
        column: columns.get("class") ?? -1, day: byDay, period: period(get("period")),
      }];
      for (const slot of rowSlots) {
        const day = slot.day ?? byDay;
        if (!day || !slot.period) throw new TimetableError(400, `تعذر تحديد اليوم أو الحصة في الصف ${rowIndex + 1}`);
        appendCell(cells, { teacher, day, period: slot.period, subject: lastSubject || null, declaredLoad: null,
          ...cellValue(row[slot.column] ?? "", get("status"), get("notes")) });
      }
    }
    return { cells, layout: slots.length ? "wide" : "long" };
  }
  throw new TimetableError(400, "لم أتعرف على عناوين الجدول؛ استخدم قالب الاستيراد أو جدول المعلمين الأسبوعي");
}
export function parseTimetable(file: string, bytes: Uint8Array) {
  const suffix = file.toLowerCase().split(".").at(-1);
  if (suffix === "csv") return tabularCells(csvRows(bytes));
  if (!["docx", "xlsx", "xlsm"].includes(suffix ?? "")) {
    throw new TimetableError(400, "الصيغ المدعومة هي Word DOCX وCSV وExcel XLSX");
  }
  try {
    let expanded = 0;
    const files = unzipSync(bytes, {
      filter(entry) {
        const include = suffix === "docx" ? entry.name === "word/document.xml" :
          /^(?:xl\/(?:workbook|sharedStrings|worksheets\/[^/]+)\.xml|xl\/_rels\/workbook\.xml\.rels)$/.test(entry.name);
        if (include) expanded += entry.originalSize;
        if (expanded > 16 * 1024 * 1024) throw new TimetableError(413, "ملف الجدول أكبر من الحد بعد فك الضغط");
        return include;
      },
    });
    if (suffix === "docx") {
      if (!files["word/document.xml"]) throw new TimetableError(400, "ملف Word لا يحتوي مستندًا صالحًا");
      return { cells: docxCells(readXml(files["word/document.xml"]).document), layout: "teacher-weekly-docx" };
    }
    return tabularCells(xlsxRows(files));
  } catch (error) {
    if (error instanceof TimetableError) throw error;
    throw new TimetableError(400, "تعذر قراءة الملف؛ تأكد أنه ملف Word أو Excel صالح");
  }
}
