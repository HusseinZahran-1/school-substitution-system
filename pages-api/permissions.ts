const school = "متابعة المدرسة";
const directory = "المعلمون والجدول";
const coverage = "الغياب والاحتياط";
const reports = "التقارير والإعدادات";

export const catalog = [
  ["dashboard.view", school, "عرض لوحة اليوم", "إحصاءات المدرسة والتكليفات وحمولة المعلمين."],
  ["assistant.use", school, "استخدام المساعد المدرسي", "فتح المساعد عند عودة الخدمة."],
  ["directory.view", directory, "عرض المعلمين والمواد والشعب", "قراءة دليل المدرسة."],
  ["directory.edit", directory, "إدارة المعلمين والمواد والشعب", "إضافة البيانات وتعديل المعلمين وإيقافهم."],
  ["schedule.view", directory, "عرض جدول المدرسة", "عرض وطباعة حصص جميع المعلمين."],
  ["schedule.edit", directory, "تعديل الحصص", "إضافة حصص الجدول وتعديلها وحذفها."],
  ["schedule.import", directory, "استيراد الجدول", "استيراد ملف وإدارة الجدول الحالي."],
  ["absences.manage", coverage, "تسجيل الغياب", "قراءة الغياب وتسجيله للحصص المتأثرة."],
  ["substitutions.view", coverage, "عرض تكليفات المدرسة", "الاطلاع على سجل الاحتياط لكل المعلمين."],
  ["substitutions.manage", coverage, "إدارة التكليفات", "اقتراح البدلاء وإسناد الحصص وتأكيدها وإنهاؤها وإلغاؤها."],
  ["reports.view", reports, "عرض وطباعة التقارير", "تقارير الاحتياط اليومية لجميع المعلمين."],
  ["audit.view", reports, "عرض سجل التدقيق", "قراءة الإجراءات المنفذة وأسماء منفذيها."],
  ["settings.manage", reports, "تعديل هوية المدرسة", "تغيير اسم المدرسة وشعار الطباعة."],
].map(([key, group, label, description]) => ({ key, group, label, description }));

export const permissions = catalog.map(item => item.key).sort();
export const dependencies: Record<string, string[]> = {
  "directory.edit": ["directory.view"],
  "schedule.view": ["directory.view"],
  "schedule.edit": ["schedule.view"],
  "schedule.import": ["directory.edit", "schedule.edit"],
  "absences.manage": ["schedule.view", "substitutions.view"],
  "substitutions.manage": ["schedule.view", "substitutions.view"],
};
export function expand(keys: string[]) {
  const result = new Set(keys.filter(key => permissions.includes(key)));
  for (const key of result) {
    for (const dependency of dependencies[key] ?? []) result.add(dependency);
  }
  return [...result].sort();
}
export const builtins = [
  { key: "TEACHER", name: "معلم", permissions: ["assistant.use"] },
  { key: "COORDINATOR", name: "منسق", permissions: expand([
    "dashboard.view", "assistant.use", "schedule.view", "absences.manage",
    "substitutions.manage", "reports.view", "audit.view",
  ]) },
];
export function access(role: string, customName?: string | null, customPermissions?: string[]) {
  if (role === "MANAGER") return { role, role_name: "مدير المدرسة", permissions };
  if (role === "CUSTOM") return {
    role, role_name: customName || "دور غير متاح", permissions: expand(customPermissions ?? []),
  };
  const builtin = builtins.find(item => item.key === role);
  return { role, role_name: builtin?.name ?? "معلم", permissions: builtin?.permissions ?? [] };
}
