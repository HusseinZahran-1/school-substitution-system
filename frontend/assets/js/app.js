const API=(window.APP_CONFIG?.apiBaseUrl||'').replace(/\/+$/,'')+'/api';let teachers=[],allTeachers=[],subjects=[],classes=[],selectedDay='SUNDAY',schoolSettings={school_name:'المدرسة',school_logo_url:null};let registrationAvailable=false,registrationEmailReady=false,authMode='login',currentRole='MANAGER',pendingStaffInvite='';
const days={SUNDAY:'الأحد',MONDAY:'الإثنين',TUESDAY:'الثلاثاء',WEDNESDAY:'الأربعاء',THURSDAY:'الخميس'};const statusLabel={TEACHING:'تدريس',FREE:'فراغ',DUTY:'مناوبة',OTHER:'أخرى',SUGGESTED:'بانتظار الاختيار',ASSIGNED:'مكلف',CONFIRMED:'مؤكد',COMPLETED:'مكتمل',CANCELLED:'ملغى'};
let assistantHasTeacherProfile=false,assistantConversation=[];
async function req(path,opts={}){const r=await fetch(API+path,{credentials:'include',...opts});let data=null;try{data=await r.json()}catch{}if(r.status===401){showAuth(registrationAvailable);throw Error(typeof data?.detail==='string'?data.detail:'سجل الدخول للمتابعة')}if(!r.ok)throw Error(typeof data?.detail==='string'?data.detail:(data?.detail?.message||JSON.stringify(data?.detail)||'تعذر تنفيذ العملية'));return data}
const toast = document.querySelector('#notice');
const toastMessage = document.querySelector('#notice-message');
const toastAction = document.querySelector('#notice-action');
let toastTimer;
function closeToast() {
  clearTimeout(toastTimer);
  if (toast.contains(document.activeElement)) document.querySelector('#main-content').focus({ preventScroll: true });
  toast.hidden = true;
  toastAction.onclick = null;
}
document.querySelector('#notice-close').addEventListener('click', closeToast);
function notify(message, error = false, action = null) {
  closeToast();
  if (document.querySelector('#app-shell').classList.contains('hidden') && !document.querySelector('#auth-screen').classList.contains('hidden')) {
    if (error) {
      const feedback = document.querySelector('#auth-error');
      feedback.textContent = message;
      feedback.className = 'notice error';
    }
    return;
  }
  toast.classList.toggle('error', error);
  toastMessage.setAttribute('role', error ? 'alert' : 'status');
  toastAction.hidden = !action;
  if (action) toastAction.onclick = () => { closeToast(); action(); };
  toast.hidden = false;
  toastMessage.textContent = message;
  if (!action) toastTimer = setTimeout(closeToast, error ? 8500 : 5500);
}
const contentRequests = new WeakMap();
function beginContentLoad(target, label) {
  const request = {};
  contentRequests.set(target, request);
  target.setAttribute('aria-busy', 'true');
  if (!target.firstElementChild) target.innerHTML = loadingMarkup(label);
  return () => contentRequests.get(target) === request;
}
function loadingMarkup(label='جارٍ تحميل البيانات'){return `<div class="loading-state" role="status"><span class="loading-mark" aria-hidden="true"></span><span>${label}</span></div>`}
function retryMarkup(message,retry){return `<div class="load-error"><strong>تعذر تحميل البيانات</strong><p>${esc(message)}</p><button type="button" class="button secondary" data-retry>إعادة المحاولة</button></div>`}
function setLoadError(selector,error,retry){const target=document.querySelector(selector);target.innerHTML=retryMarkup(error.message||'حدث خطأ غير متوقع',retry);target.querySelector('[data-retry]').onclick=retry;target.setAttribute('aria-busy','false')}
function esc(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function view(name){if(!canView(name))return notify("ليس لديك صلاحية لعرض هذه الصفحة",true);const changed=document.querySelector('.view.active')?.id!=='view-'+name;if(changed)closeToast();document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+name));document.querySelectorAll('.nav').forEach(x=>{const active=x.dataset.view===name;x.classList.toggle('active',active);if(active)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});updatePageChrome(name,changed);if(name==='dashboard')loadDashboard();if(name==='schedule')loadSchedule();if(name==='substitutions')loadAssignments();if(name==='teachers')loadTeachers();if(name==='reports')loadReport();if(name==='settings')loadSchoolSettings();if(name==='audit')loadAudit();if(name==='roles')loadRoles();if(name==='staff')loadStaff();if(name==='my-work')loadMyWork()}
document.querySelectorAll('.nav,[data-open]').forEach(x=>x.addEventListener('click',()=>view(x.dataset.view||x.dataset.open)));
async function refreshBase(){[allTeachers,subjects,classes]=await Promise.all([req('/teachers'),req('/subjects'),req('/classes')]);teachers=allTeachers.filter(x=>x.is_active);fillOptions()}
function renderPeriodOptions(){const root=document.querySelector('#period-checkboxes');const previous=new Map([...root.querySelectorAll('.period-row')].map(row=>[row.dataset.period,{checked:row.querySelector('input[type=checkbox]').checked,classId:row.querySelector('select').value}]));root.innerHTML=Array.from({length:7},(_,i)=>{const period=String(i+1),state=previous.get(period)||{};return `<div class="period-row" data-period="${period}"><label class="period-check"><input type="checkbox" value="${period}" ${state.checked?'checked':''}> الحصة ${period}</label><label class="period-class-label" ${state.checked?'':'hidden'}>الشعبة<select aria-label="شعبة الحصة ${period}"><option value="">حسب الجدول تلقائيًا</option>${classes.map(c=>`<option value="${c.id}" ${String(c.id)===state.classId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label></div>`}).join('');root.querySelectorAll('.period-row input[type=checkbox]').forEach(check=>check.addEventListener('change',()=>{check.closest('.period-row').querySelector('.period-class-label').hidden=!check.checked}))}
function fillOptions(){const options=(items,first='')=>first+items.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');const absence=document.querySelector('#absence-teacher');const previous=absence.value;absence.innerHTML=teachers.length?options(teachers,'<option value="">اختر المعلم الغائب</option>'):'<option value="">لا يوجد معلمون نشطون</option>';if(previous&&teachers.some(x=>String(x.id)===previous))absence.value=previous;absence.disabled=teachers.length===0;const hint=document.querySelector('#absence-teacher-hint');hint.textContent=teachers.length?`القائمة محدثة · ${teachers.length} معلم نشط`:'ما في معلمين بالقائمة. استورد ملف الجدول من صفحة الجدول الأسبوعي أو فعّل معلمًا من صفحة المعلمين.';hint.classList.toggle('empty-state',teachers.length===0);document.querySelector('#cell-teacher').innerHTML=options(teachers);document.querySelector('#teacher-subject').innerHTML=options(subjects,'<option value="">اختر التخصص</option>');document.querySelector('#cell-subject').innerHTML=options(subjects,'<option value="">—</option>');document.querySelector('#cell-class').innerHTML=options(classes,'<option value="">—</option>');document.querySelector('#cell-period').innerHTML=Array.from({length:7},(_,i)=>`<option value="${i+1}">الحصة ${i+1}</option>`).join('');renderPeriodOptions()}
function renderCoverageQueue(rows) {
  const pending = rows.filter(row => row.status === 'SUGGESTED');
  const root = document.querySelector('#coverage-queue');
  document.querySelector('#coverage-queue-summary').textContent = pending.length ? 'بانتظار الإسناد: ' + pending.length : '';
  if (!pending.length) {
    root.innerHTML = '<div class="queue-empty">' + uiIcon('check') + '<p>لا توجد حصص بانتظار الإسناد اليوم.</p></div>';
    return;
  }
  const review = can('substitutions.manage') && canView('substitutions');
  root.innerHTML = '<ul class="queue-list">' + pending.map(row => `
    <li class="queue-item">
      <span class="queue-period">حصة <strong>${esc(row.period_number)}</strong></span>
      <div><strong>${esc(row.absent_teacher?.name || 'معلم')}</strong><p class="muted">الشعبة ${esc(row.school_class?.name || '—')}</p></div>
      ${review ? `<button type="button" class="button secondary" data-action="queue-review" data-assignment-id="${row.id}" data-teacher-id="${row.absent_teacher_id}" data-period="${row.period_number}" data-date="${esc(row.date)}" data-class-id="${row.class_id || ''}">عرض المرشحين</button>` : '<span class="status-pill suggested">بانتظار الإسناد</span>'}
    </li>`).join('') + '</ul>';
}
async function loadDashboard() {
  if (!can('dashboard.view')) return;
  const readiness = document.querySelector('#dashboard-readiness');
  const queue = document.querySelector('#coverage-queue');
  const latest = beginContentLoad(readiness, 'جارٍ قراءة جاهزية الجدول');
  beginContentLoad(queue, 'جارٍ تحميل الحصص التي تحتاج بديلًا');
  try {
    const [today, overview] = await Promise.all([req('/dashboard/today'), req('/dashboard/overview')]);
    if (!latest()) return;
    renderCoverageQueue(today.assignments || []);
    renderReadiness(overview);
    queue.setAttribute('aria-busy', 'false');
    readiness.setAttribute('aria-busy', 'false');
    const stats = [
      ['المعلمون الغائبون', today.total_absent_teachers, 'absent'],
      ['الحصص المتأثرة', today.affected_periods, 'calendar'],
      ['تم إسنادها', today.assigned, 'check'],
      ['بانتظار الإسناد', today.pending, 'clock'],
    ];
    document.querySelector('#stats').innerHTML = stats.map(([label, count, icon]) =>
      `<div class="stat"><span>${label}</span><strong>${esc(count)}</strong><i class="stat-icon" aria-hidden="true">${uiIcon(icon)}</i></div>`
    ).join('');
    document.querySelector('#today-list').innerHTML = table(today.assignments);
    const workload = document.querySelector('#workload');
    const highest = Math.max(1, ...today.workload.map(row => row.assignments));
    workload.innerHTML = today.workload.length ? today.workload.map(row =>
      `<div class="bar-row"><span>${esc(row.teacher)}</span><div class="bar"><i style="width:${Math.max(5, row.assignments / highest * 100)}%"></i></div><b>${row.assignments}</b></div>`
    ).join('') : '<div class="empty">لا توجد تكليفات اليوم</div>';
  } catch (error) {
    if (!latest()) return;
    document.querySelector('#coverage-queue-summary').textContent = '';
    setLoadError('#coverage-queue', error, loadDashboard);
    readiness.setAttribute('aria-busy', 'false');
    readiness.textContent = '';
  }
}
function renderReadiness(o){const ready=o.expected_slots>0&&o.missing_slots===0;const empty=o.active_teachers===0;const percent=Math.min(100,o.completion_percent);const title=ready?'الجدول الأسبوعي مكتمل':empty?'ابدأ بتحميل جدول المدرسة':'بقيت خانات تحتاج مراجعة';const detail=ready?'النظام جاهز لاقتراح معلم بديل من الفترات الحرة.':empty?'استورد ملف Excel أو CSV لإضافة المعلمين والحصص تلقائيًا.':`أُدخل ${o.configured_slots} من ${o.expected_slots} خانة متوقعة؛ أكمل الناقص حتى تكون اقتراحات الاحتياط أدق.`;const button=empty?'استيراد الجدول':'مراجعة الجدول';document.querySelector('#dashboard-readiness').innerHTML=`<div class="readiness-top"><div><p class="eyebrow">جاهزية بيانات المدرسة</p><h2>${title}</h2><p class="muted">${detail}</p></div><span class="status-pill ${ready?'ready':empty?'suggested':'busy'}">${ready?'جاهز':empty?'يحتاج إعداد':'قيد الإكمال'}</span></div><div class="readiness-progress" role="progressbar" aria-label="اكتمال الجدول" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div><div class="readiness-footer"><div class="readiness-counts"><span><b>${o.active_teachers}</b> معلم</span><span><b>${o.classes}</b> شعبة</span><span><b>${o.subjects}</b> تخصص</span><span><b>${o.free_slots}</b> فترة فراغ</span></div><button class="button ${ready?'secondary':'primary'}" data-open-import>${button}</button></div>`}
document.querySelector('#dashboard-readiness').onclick=e=>{if(!e.target.closest('[data-open-import]'))return;view('schedule');const box=document.querySelector('#import-box');if(box){box.open=true;box.scrollIntoView({behavior:'smooth',block:'center'})}};
function table(rows){if(!rows?.length)return '<div class="empty">لا توجد سجلات بعد</div>';return `<div class="table-wrap"><table><thead><tr><th>الحصة</th><th>الفصل</th><th>المعلم الغائب</th><th>المعلم المكلف</th><th>الحالة</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${x.period_number}</td><td>${esc(x.school_class?.name||'—')}</td><td>${esc(x.absent_teacher?.name||'—')}</td><td>${esc(x.substitute_teacher?.name||'—')}</td><td><span class="status-pill ${x.status.toLowerCase()}">${statusLabel[x.status]||x.status}</span></td></tr>`).join('')}</tbody></table></div>`}
async function loadSchedule(){selectedDay=document.querySelector('#schedule-day').value;const target=document.querySelector('#schedule-table');const latest=beginContentLoad(target,'جارٍ تحميل جدول اليوم');try{const entries=await req('/schedule?day='+selectedDay);const staff=allTeachers.length?allTeachers:await req('/teachers');if(!latest())return;const lookup=new Map(entries.map(e=>[`${e.teacher_id}-${e.period_number}`,e]));const byTeacher=new Map();entries.forEach(e=>{if(!byTeacher.has(e.teacher_id))byTeacher.set(e.teacher_id,[]);byTeacher.get(e.teacher_id).push(e)});target.innerHTML=`<table><thead><tr><th>المعلم</th>${Array.from({length:7},(_,i)=>`<th>الحصة ${i+1}</th>`).join('')}</tr></thead><tbody>${staff.filter(x=>x.is_active).map(t=>{const own=byTeacher.get(t.id)||[];const states=[...new Set(own.flatMap(e=>[e.status,...(reserveRank(e)?['RESERVE']:[])]))].join(' ');const classNames=own.map(e=>e.school_class?.name||'').join(' ');return `<tr data-teacher-name="${esc(t.name)}" data-class-names="${esc(classNames)}" data-statuses="${states}" data-entry-count="${own.length}"><th>${esc(t.name)}</th>${Array.from({length:7},(_,i)=>{const c=lookup.get(`${t.id}-${i+1}`);const reservePriority=reserveRank(c);const text=c?`${reservePriority?`احتياط ح${reservePriority}`:statusLabel[c.status]}${c.school_class?.name?` · ${c.school_class.name}`:''}${c.subject?.name?` · ${c.subject.name}`:''}`:'غير مدخل';return `<td><button class="cell-edit" aria-label="تعديل حصة ${i+1} للمعلم ${esc(t.name)}" data-cell="${c?.id||''}" data-teacher="${t.id}" data-period="${i+1}"><span class="status-pill ${c?.status==='FREE'?'free':c?.status==='DUTY'?'duty':c?'busy':''}"><strong>${esc(c?.school_class?.name|| (reservePriority?`احتياط ح${reservePriority}`:statusLabel[c?.status]||'غير مدخل'))}</strong><small>${esc(c?.subject?.name|| (c?.status==='FREE'?(reservePriority?'أولوية الاحتياط':'متاح للتكليف'):c?'غير متاح للتكليف':'لم تُسجل حصة'))}</small></span></button></td>`}).join('')}</tr>`}).join('')}</tbody></table>`;target.setAttribute('aria-busy','false');document.querySelectorAll('#schedule-table [data-cell]').forEach(b=>b.onclick=()=>editCell(b,lookup));filterScheduleRows()}catch(e){if(!latest())return;setLoadError('#schedule-table',e,loadSchedule);notify(e.message,true)}}
function reserveRank(entry){return Number(/^RESERVE_PRIORITY:(\d+)\b/.exec(entry?.notes||'')?.[1]||0)}
function filterScheduleRows(){const query=document.querySelector('#schedule-search').value.trim().toLocaleLowerCase('ar');const status=document.querySelector('#schedule-status').value;const rows=[...document.querySelectorAll('#schedule-table tbody tr')];let shown=0;rows.forEach(row=>{const name=row.dataset.teacherName.toLocaleLowerCase('ar');const states=row.dataset.statuses.split(' ');const matchesName=name.includes(query)||(row.dataset.classNames||'').toLocaleLowerCase('ar').includes(query);const matchesStatus=status==='ALL'||(status==='MISSING'?Number(row.dataset.entryCount)<7:states.includes(status));row.hidden=!(matchesName&&matchesStatus);if(!row.hidden)shown++});document.querySelector('#schedule-count').textContent=`عرض ${shown} من ${rows.length} معلم`}
document.querySelector('#schedule-search').oninput=filterScheduleRows;document.querySelector('#schedule-status').onchange=filterScheduleRows;
function editCell(btn,lookup){if(!can("schedule.edit"))return;const id=btn.dataset.cell;const item=id?[...lookup.values()].find(x=>String(x.id)===id):null;document.querySelector('#cell-id').value=id;document.querySelector('#cell-teacher').value=item?.teacher_id||btn.dataset.teacher;document.querySelector('#cell-day').value=item?.day_of_week||selectedDay;document.querySelector('#cell-period').value=item?.period_number||btn.dataset.period;document.querySelector('#cell-status').value=item?.status||'FREE';document.querySelector('#cell-class').value=item?.class_id||'';document.querySelector('#cell-subject').value=item?.subject_id||'';document.querySelector('#delete-cell').style.display=id?'':'none';document.querySelector('#cell-dialog').showModal()}
document.querySelector('#schedule-day').onchange=loadSchedule;document.querySelector('#add-cell').onclick=()=>editCell({dataset:{cell:'',teacher:teachers[0]?.id||'',period:'1'}},new Map());
document.querySelector('#cell-form').onsubmit=async e=>{e.preventDefault();const id=document.querySelector('#cell-id').value;const body={teacher_id:+document.querySelector('#cell-teacher').value,day_of_week:document.querySelector('#cell-day').value,period_number:+document.querySelector('#cell-period').value,status:document.querySelector('#cell-status').value,class_id:+document.querySelector('#cell-class').value||null,subject_id:+document.querySelector('#cell-subject').value||null};try{await req('/schedule'+(id?'/'+id:''),{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});document.querySelector('#cell-dialog').close();loadSchedule();notify('تم حفظ خلية الجدول')}catch(e){notify(e.message,true)}};
document.querySelector('#delete-cell').onclick=async()=>{const id=document.querySelector('#cell-id').value;if(!id)return;try{await req('/schedule/'+id,{method:'DELETE'});document.querySelector('#cell-dialog').close();loadSchedule();notify('تم مسح الخلية')}catch(e){notify(e.message,true)}};
document.querySelector('#absence-date').value=new Date().toISOString().slice(0,10);document.querySelector('#report-date').value=new Date().toISOString().slice(0,10);
function dayForDate(value){const d=new Date(`${value}T12:00:00`);return ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'][d.getDay()]}
let absenceSelection = 0;
const absenceTeacher = document.querySelector('#absence-teacher');
const absenceDate = document.querySelector('#absence-date');
const absencePeriods = document.querySelector('#period-checkboxes');
const absencePeriodStatus = document.querySelector('#absence-period-status');
const absenceSubmit = document.querySelector('#absence-form button[type=submit]');

function setPeriodStatus(message, pending = false) {
  absencePeriodStatus.hidden = !message;
  absencePeriodStatus.textContent = message;
  absencePeriods.setAttribute('aria-busy', String(pending));
  absencePeriods.inert = pending;
  absenceSubmit.disabled = pending;
}
function setPeriod(row, checked, classId = '') {
  row.querySelector('input[type=checkbox]').checked = checked;
  row.querySelector('.period-class-label').hidden = !checked;
  row.querySelector('select').value = classId;
}
async function autoSelectTeacherPeriods() {
  const request = ++absenceSelection;
  const teacherId = Number(absenceTeacher.value);
  const date = absenceDate.value;
  const rows = [...absencePeriods.querySelectorAll('.period-row')];
  for (const row of rows) setPeriod(row, false);
  if (!teacherId || !date) return setPeriodStatus('');
  const day = dayForDate(date);
  if (!days[day]) return setPeriodStatus('الجمعة والسبت خارج أيام الدوام المدرسي.');

  setPeriodStatus('جارٍ قراءة حصص المعلم…', true);
  try {
    const entries = await req('/schedule?' + new URLSearchParams({ day, teacher_id: teacherId }));
    if (request !== absenceSelection) return;
    const lessons = entries.filter(entry => entry.teacher_id === teacherId && entry.status === 'TEACHING');
    for (const lesson of lessons) {
      const row = absencePeriods.querySelector('[data-period="' + lesson.period_number + '"]');
      if (row) setPeriod(row, true, lesson.class_id ? String(lesson.class_id) : '');
    }
    setPeriodStatus(lessons.length ? 'تم تحديد حصص التدريس من الجدول. تقدر تعدّلها هنا.' : 'لا توجد حصص تدريس مسجلة لهذا اليوم. حدّد الحصص والشُعب يدويًا.');
  } catch (error) {
    if (request === absenceSelection) setPeriodStatus(error.message || 'تعذر قراءة جدول المعلم.');
  }
}
absenceTeacher.addEventListener('change', autoSelectTeacherPeriods);
absenceDate.addEventListener('change', autoSelectTeacherPeriods);
function goToRecommendations() {
  const root = document.querySelector('#recommendations');
  if (!root.firstElementChild || !root.closest('.view.active')) return;
  root.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  root.focus({ preventScroll: true });
}
function showWorkflowStep(step) {
  document.querySelectorAll('[data-workflow-step]').forEach(item => {
    const current = Number(item.dataset.workflowStep) === step;
    item.classList.toggle('active', current);
    if (current) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
}
document.querySelector('#absence-form').onsubmit=async e=>{e.preventDefault();const periods=[...document.querySelectorAll('#period-checkboxes .period-row')].filter(row=>row.querySelector('input[type=checkbox]').checked).map(row=>({period_number:+row.dataset.period,class_id:Number(row.querySelector('select').value)||null}));if(!periods.length)return notify('حدد حصة واحدة على الأقل',true);const payload={teacher_id:+document.querySelector('#absence-teacher').value,date:document.querySelector('#absence-date').value,reason:document.querySelector('#absence-reason').value||null,periods};try{const result=await req('/absences',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});renderRecommendations(result);setPeriodStatus('');document.querySelectorAll('#period-checkboxes .period-row').forEach(row=>{row.querySelector('input[type=checkbox]').checked=false;row.querySelector('.period-class-label').hidden=true;row.querySelector('select').value=''});loadAssignments();notify(can('substitutions.manage')?'تم تسجيل الغياب. راجع المرشحين واختر المعلم المناسب.':'تم تسجيل الغياب وأضيفت الحصص إلى سجل التكليفات.',false,can('substitutions.manage')?goToRecommendations:null)}catch(e){notify(e.message,true)}};
function renderRecommendations(result){if(!can("substitutions.manage"))return;const root=document.querySelector('#recommendations');root.innerHTML=result.periods.map(p=>`<div class="panel recommendation-panel" data-assignment-id="${p.assignment_id}"><h2>الحصة ${p.period} · الفصل ${esc(p.class||'—')} ${p.subject?`· ${esc(p.subject)}`:''}</h2><p>المعلم الغائب: <strong>${esc(result.absent_teacher.name)}</strong> · ${days[result.day]} ${esc(result.date)}</p><div class="assignment-fields form-grid"><label>موقع انتظار المعلم البديل<input data-waiting-location maxlength="160" placeholder="مثال: غرفة المعلمين"></label><label>ملاحظات<textarea data-assignment-notes rows="2" placeholder="ملاحظات إضافية (اختياري)"></textarea></label></div>${p.candidates.length?`<div class="candidate-list">${p.candidates.map((c,i)=>`<div class="candidate ${i===0?'best':''}"><div class="rank">${i+1}</div><div><h3>${esc(c.name)} ${i===0?'<span class="status-pill">مقترح</span>':''}</h3><p>${esc(c.specialization||'بدون تخصص مسجل')} · احتياطات اليوم: ${c.daily_assignments} · الإجمالي: ${c.historical_assignments}</p><ul>${c.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div><button class="button ${i===0?'primary':'secondary'}" data-action="assign" data-assignment-id="${p.assignment_id}" data-teacher-id="${c.id}">تأكيد التكليف</button></div>`).join('')}</div>`:'<div class="notice error">لا يوجد معلم متاح. تحقق من إدخال الجدول وتحديد فترات الفراغ.</div>'}</div>`).join('');showWorkflowStep(2)}
async function assign(id,teacher){const panel=document.querySelector(`#recommendations [data-assignment-id="${id}"]`);const location=panel?.querySelector('[data-waiting-location]').value.trim()||null,notes=panel?.querySelector('[data-assignment-notes]').value.trim()||null;try{await req(`/substitutions/${id}/assign`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({substitute_teacher_id:teacher,waiting_location:location,notes})});const candidate=allTeachers.find(x=>x.id===teacher)||teachers.find(x=>x.id===teacher);if(panel){panel.querySelector('.candidate-list')?.remove();panel.querySelector('.assignment-fields')?.remove();const success=document.createElement('div');success.className='assignment-success';success.innerHTML=`<strong>تم التكليف: ${esc(candidate?.name||'المعلم المحدد')}</strong><p>موقع الانتظار: ${esc(location||'—')}</p><p>ملاحظات: ${esc(notes||'—')}</p>`;panel.append(success);if(!document.querySelector('#recommendations .candidate-list'))showWorkflowStep(3)}notify('تم تسجيل التكليف لهذه الحصة');loadAssignments();loadDashboard()}catch(e){notify(e.message,true)}}
async function loadAssignments(){const target=document.querySelector('#assignment-list');const latest=beginContentLoad(target,'جارٍ تحميل سجل التكليفات');try{const rows=await req('/substitutions?on_date='+document.querySelector('#absence-date').value);if(!latest())return;target.innerHTML=assignmentTable(rows);target.setAttribute('aria-busy','false')}catch(e){if(!latest())return;setLoadError('#assignment-list',e,loadAssignments);notify(e.message,true)}}
function assignmentTable(rows){if(!rows?.length)return '<div class="empty">لا توجد سجلات بعد</div>';return `<div class="table-wrap"><table><thead><tr><th>الحصة</th><th>الفصل</th><th>الغائب</th><th>المكلف</th><th>موقع الانتظار</th><th>ملاحظات</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${x.period_number}</td><td>${esc(x.school_class?.name||'—')}</td><td>${esc(x.absent_teacher?.name||'—')}</td><td>${esc(x.substitute_teacher?.name||'—')}</td><td>${esc(x.waiting_location||'—')}</td><td>${esc(x.notes||'—')}</td><td><span class="status-pill ${x.status.toLowerCase()}">${statusLabel[x.status]||x.status}</span></td><td>${x.status==='SUGGESTED'?`<button class="button secondary" data-action="review" data-assignment-id="${x.id}" data-teacher-id="${x.absent_teacher_id}" data-date="${esc(x.date)}" data-period="${x.period_number}" data-class-id="${x.class_id||''}">عرض المرشحين</button>`:x.status==='ASSIGNED'?`<button class="button secondary" data-action="confirm" data-assignment-id="${x.id}">تأكيد</button> <button class="button secondary" data-action="complete" data-assignment-id="${x.id}">إنهاء</button> <button class="text-button" data-action="cancel" data-assignment-id="${x.id}">إلغاء</button>`:x.status==='CONFIRMED'?`<button class="button secondary" data-action="complete" data-assignment-id="${x.id}">إنهاء</button> <button class="text-button" data-action="cancel" data-assignment-id="${x.id}">إلغاء</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`}
async function reviewCandidates(id,teacherId,date,period,classId,reveal=false){try{const q=await req('/substitutions/suggest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({teacher_id:teacherId,date,period_number:period,class_id:classId})});renderRecommendations({absent_teacher:q.absent_teacher,date:q.date,day:q.day,periods:[{assignment_id:id,period:q.period,class:q.class,candidates:q.candidates}]});if(reveal)goToRecommendations();else notify('تم تجهيز المرشحين لهذه الحصة',false,goToRecommendations)}catch(e){notify(e.message,true)}}
async function statusAction(id,action){try{await req(`/substitutions/${id}/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})});notify(action==='cancel'?'تم إلغاء التكليف':action==='complete'?'تم إنهاء التكليف':'تم تأكيد التكليف');loadAssignments();loadDashboard()}catch(e){notify(e.message,true)}}
function renderTeacherList(){document.querySelector('#teacher-list').innerHTML=allTeachers.length?`<div class="table-wrap"><table><thead><tr><th>المعلم</th><th>التخصصات</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${allTeachers.map(t=>`<tr><td>${esc(t.name)}</td><td>${esc(t.subjects.map(s=>s.name).join('، ')||'—')}</td><td><span class="status-pill">${t.is_active?'نشط':'غير نشط'}</span></td><td><button class="button secondary" data-action="toggle-teacher" data-teacher-id="${t.id}">${t.is_active?'إيقاف':'تفعيل'}</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا يوجد معلمون بعد؛ استورد جدول المدرسة لإضافتهم تلقائيًا.</div>'}
async function loadTeachers(refresh=true){const target=document.querySelector('#teacher-list');if(refresh){target.setAttribute('aria-busy','true');target.innerHTML=loadingMarkup('جارٍ تحميل بيانات المعلمين')}try{if(refresh)await refreshBase();renderTeacherList();target.setAttribute('aria-busy','false')}catch(e){setLoadError('#teacher-list',e,()=>loadTeachers(true));notify(e.message,true)}}
async function toggleTeacher(id){const t=allTeachers.find(x=>x.id===id);if(!t)return;try{await req('/teachers/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:t.name,subject_ids:t.subjects.map(s=>s.id),is_active:!t.is_active})});await loadTeachers();notify(t.is_active?'تم إيقاف المعلم':'تم تفعيل المعلم')}catch(e){notify(e.message,true)}}
document.querySelector('#teacher-form').onsubmit=async e=>{e.preventDefault();try{await req('/teachers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:document.querySelector('#teacher-name').value,subject_ids:[+document.querySelector('#teacher-subject').value]})});e.target.reset();await loadTeachers();notify('تمت إضافة المعلم')}catch(e){notify(e.message,true)}};
document.querySelector('#subject-form').onsubmit=async e=>{e.preventDefault();try{await req('/subjects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:document.querySelector('#subject-name').value})});e.target.reset();await loadTeachers();notify('تمت إضافة المادة')}catch(e){notify(e.message,true)}};
document.querySelector('#class-form').onsubmit=async e=>{e.preventDefault();try{await req('/classes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:document.querySelector('#class-name').value})});e.target.reset();await refreshBase();notify('تمت إضافة الشعبة')}catch(e){notify(e.message,true)}};
document.querySelector('#import-file').onclick=async()=>{const file=document.querySelector('#schedule-file').files[0];if(!file)return notify('اختر ملف Word أو Excel أو CSV أولًا',true);const replace=document.querySelector('#replace-master').checked;if(replace&&!confirm('سيتم استبدال الجدول وقائمة المعلمين الحالية بمحتوى الملف. سجلات الغياب والاحتياط السابقة ستبقى محفوظة. هل تريد المتابعة؟'))return;const body=new FormData();body.append('file',file);const button=document.querySelector('#import-file');button.disabled=true;button.textContent='جارٍ قراءة الملف…';try{const r=await req('/schedule/import-file?replace_existing='+replace,{method:'POST',body});await refreshBase();renderTeacherList();await Promise.all([loadSchedule(),loadDashboard()]);const loadWarning=r.load_warnings?.length?`تنبيه اختلاف عدد الحصص: ${r.load_warnings.map(w=>`${w.teacher} (${w.declared} بدل ${w.found})`).join('، ')}`:'';notify(`اكتمل الاستيراد: ${r.teachers} معلمًا، ${r.subjects} تخصصًا، ${r.classes} شعبة، و${r.imported} خانة. ${r.reserve_slots?`${r.reserve_slots} خانة احتياط (ح1 أولًا).`:''} ${loadWarning} تم تحديث قائمة المعلم الغائب.`)}catch(e){notify(e.message,true)}finally{button.disabled=false;button.textContent='قراءة واستيراد تلقائي'}};
document.querySelector('#refresh-teachers').onclick=async()=>{const button=document.querySelector('#refresh-teachers');button.disabled=true;try{await refreshBase();notify(`تم تحديث قائمة المعلمين: ${teachers.length} معلم نشط.`)}catch(e){notify(e.message,true)}finally{button.disabled=false}};
async function optimizeSchoolLogo(file){const objectUrl=URL.createObjectURL(file);try{const image=new Image();image.src=objectUrl;await image.decode();const scale=Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);let blob=null;for(const quality of [.88,.78,.68,.58]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));if(blob&&blob.size<=1_900_000)break}if(!blob||blob.size>2_000_000)throw Error('تعذر تصغير الصورة إلى الحجم المسموح');return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('تعذر قراءة ملف الشعار'));reader.readAsDataURL(blob)})}catch(error){throw Error('تعذر فتح الصورة؛ جرّب صورة JPG أو PNG أو WebP. '+error.message)}finally{URL.revokeObjectURL(objectUrl)}}
function setSchoolLogoPreview(src){const image=document.querySelector('#school-logo-preview'),empty=document.querySelector('#school-logo-empty');if(src){image.src=src;image.classList.remove('hidden');empty.classList.add('hidden');image.onerror=()=>{image.classList.add('hidden');empty.textContent='تعذر تحميل الشعار؛ تحقق من الرابط';empty.classList.remove('hidden')}}else{image.removeAttribute('src');image.classList.add('hidden');empty.textContent='لم يتم تحديد شعار';empty.classList.remove('hidden')}}
async function loadSchoolSettings(){try{schoolSettings=await req('/school-settings');document.querySelector('#school-name').value=schoolSettings.school_name||'المدرسة';document.querySelector('#school-logo-url').value=schoolSettings.school_logo_url?.startsWith('data:')?'':schoolSettings.school_logo_url||'';document.querySelector('#school-logo-file').value='';setSchoolLogoPreview(schoolSettings.school_logo_url);updateSchoolIdentity()}catch(e){notify(e.message,true)}}
document.querySelector('#school-logo-url').addEventListener('input',e=>{document.querySelector('#school-logo-file').value='';schoolSettings.school_logo_url=null;setSchoolLogoPreview(e.target.value.trim())});document.querySelector('#school-logo-file').addEventListener('change',e=>{const file=e.target.files[0];if(!file)return;if(!file.type.startsWith('image/')||file.type==='image/svg+xml'||file.size>15_000_000){e.target.value='';notify('اختر صورة شائعة بحجم أقل من 15 ميغابايت.',true);return}document.querySelector('#school-logo-url').value='';setSchoolLogoPreview(URL.createObjectURL(file))});document.querySelector('#clear-school-logo').onclick=()=>{document.querySelector('#school-logo-url').value='';document.querySelector('#school-logo-file').value='';schoolSettings.school_logo_url=null;setSchoolLogoPreview(null)};
document.querySelector('#school-settings-form').onsubmit=async e=>{e.preventDefault();let logo=document.querySelector('#school-logo-url').value.trim()||schoolSettings.school_logo_url||null;const file=document.querySelector('#school-logo-file').files[0];try{if(file)logo=await optimizeSchoolLogo(file);schoolSettings=await req('/school-settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({school_name:document.querySelector('#school-name').value,school_logo_url:logo})});document.querySelector('#school-logo-file').value='';document.querySelector('#school-logo-url').value=schoolSettings.school_logo_url?.startsWith('data:')?'':schoolSettings.school_logo_url||'';setSchoolLogoPreview(schoolSettings.school_logo_url);updateSchoolIdentity();notify('تم حفظ هوية المدرسة للطباعة')}catch(error){notify(error.message,true)}};
function buildTeacherPrintTables(){const root=document.querySelector('#schedule-table'),table=root.querySelector('table');if(!table)return null;const filtered=[...table.tBodies[0].rows].filter(row=>!row.hidden);if(!filtered.length)return null;const wrapper=document.createElement('section');wrapper.className='teacher-print-tables';wrapper.innerHTML=filtered.map(row=>{const cells=[...row.cells];const name=cells[0].innerText.trim();const periods=cells.slice(1).map((cell,index)=>`<tr><th>الحصة ${index+1}</th><td>${esc(cell.innerText.trim()||'غير مدخل')}</td></tr>`).join('');return `<article class="teacher-print-card"><h2>${esc(name)}</h2><table><thead><tr><th>الحصة</th><th>البيان</th></tr></thead><tbody>${periods}</tbody></table></article>`}).join('');return wrapper}
let currentReportData=null;
let printInProgress=false;
function buildAbsencePrintSheets(){
 const report=currentReportData;
 if(!report)return null;
 const groups=new Map();
 for(const assignment of report.assignments||[]){
  const absent=assignment.absent_teacher||{};
  const key=absent.id??absent.name??'unknown';
  if(!groups.has(key))groups.set(key,{name:absent.name||'غير محدد',assignments:[]});
  groups.get(key).assignments.push(assignment);
 }
 const ministry='<img class="absence-ministry-logo" src="/assets/ministry-of-education.png?v=3.0.0" alt="وزارة التعليم">';
 const school=`<div class="absence-school-brand">${schoolSettings.school_logo_url?`<img src="${esc(schoolSettings.school_logo_url)}" alt="شعار المدرسة">`:''}<strong>${esc(schoolSettings.school_name||report.school_name||'المدرسة')}</strong></div>`;
 const brand=`<header class="absence-sheet-branding">${ministry}${school}</header>`;
 const dayLabel=days[report.day]||({FRIDAY:'الجمعة',SATURDAY:'السبت'})[report.day]||'';
 const heading=`<h1>سجل توزيع الانتظار اليومي</h1><p class="absence-sheet-date">${esc(dayLabel)} · ${esc(report.date||'')}</p>`;
 const tableFor=items=>`<table class="absence-sheet-table"><thead><tr><th>الحصة</th><th>الفصل</th><th>موقع الانتظار</th><th>المعلم المنتظر</th><th>التوقيع</th><th>ملاحظات</th></tr></thead><tbody>${items}</tbody></table>`;
 if(!groups.size)return `<section class="absence-print-sheets"><article class="absence-print-sheet">${brand}${heading}<p class="absence-empty">لا توجد تكليفات مسجلة لهذا التاريخ.</p></article></section>`;
 const sheets=[...groups.values()].map(group=>{
  const byPeriod=new Map();
  for(const assignment of group.assignments){const period=Number(assignment.period_number)||0;if(!byPeriod.has(period))byPeriod.set(period,[]);byPeriod.get(period).push(assignment)}
  const lastPeriod=Math.max(7,...byPeriod.keys());
  const rows=Array.from({length:lastPeriod},(_,index)=>{
   const period=index+1,entries=byPeriod.get(period)||[];
   const lines=entries.length?entries:[null];
   return lines.map(assignment=>`<tr><td>${period.toLocaleString('ar-JO')}</td><td>${esc(assignment?.school_class?.name||'')}</td><td>${esc(assignment?.waiting_location||'')}</td><td>${esc(assignment?.substitute_teacher?.name||'')}</td><td class="signature-cell"></td><td>${esc(assignment?.notes||'')}</td></tr>`).join('');
  }).join('');
  return `<article class="absence-print-sheet"><p class="absence-teacher-line">إخواني المعلمين / نظراً لغياب الزميل: <strong>${esc(group.name)}</strong></p><p class="absence-instruction">هذا اليوم الموافق: ${esc(report.date||"")}، نأمل تسديد مكانه حسب الجدول الموضح والتوقيع بالعلم، ولكم مني الشكر.</p>${tableFor(rows)}</article>`;
 }).join('');
 return `<section class="absence-print-sheets">${brand}${heading}${sheets}</section>`;
}
function waitForPrintImage(image,timeout=8000){
 if(image.complete)return Promise.resolve(image.naturalWidth>0);
 return Promise.race([
  Promise.resolve().then(()=>image.decode()).then(()=>image.naturalWidth>0,()=>false),
  new Promise(resolve=>setTimeout(()=>resolve(false),timeout))
 ]);
}
async function printDocument(){
 if(printInProgress)return;
 printInProgress=true;
 const printButtons=[document.querySelector('#print-schedule'),document.querySelector('#print-report')];
 printButtons.forEach(button=>{if(button)button.disabled=true});
 const schedule=document.querySelector('#view-schedule');
 const reports=document.querySelector('#view-reports');
 const reportActive=reports.classList.contains('active');
 const originalSchedule=schedule.querySelector('#schedule-table');
 const printTables=schedule.classList.contains('active')?buildTeacherPrintTables():null;
 if(printTables)originalSchedule.after(printTables);
 const reportSheets=reportActive?buildAbsencePrintSheets():null;
 if(reportActive&&!reportSheets){printButtons.forEach(button=>{if(button)button.disabled=false});printInProgress=false;notify('حمّل التقرير أولاً قبل الطباعة.',true);return}
 if(reportSheets){reports.insertAdjacentHTML('beforeend',reportSheets);reports.classList.add('printing-report')}
 let header=null;
 if(!reportActive){
  header=document.createElement('header');
  header.className='print-branding';
  header.innerHTML=`<img class="ministry-logo" src="/assets/ministry-of-education.png?v=3.0.0" alt="وزارة التعليم"><div class="school-print-brand">${schoolSettings.school_logo_url?`<img src="${esc(schoolSettings.school_logo_url)}" alt="شعار المدرسة">`:''}<strong>${esc(schoolSettings.school_name||'المدرسة')}</strong></div>`;
  document.querySelector('.content').prepend(header);
 }
 let cleaned=false;
 const cleanup=()=>{
  if(cleaned)return;
  cleaned=true;
  header?.remove();
  printTables?.remove();
  reports.classList.remove('printing-report');
  reports.querySelector('.absence-print-sheets')?.remove();
  printButtons.forEach(button=>{if(button)button.disabled=false});
  printInProgress=false;
 };
 const printImages=[...document.querySelectorAll('.print-branding img,.absence-print-sheets img')];
 const imageResults=await Promise.all(printImages.map(async image=>{
  image.loading='eager';
  image.decoding='sync';
  return {image,ready:await waitForPrintImage(image)};
 }));
 const failedImage=imageResults.find(result=>!result.ready)?.image;
 if(failedImage){cleanup();notify(failedImage.alt==='وزارة التعليم'?'تعذر تحميل شعار وزارة التعليم؛ حدّث الصفحة ثم حاول الطباعة مجددًا.':'تعذر تحميل شعار المدرسة؛ تحقق من رابط الشعار ثم حاول الطباعة مجددًا.',true);return}
 window.addEventListener('afterprint',cleanup,{once:true});
 try{window.print()}catch(error){cleanup();notify('تعذر فتح نافذة الطباعة؛ حاول مرة أخرى.',true)}
}
document.querySelector('#print-schedule').onclick=printDocument;document.querySelector('#print-report').onclick=printDocument;
async function loadReport(){const d=document.querySelector('#report-date').value,target=document.querySelector('#report-data');const latest=beginContentLoad(target,'جارٍ تجهيز التقرير');try{const r=await req('/reports/daily-substitutions?on_date='+d);if(!latest())return;const assignments=r.assignments||[];currentReportData={...r,assignments};const assigned=assignments.filter(x=>['ASSIGNED','CONFIRMED','COMPLETED'].includes(x.status)).length;const pending=assignments.filter(x=>x.status==='SUGGESTED').length;target.innerHTML=`<p class="report-heading-label">تقرير الاحتياط اليومي</p><div class="panel-heading"><div><h2>${esc(r.school_name)} · ${days[r.day]||({FRIDAY:'الجمعة',SATURDAY:'السبت'})[r.day]||''}</h2><p class="muted">${esc(r.date)} · ${assignments.length} حصة متأثرة</p></div><span class="panel-icon">${uiIcon('file')}</span></div><div class="report-summary"><span><strong>${assignments.length}</strong> حصص متأثرة</span><span><strong>${assigned}</strong> حصص مسندة</span><span><strong>${pending}</strong> بانتظار الإسناد</span></div>${assignments.length?`<div class="table-wrap"><table><thead><tr><th>الحصة</th><th>الفصل</th><th>المعلم الغائب</th><th>المعلم البديل</th><th>الحالة</th><th>موقع الانتظار</th><th>ملاحظات</th></tr></thead><tbody>${assignments.map(a=>`<tr><td>${a.period_number}</td><td>${esc(a.school_class?.name||'—')}</td><td>${esc(a.absent_teacher?.name||'—')}</td><td>${esc(a.substitute_teacher?.name||'—')}</td><td><span class="status-pill ${a.status.toLowerCase()}">${statusLabel[a.status]||a.status}</span></td><td>${esc(a.waiting_location||'—')}</td><td>${esc(a.notes||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد تكليفات مسجلة لهذا التاريخ</div>'}`;target.setAttribute('aria-busy','false')}catch(e){if(!latest())return;currentReportData=null;setLoadError('#report-data',e,loadReport);notify(e.message,true)}}
const auditEntityLabel={role:'دور',staff_account:'حساب موظف',absence:'غياب',substitution:'احتياط',schedule:'جدول',teacher:'معلم',subject:'مادة',class:'شعبة'};
const auditActionLabel={UPDATED:'تعديل',DELETED:'حذف',INVITED:'دعوة',DEACTIVATED:'إيقاف',CREATED:'إنشاء',IMPORTED:'استيراد',ASSIGNED:'إسناد',CONFIRMED:'تأكيد',COMPLETED:'إنهاء',CANCELLED:'إلغاء'};
async function loadAudit(){const target=document.querySelector('#audit-list');if(!target)return;const filter=document.querySelector('#audit-entity').value;const latest=beginContentLoad(target,'جارٍ تحميل سجل التدقيق');try{const rows=await req('/audit'+(filter?'?entity_type='+encodeURIComponent(filter):''));if(!latest())return;target.innerHTML=rows?.length?`<div class="table-wrap"><table><thead><tr><th>الوقت</th><th>النوع</th><th>الإجراء</th><th>المسؤول</th><th>التفاصيل</th></tr></thead><tbody>${rows.map(row=>{const date=row.created_at?new Date(row.created_at):null;const dateLabel=date&&!Number.isNaN(date.getTime())?new Intl.DateTimeFormat('ar-JO',{dateStyle:'medium',timeStyle:'short'}).format(date):'—';return `<tr><td>${esc(dateLabel)}</td><td>${esc(auditEntityLabel[row.entity_type]||row.entity_type||'—')} <span class="muted">#${esc(row.entity_id??'—')}</span></td><td><span class="status-pill">${esc(auditActionLabel[row.action]||row.action||'—')}</span></td><td>${esc(row.actor||'—')}</td><td>${esc(row.detail||'—')}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty"><strong>لا توجد إجراءات مسجلة</strong><br>ستظهر هنا العمليات التي تم تنفيذها على بيانات المدرسة.</div>';target.setAttribute('aria-busy','false')}catch(e){if(!latest())return;setLoadError('#audit-list',e,loadAudit);notify(e.message,true)}}
document.querySelector('#audit-entity').onchange=loadAudit;document.querySelector('#refresh-audit').onclick=loadAudit;
function addAssistantMessage(message,kind='bot'){
 const log=document.querySelector('#assistant-messages');
 const item=document.createElement('article');item.className=`assistant-message ${kind}`;
 if(kind==='bot'){const avatar=document.createElement('span');avatar.className='assistant-message-avatar';avatar.setAttribute('aria-hidden','true');avatar.textContent='ب';item.append(avatar)}
 const body=document.createElement('p');body.textContent=message;item.append(body);log.append(item);log.scrollTop=log.scrollHeight;
}
function resetAssistantConversation(message='مساعد بديل قيد التطوير حاليًا. بنرجع نفعّله قريبًا، شكرًا لانتظارك.'){
 assistantConversation=[];const log=document.querySelector('#assistant-messages');log.replaceChildren();addAssistantMessage(message);
}
function askAssistant(){
 resetAssistantConversation();
}
document.querySelector('#assistant-form').addEventListener('submit',event=>{event.preventDefault();resetAssistantConversation()});
document.querySelectorAll('[data-assistant-question]').forEach(button=>button.addEventListener('click',()=>askAssistant(button.dataset.assistantQuestion)));
document.querySelector('#assistant-clear').addEventListener('click',()=>{resetAssistantConversation();document.querySelector('#assistant-question').focus()});
document.addEventListener('pointerdown',event=>{if(!assistantPanel.hidden&&!assistantWidget.contains(event.target))toggleAssistant(false,false)});
const assistantWidget=document.querySelector('#assistant-widget'),assistantPanel=document.querySelector('#assistant-panel'),assistantToggle=document.querySelector('#assistant-toggle');
let assistantDrag=null,assistantDidDrag=false;
function positionAssistantPanel(){
 if(assistantPanel.hidden)return;
 const toggleRect=assistantToggle.getBoundingClientRect(),panelRect=assistantPanel.getBoundingClientRect(),gap=12,pad=10;
 const left=Math.max(pad,Math.min(toggleRect.right-panelRect.width,window.innerWidth-panelRect.width-pad));
 let top=toggleRect.top-panelRect.height-gap;
 if(top<pad)top=Math.min(window.innerHeight-panelRect.height-pad,toggleRect.bottom+gap);
 assistantPanel.style.left=`${left}px`;assistantPanel.style.top=`${Math.max(pad,top)}px`;assistantPanel.style.right='auto';assistantPanel.style.bottom='auto';
}
function toggleAssistant(force,restoreFocus=true){
 const open=typeof force==='boolean'?force:assistantPanel.hidden;
 assistantPanel.hidden=!open;assistantToggle.setAttribute('aria-expanded',String(open));
 if(open){resetAssistantConversation();positionAssistantPanel();requestAnimationFrame(()=>document.querySelector('#assistant-close').focus())}
 else if(restoreFocus)assistantToggle.focus();
}
assistantToggle.addEventListener('click',()=>{if(assistantDidDrag){assistantDidDrag=false;return}toggleAssistant()});
document.querySelector('#assistant-close').addEventListener('click',()=>toggleAssistant(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!assistantPanel.hidden)toggleAssistant(false)});
window.addEventListener('resize',positionAssistantPanel);
assistantToggle.addEventListener('pointerdown',event=>{
 if(event.button!==0)return;
 const rect=assistantWidget.getBoundingClientRect();assistantDrag={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,moved:false};assistantToggle.setPointerCapture(event.pointerId);
});
assistantToggle.addEventListener('pointermove',event=>{
 if(!assistantDrag||event.pointerId!==assistantDrag.pointerId)return;
 const dx=event.clientX-assistantDrag.startX,dy=event.clientY-assistantDrag.startY;
 if(!assistantDrag.moved&&Math.hypot(dx,dy)<6)return;
 assistantDrag.moved=true;assistantDidDrag=true;
 const left=Math.max(8,Math.min(window.innerWidth-assistantWidget.offsetWidth-8,event.clientX-assistantDrag.offsetX));
 const top=Math.max(8,Math.min(window.innerHeight-assistantWidget.offsetHeight-8,event.clientY-assistantDrag.offsetY));
 assistantWidget.style.left=`${left}px`;assistantWidget.style.top=`${top}px`;assistantWidget.style.right='auto';assistantWidget.style.bottom='auto';
 if(!assistantPanel.hidden)positionAssistantPanel();event.preventDefault();
});
function finishAssistantDrag(event){if(!assistantDrag||event.pointerId!==assistantDrag.pointerId)return;const moved=assistantDrag.moved;assistantDrag=null;if(moved)setTimeout(()=>{assistantDidDrag=false},0)}
assistantToggle.addEventListener('pointerup',finishAssistantDrag);assistantToggle.addEventListener('pointercancel',finishAssistantDrag);

document.querySelector('#absence-date').onchange=loadAssignments;document.querySelector('#report-date').onchange=loadReport;document.querySelector('#refresh-report').onclick=loadReport;document.querySelector('#today').textContent=new Intl.DateTimeFormat('ar-JO',{weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(new Date());
function applyRoleNavigation(){document.querySelectorAll('.nav').forEach(b=>b.hidden=!canView(b.dataset.view)||(b.dataset.view==='my-work'&&currentRole==='MANAGER'));document.body.classList.toggle('read-only-schedule',!can('schedule.edit'));applyPermissionControls()}
async function loadMyWork() {
  const scheduleTarget=document.querySelector('#my-schedule');
  const assignmentTarget=document.querySelector('#my-assignments');
  const latest = beginContentLoad(scheduleTarget, 'جارٍ تحميل جدولك');
  beginContentLoad(assignmentTarget, 'جارٍ تحميل تكليفاتك');
  try {
    const day=document.querySelector('#my-schedule-day').value;
    const date=document.querySelector('#my-assignments-date').value;
    const [entries,assignments]=await Promise.all([
      req('/staff/me/schedule'+(day?'?day='+day:'')),
      req('/staff/me/assignments'+(date?'?on_date='+date:''))
    ]);
    if (!latest()) return;
    scheduleTarget.innerHTML=personalScheduleMarkup(entries);
    assignmentTarget.innerHTML=personalAssignmentsMarkup(assignments);
    scheduleTarget.setAttribute('aria-busy','false');
    assignmentTarget.setAttribute('aria-busy','false');
  } catch(e) {
    if (!latest()) return;
    setLoadError('#my-schedule',e,loadMyWork);
    assignmentTarget.innerHTML='';
    assignmentTarget.setAttribute('aria-busy','false');
  }
}
async function loadStaff(){const target=document.querySelector('#staff-list');target.innerHTML=loadingMarkup('جارٍ تحميل فريق المدرسة');try{const [rows,staffTeachers,catalog]=await Promise.all([req('/staff'),req('/teachers?active_only=true'),req('/roles')]);staffRows=rows;roleCatalog=catalog;const select=document.querySelector('#staff-teacher');const available=staffTeachers.filter(t=>!rows.some(r=>r.teacher_id===t.id));select.innerHTML=available.length?available.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join(''):'<option value="">أضف معلمًا جديدًا لدعوته</option>';select.disabled=!available.length;document.querySelector('#staff-form button[type=submit],#staff-form button').disabled=!available.length;document.querySelector('#staff-role').innerHTML=roleOptions();renderStaffRows()}catch(e){setLoadError('#staff-list',e,loadStaff)}}
async function deactivateStaff(id){if(!confirm('إيقاف حساب الموظف؟ لن يتمكن من تسجيل الدخول.'))return;try{await req('/staff/'+id,{method:'DELETE'});notify('تم إيقاف حساب الموظف');loadStaff()}catch(e){notify(e.message,true)}}

async function updateStaffRole(id){try{await req('/staff/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(rolePayload(document.querySelector('#staff-role-'+id).value))});notify('تم تحديث رتبة الموظف');loadStaff()}catch(e){notify(e.message,true)}}
async function resendStaffInvite(id){try{await req('/staff/'+id+'/resend-invite',{method:'POST'});notify('تم إرسال رابط تفعيل جديد إلى البريد');loadStaff()}catch(e){notify(e.message,true)}}
document.addEventListener('click',e=>{const button=e.target.closest('[data-action]');if(!button)return;const id=Number(button.dataset.assignmentId||0),teacherId=Number(button.dataset.teacherId||0);switch(button.dataset.action){case'assign':assign(id,teacherId);break;case'queue-review':document.querySelector('#absence-date').value=button.dataset.date;view('substitutions');reviewCandidates(id,teacherId,button.dataset.date,Number(button.dataset.period),Number(button.dataset.classId)||null,true);break;case'review':reviewCandidates(id,teacherId,button.dataset.date,Number(button.dataset.period),Number(button.dataset.classId)||null);break;case'confirm':case'complete':case'cancel':statusAction(id,button.dataset.action);break;case'toggle-teacher':toggleTeacher(teacherId);break;case'update-staff-role':updateStaffRole(Number(button.dataset.staffId));break;case'deactivate-staff':deactivateStaff(Number(button.dataset.staffId));break;case'resend-staff-invite':resendStaffInvite(Number(button.dataset.staffId));break}});
document.querySelector('#refresh-dashboard').onclick=loadDashboard;
document.querySelector('#staff-form').onsubmit=async e=>{e.preventDefault();try{await req('/staff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({teacher_id:Number(document.querySelector('#staff-teacher').value),username:document.querySelector('#staff-username').value,email:document.querySelector('#staff-email').value,...rolePayload(document.querySelector('#staff-role').value)})});e.target.reset();notify('تم إرسال رابط التفعيل إلى بريد الموظف');loadStaff()}catch(error){notify(error.message,true)}};
document.querySelector('#refresh-staff').onclick=loadStaff;document.querySelector('#my-schedule-day').onchange=loadMyWork;document.querySelector('#my-assignments-date').value=new Date().toISOString().slice(0,10);document.querySelector('#my-assignments-date').onchange=loadMyWork;
function showAuth(registerAllowed,error='',mode='login',username='',messageType='error',inviteToken=''){closeToast();registrationAvailable=registerAllowed;authMode=mode;if(inviteToken)pendingStaffInvite=inviteToken;document.querySelector('#app-shell').classList.add('hidden');document.querySelector('#auth-screen').classList.remove('hidden');document.querySelector('#register-form').classList.toggle('hidden',authMode!=='register');document.querySelector('#login-form').classList.toggle('hidden',authMode!=='login');document.querySelector('#activation-form').classList.toggle('hidden',authMode!=='activate');document.querySelector('#staff-invite-form').classList.toggle('hidden',authMode!=='staff-invite');document.querySelector('#auth-title').textContent=authMode==='register'?'إنشاء حساب جديد':authMode==='activate'?'تفعيل الحساب':authMode==='staff-invite'?'تفعيل حساب الموظف':'تسجيل الدخول';document.querySelector('#auth-copy').textContent=authMode==='register'?'أنشئ حسابًا وسيصلك مفتاح التفعيل عبر البريد الإلكتروني.':authMode==='activate'?'أدخل مفتاح التفعيل الذي أرسلناه إلى بريدك.':authMode==='staff-invite'?'أنشأ مدير مدرستك حسابًا لك. اختر كلمة مرور لإكمال التفعيل.':'سجّل الدخول بحسابك المحفوظ.';document.querySelector('#activation-username').textContent=username?`الحساب: ${username}`:'';const toggle=document.querySelector('#auth-toggle');toggle.classList.toggle('hidden',authMode==='activate'||authMode==='staff-invite');toggle.textContent=authMode==='register'?'لديك حساب؟ تسجيل الدخول':'إنشاء حساب جديد';const registerSubmit=document.querySelector('#register-form button[type=submit]');registerSubmit.disabled=!registerAllowed||!registrationEmailReady;if(authMode==='register'&&!error){if(!registerAllowed)error='التسجيل مغلق حاليًا. تواصل مع إدارة النظام.';else if(!registrationEmailReady)error='خدمة بريد التفعيل غير مهيأة. تواصل مع إدارة النظام.'};const box=document.querySelector('#auth-error');box.textContent=error;box.classList.toggle('hidden',!error);box.classList.toggle('error',messageType!=='success');box.classList.toggle('success',messageType==='success')}
async function activateApp(){document.querySelector('#app-shell').classList.add('hidden');resetAssistantConversation('أهلًا! اسألني عن جدول معلم أو شعبة، الغياب، الاحتياط، أو المعلمين المتاحين.');try{const profile=await req('/staff/me');currentRole=profile.role;assistantHasTeacherProfile=Boolean(profile.teacher_id);document.querySelectorAll('[data-assistant-personal]').forEach(button=>button.hidden=!assistantHasTeacherProfile);currentPermissions=new Set(profile.permissions||[]);document.body.dataset.role=currentRole;document.querySelector('#account-badge').textContent=profile.role_name+' · '+profile.username;applyRoleNavigation();allTeachers=[];teachers=[];subjects=[];classes=[];if(can('directory.view'))await refreshBase();await loadSchoolSettings();const first=['dashboard','schedule','substitutions','reports','teachers','my-work'].find(canView);view(first);document.querySelector('#auth-screen').classList.add('hidden');document.querySelector('#app-shell').classList.remove('hidden')}catch(e){showAuth(registrationAvailable,'تعذر تحميل البيانات: '+e.message)}}
async function authRequest(path,payload){const r=await fetch(API+'/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify(payload)});const data=await r.json().catch(()=>({}));if(!r.ok){const detail=typeof data.detail==='string'?data.detail:Array.isArray(data.detail)?data.detail[0]?.msg?.replace(/^Value error,\s*/i,''):'';throw Error(detail||'تعذر تنفيذ الطلب')}return data}
document.querySelectorAll('.password-toggle').forEach(button=>button.addEventListener('click',()=>{const input=document.getElementById(button.dataset.passwordTarget);const reveal=input.type==='password';input.type=reveal?'text':'password';button.textContent=reveal?'إخفاء':'إظهار';button.setAttribute('aria-label',reveal?'إخفاء كلمة المرور':'إظهار كلمة المرور');button.setAttribute('aria-pressed',String(reveal))}));
function randomPasswordIndex(max){const limit=0x100000000-(0x100000000%max),buffer=new Uint32Array(1);do{crypto.getRandomValues(buffer)}while(buffer[0]>=limit);return buffer[0]%max}
function makeSuggestedPassword(){const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%&*+-_'];const all=groups.join('');const chars=groups.map(group=>group[randomPasswordIndex(group.length)]);while(chars.length<18)chars.push(all[randomPasswordIndex(all.length)]);for(let i=chars.length-1;i>0;i--){const j=randomPasswordIndex(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}return chars.join('')}
document.querySelector('#suggest-password').addEventListener('click',()=>{try{const password=makeSuggestedPassword();for(const id of ['register-password','register-password-confirm']){const input=document.getElementById(id);input.value=password;input.dispatchEvent(new Event('input',{bubbles:true}))}}catch(error){notify('تعذر اقتراح كلمة مرور آمنة في هذا المتصفح.',true)}});
document.querySelector('#auth-toggle').onclick=()=>showAuth(registrationAvailable,'',authMode==='register'?'login':'register');
document.querySelector('#login-form').onsubmit=async e=>{e.preventDefault();const username=document.querySelector('#login-username').value;if(/\s/u.test(username)){showAuth(registrationAvailable,'اسم المستخدم لا يقبل أي مسافات أو فراغات','login');return}try{const result=await authRequest('login',{username,password:document.querySelector('#login-password').value});if(result.activation_required)showAuth(registrationAvailable,'','activate',result.username);else await activateApp()}catch(error){showAuth(registrationAvailable,error.message,'login')}};
document.querySelector('#register-form').onsubmit=async e=>{e.preventDefault();if(!registrationAvailable||!registrationEmailReady)return;const username=document.querySelector('#register-username').value;if(/\s/u.test(username)){showAuth(registrationAvailable,'اسم المستخدم لا يقبل أي مسافات أو فراغات','register');return}try{await authRequest('register',{school_name:document.querySelector('#register-school-name').value,username,email:document.querySelector('#register-email').value,password:document.querySelector('#register-password').value,confirm_password:document.querySelector('#register-password-confirm').value});showAuth(registrationAvailable,'تم إنشاء الحساب وإرسال مفتاح التفعيل إلى بريدك الإلكتروني. سجّل الدخول لإكمال التفعيل.','login','','success')}catch(error){showAuth(registrationAvailable,error.message,'register')}};
document.querySelector('#staff-invite-form').onsubmit=async e=>{e.preventDefault();try{await authRequest('accept-staff-invite',{token:pendingStaffInvite,password:document.querySelector('#staff-invite-password').value,confirm_password:document.querySelector('#staff-invite-password-confirm').value});pendingStaffInvite='';await activateApp()}catch(error){showAuth(registrationAvailable,error.message,'staff-invite','','error',pendingStaffInvite)}};
document.querySelector('#activation-form').onsubmit=async e=>{e.preventDefault();try{await authRequest('activate-license',{license_key:document.querySelector('#activation-key').value});await activateApp()}catch(error){showAuth(registrationAvailable,error.message,'activate',document.querySelector('#activation-username').textContent.replace(/^الحساب:\s*/,''))}};
document.querySelector('#logout').onclick=async()=>{try{await req('/auth/logout',{method:'POST'});closeNavigation();showAuth(registrationAvailable)}catch(e){showAuth(false)}};
async function start(){try{const invite=new URLSearchParams(location.hash.replace(/^#/,'')).get('staff_invite');if(invite){pendingStaffInvite=invite;history.replaceState(null,'',location.pathname+location.search)}const r=await fetch(API+'/auth/status',{credentials:'include'});const status=await r.json();if(!r.ok)throw Error(status.detail||'الخادم غير متاح');registrationAvailable=Boolean(status.registration_available);registrationEmailReady=Boolean(status.registration_email_ready);if(invite){showAuth(registrationAvailable,'','staff-invite','','error',invite);return}if(status.authenticated)await activateApp();else if(status.activation_required)showAuth(registrationAvailable,'','activate',status.username);else showAuth(registrationAvailable)}catch(e){showAuth(false,'تعذر الاتصال بالخادم: '+e.message)}}start();
