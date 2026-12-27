// Payroll calculation engine — same rules as the original workbook,
// with the silent faults fixed (daily movements now reach the months).
// Monthly payroll is automatic: every month from the start month up to the
// current month is generated and calculated as soon as that month begins;
// future months never appear in monthly payroll. The user only chooses
// which months show in the employee statement (state.statementMonths).
const MONTH_NAMES = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const LEGACY_KEYS = { DES:'2026-12', JAN:'2027-01', FEB:'2027-02', MAR:'2027-03', APR:'2027-04', MAY:'2027-05', JUN:'2027-06', JUL:'2027-07', AUG:'2027-08', SEP:'2027-09', OCT:'2027-10', NOV:'2027-11', DES27:'2027-12' };
const DEFAULT_START = '2026-12';
const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
function makeMonth(ym){ const [y,m]=String(ym).split('-').map(Number); return { key:ym, label:`${MONTH_NAMES[m-1]} ${y}`, date:`${ym}-01` }; }
const MONTHS = Object.values(LEGACY_KEYS).map(makeMonth);
function ymIndex(ym){ const [y,m]=ym.split('-').map(Number); return y*12+(m-1); }
function ymFromIndex(i){ return `${Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}`; }
function currentYm(now){ const d=now instanceof Date?now:new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function validYms(list){ return [...new Set((Array.isArray(list)?list:[]).filter(ym=>YM_RE.test(ym)))].sort(); }
function startYm(state, now){
  const cur=currentYm(now);
  const candidates=[];
  if(state && YM_RE.test(state.startMonth||'')) candidates.push(state.startMonth);
  candidates.push(...validYms(state&&state.months));
  candidates.push(...Object.keys((state&&state.monthly)||{}).filter(ym=>YM_RE.test(ym)));
  for(const mv of (state&&state.movements)||[]){ const ym=String(mv.date||'').slice(0,7); if(YM_RE.test(ym)) candidates.push(ym); }
  const past=candidates.filter(ym=>ym<=cur).sort();
  if(past.length) return past[0];
  return DEFAULT_START<=cur?DEFAULT_START:cur;
}
function monthRange(from,to){ const out=[]; for(let i=ymIndex(from);i<=ymIndex(to);i++) out.push(ymFromIndex(i)); return out; }
// Automatic months for monthly payroll/home/export: start month .. current month.
function autoMonthKeys(state, now){ return monthRange(startYm(state,now), currentYm(now)); }
function monthsOf(state, now){ return autoMonthKeys(state,now).map(makeMonth); }
// Months the user chose for the statement only; defaults to the automatic ones.
function statementMonthKeys(state, now){
  const chosen=validYms(state&&state.statementMonths);
  return chosen.length?chosen:autoMonthKeys(state,now);
}
function statementMonthsOf(state, now){ return statementMonthKeys(state,now).map(makeMonth); }
// Every month that must be calculated: continuous from the earliest needed
// month to the latest, so carry-forward stays correct even when the
// statement skips a month or includes a future one.
function calcMonthKeys(state, now){
  const keys=[...autoMonthKeys(state,now), ...statementMonthKeys(state,now)].sort();
  const from=keys[0], to=keys[keys.length-1];
  // حماية من سنة مكتوبة غلط تعمل مئات الشهور وتعلّق البرنامج (أقصى مدى 50 سنة)
  if(ymIndex(to)-ymIndex(from)>600) return monthRange(from, ymFromIndex(ymIndex(from)+600));
  return monthRange(from, to);
}
function normalizeState(state, now){
  if(!state) return state;
  state.monthly = state.monthly || {};
  for(const [oldKey,ym] of Object.entries(LEGACY_KEYS)){
    if(state.monthly[oldKey] && !state.monthly[ym]) state.monthly[ym]=state.monthly[oldKey];
    delete state.monthly[oldKey];
  }
  if(!Array.isArray(state.history)) state.history = [];
  state.startMonth = startYm(state, now);
  state.months = autoMonthKeys(state, now);
  const chosen=validYms(state.statementMonths);
  state.statementMonths = chosen.length?chosen:[...state.months];
  return state;
}
const MOVE_TYPES = ['أوفر تايم', 'مكافئات', 'إضافات اخري', 'غياب', 'اقامه', 'سلفه', 'خصومات', 'خصومات اخري', 'ما قبله'];
const n = (v) => (typeof v === 'number' && isFinite(v) ? v : parseFloat(v) || 0);

// state: { employees:[], movements:[{id,date,empId,type,amount,note}], startMonth:'YYYY-MM', statementMonths:['YYYY-MM'],
//          monthly:{ 'YYYY-MM':{ empId:{pieces,model,deduct,insDed,notes,salary,rate1,rate2,bank} } } }
let _calcCache = { key: null, result: null };
function computeAll(state) {
  // الحساب بيتطلب كذا مرة في نفس الرسم؛ النتيجة بتتخزن لحد ما البيانات تتغير
  let cacheKey = null;
  try { cacheKey = currentYm() + '|' + JSON.stringify(state); } catch (e) { cacheKey = null; }
  if (cacheKey && _calcCache.key === cacheKey) return _calcCache.result;
  const result = {}; // monthKey -> { empId: row }
  let prev = null;
  // فهرس الحركات مرة واحدة: موظف|شهر|نوع -> مجموع، بدل مسح كل الحركات لكل خانة
  const moveIndex = new Map();
  for (const m of state.movements || []) {
    const k = m.empId + '|' + String(m.date || '').slice(0, 7) + '|' + m.type;
    moveIndex.set(k, (moveIndex.get(k) || 0) + n(m.amount));
  }
  for (const month of calcMonthKeys(state).map(makeMonth)) {
    const rows = {};
    for (const emp of state.employees) {
      const man = (state.monthly[month.key] || {})[emp.id] || {};
      const p = prev ? prev[emp.id] : null;
      const salary = man.salary != null ? n(man.salary) : p ? p.salary : n(emp.salary);
      const rate1 = man.rate1 != null ? n(man.rate1) : p ? p.rate1 : n(emp.rate1);
      const rate2 = man.rate2 != null ? n(man.rate2) : p ? p.rate2 : n(emp.rate2);
      const bank = man.bank != null ? n(man.bank) : p ? p.bank : n(emp.bank);
      // رقم الكشف: يتسجل قدام الموظف في الشهر، ويكمل معاه في الشهور اللي بعدها لحد ما يتغير
      const kashf = man.kashf != null ? String(man.kashf) : p ? String(p.kashf||'') : '';
      // علامة المسافر: تتعلّم في شهر وتكمل في الشهور اللي بعده لحد ما تتشال يدوياً
      const traveling = man.traveling != null ? !!man.traveling : p ? !!p.traveling : false;
      const pieces = n(man.pieces), model = n(man.model);
      const sum = (type) => moveIndex.get(emp.id + '|' + month.key + '|' + type) || 0;
      const overtime = sum('أوفر تايم'), bonus = sum('مكافئات'), otherAdd = sum('إضافات اخري');
      const absenceDays = sum('غياب');
      const absenceDed = (salary / 30) * absenceDays;
      const totalDue = salary + rate1 * pieces + rate2 * model + overtime + bonus + otherAdd - absenceDed;
      const residence = sum('اقامه'), loan = sum('سلفه'), deductions = sum('خصومات'), otherDed = sum('خصومات اخري');
      // «ما قبله» يضاف في الشهر المسجل فيه: في أول شهر هو الرصيد الافتتاحي،
      // ولو اتسجل في شهر بعد كده يضاف على المترحّل بدل ما يتتجاهل بصمت
      const prevBalance = (p ? p.remaining : 0) + sum('ما قبله');
      const totalOwed = residence + loan + deductions + otherDed + prevBalance;
      const deduct = n(man.deduct);           // يخصم
      // التأمين بيتخصم مرة واحدة في السنة: لو اتخصم في شهر، باقي شهور
      // السنة ما يجيش عليه تأمين ولا يتخصم تاني، ويرجع أول السنة اللي بعدها.
      // مبلغ التأمين الأساسي قابل للتعديل في أي شهر ويسري من الشهر ده وطالع.
      const insBase = man.insurance != null ? n(man.insurance) : p ? p.insBase : n(emp.insurance);
      const insYear = month.key.slice(0, 4);
      const insDoneThisYear = !!(p && p.insYear === insYear && p.insDeductedYear);
      const insDed = insDoneThisYear ? 0 : n(man.insDed);   // خصم التامين الفعلي
      const insurance = insDoneThisYear ? 0 : insDed > 0 ? Math.max(insBase - insDed, 0) : insBase;
      const insDeductedYear = insDoneThisYear || insDed > 0;
      const cash = totalDue - deduct - insDed - bank;   // باقي ما له
      const remaining = totalOwed - deduct;             // متبقي عليه
      rows[emp.id] = {
        empId: emp.id, name: emp.name, salary, rate1, rate2, pieces, model,
        overtime, bonus, otherAdd, absenceDays, absenceDed, totalDue,
        residence, loan, deductions, otherDed, prevBalance, totalOwed,
        deduct, insurance, insDed, insBase, insYear, insDeductedYear, bank, cash, remaining, kashf, traveling, notes: man.notes || '',
      };
    }
    result[month.key] = rows;
    prev = rows;
  }
  if (cacheKey) _calcCache = { key: cacheKey, result };
  return result;
}
function monthTotals(rows) {
  const t = {};
  for (const r of Object.values(rows || {})) {
    if (r.traveling) continue; // المسافر ما يتجمعش في المجاميع
    for (const k of Object.keys(r))
      if (typeof r[k] === 'number' && isFinite(r[k]) && r[k] > 0) t[k] = (t[k] || 0) + r[k]; // السالب ما يتجمعش
  }
  return t;
}
if (typeof module !== 'undefined') module.exports = { MONTHS, MOVE_TYPES, computeAll, monthTotals, monthsOf, statementMonthsOf, autoMonthKeys, statementMonthKeys, calcMonthKeys, currentYm, makeMonth, normalizeState, LEGACY_KEYS };
