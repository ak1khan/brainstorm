// Brainstorm Unified Zero-Reload SPA Controller (Home + Anti-Timer + Discipline Diary)
function fmtHM(ms) {
  return new Date(ms).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

// ==========================================
// SPA VIEW ROUTER STATE
// ==========================================
function detectViewFromLocation() {
  const p = (location.pathname || "").toLowerCase();
  const h = (location.hash || "").toLowerCase();
  const qTab = new URLSearchParams(location.search).get("tab");
  if (p.endsWith("/discipline.html") || p.endsWith("discipline.html") || h === "#discipline" || qTab === "discipline") return "discipline";
  if (p.endsWith("/anti-timer.html") || p.endsWith("anti-timer.html") || h === "#timer" || qTab === "timer") return "timer";
  const initAttr = document.documentElement.getAttribute("data-initial-view");
  if (initAttr === "timer" || initAttr === "discipline") return initAttr;
  return "home";
}

let activeMainView = detectViewFromLocation();
let authLoading = false;
let homeMounted = false;
let timerMounted = false;
let discMounted = false;
const viewScrollY = { home: 0, timer: 0, discipline: 0 };

const SUBJECTS = {
  patan: {
    id: "patan",
    name: "Патологическая анатомия",
    icon: "🔬",
    prefix: "",
    q: PATAN_Q,
    blocks: [
      { id: 0, title: "Блок 1", range: "Вопросы 1–100", start: 0, end: 100 },
      { id: 1, title: "Блок 2", range: "Вопросы 101–200", start: 100, end: 200 },
      { id: 2, title: "Блок 3", range: "Вопросы 201–300", start: 200, end: 300 },
      { id: 3, title: "Блок 4", range: "Вопросы 301–" + PATAN_Q.length, start: 300, end: PATAN_Q.length }
    ]
  },
  micro: {
    id: "micro",
    name: "Микробиология",
    icon: "🦠",
    prefix: "m_",
    q: MICRO_Q,
    blocks: [
      { id: 0, title: "Блок 1", range: "Вопросы 1–100", start: 0, end: 100 },
      { id: 1, title: "Блок 2", range: "Вопросы 101–200", start: 100, end: 200 },
      { id: 2, title: "Блок 3", range: "Вопросы 201–" + MICRO_Q.length, start: 200, end: MICRO_Q.length }
    ]
  }
};

const SUPABASE_URL = "https://rzkxktgcxpqnswtaxgoi.supabase.co";
const SUPABASE_KEY = "sb_publishable_JgbuThXHczjYsH1BkwM1Eg_C2J6ZUTI";
const SB_STORAGE=(()=>{
  const readCk=n=>{const m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):'';};
  const writeCk=(n,v,age)=>{try{document.cookie=n+'='+encodeURIComponent(v)+'; path=/; max-age='+age+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch(e){}};
  return {
    getItem(k){
      let v=null;
      try{v=localStorage.getItem(k);}catch(e){}
      if(v)return v;
      const c0=readCk('sbbk0'),c1=readCk('sbbk1'),c2=readCk('sbbk2');
      const bk=c0+c1+c2;
      if(bk){try{localStorage.setItem(k,bk);}catch(e){}return bk;}
      return null;
    },
    setItem(k,v){
      try{localStorage.setItem(k,v);}catch(e){}
      if(typeof v==='string'&&v.length<9000){
        writeCk('sbbk0',v.slice(0,2800),34560000);
        writeCk('sbbk1',v.slice(2800,5600),34560000);
        writeCk('sbbk2',v.slice(5600,8400),34560000);
      }
    },
    removeItem(k){
      try{localStorage.removeItem(k);}catch(e){}
      writeCk('sbbk0','',0);writeCk('sbbk1','',0);writeCk('sbbk2','',0);
    }
  };
})();
const SB_OPTS={auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:SB_STORAGE}};
const sb = (window.supabase && window.supabase.createClient)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, SB_OPTS)
  : null;

const INTERVALS = [
  10 * 60 * 1000,
  24 * 60 * 60 * 1000,
  3 * 24 * 60 * 60 * 1000,
  7 * 24 * 60 * 60 * 1000,
  14 * 24 * 60 * 60 * 1000,
  30 * 24 * 60 * 60 * 1000
];
const INTERVAL_LABELS = ["10 мин", "1 день", "3 дня", "7 дней", "14 дней", "30 дней"];

const KEY = "patan_388_srs_v2";
const THEME_KEY = "patan_388_theme";
const PAGE_SETTINGS_KEY = "patan_388_page_settings";

let srs = loadSRS();
let currentSubject = null; // null (landing) | "patan" | "micro"
let mode = "solve"; // "solve" | "study"
let session = null;

// Auth & Cloud sync state
let user = (() => {
  try {
    const raw = SB_STORAGE.getItem("sb-rzkxktgcxpqnswtaxgoi-auth-token");
    if (!raw) return null;
    const p = JSON.parse(raw);
    return (p && p.user) || (p && p.currentSession && p.currentSession.user) || null;
  } catch (e) { return null; }
})();
const ADMIN_CACHE_KEY = "bs_admin_uid_v1";
let isAdmin = (() => {
  try { return !!(user && user.id && localStorage.getItem(ADMIN_CACHE_KEY) === user.id); } catch (e) { return false; }
})();
const ADM_ICO_SVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3z"/></svg>`;
function admIco(tip = "Только для админа") {
  return `<span class="adm-ico" title="${esc(tip)}" aria-label="${esc(tip)}">${ADM_ICO_SVG}</span>`;
}
let pageSettings = loadPageSettings();
let showArchive = false;
const EXAM_LEAD_CACHE_KEY = "exam-lead-cache-v1";
let showExamLead = false;
let examLeadTab = "all";
let examLeadRows = [];
let examLeadBusy = false;
let examLeadErr = "";
let examLeadFetchedAt = 0;
let examLeadInFlight = false;
let examLeadQueued = false;
try {
  const c = JSON.parse(localStorage.getItem(EXAM_LEAD_CACHE_KEY) || "null");
  if (c && Array.isArray(c.rows) && c.rows.length) {
    examLeadRows = c.rows;
    examLeadFetchedAt = Number(c.ts) || 0;
  }
} catch (e) {}
function toggleExamLead() {
  showExamLead = !showExamLead;
  render();
  if (showExamLead) loadExamLead(examLeadRows.length > 0);
}
async function syncLocalExamProgressToCloud() {
  if (!sb || !user) return false;
  let didWrite = false;
  let doneCnt = {};
  try { doneCnt = JSON.parse(localStorage.getItem("exam-done-cnt-v1") || "{}"); } catch (e) {}
  let remMap = {};
  try {
    const { data: remRows, error: remErr } = await sb.from("exam_progress")
      .select("subject,studied_questions,study_seconds,study_seconds_today,study_today_date")
      .eq("user_id", user.id);
    if (remErr) return false;
    (remRows || []).forEach(r => { remMap[r.subject] = r; });
  } catch (e) { return false; }
  for (const [subj, srsKey, tmrKey] of [["patan", "patan-srs-v1", "patan-timer-v1"], ["mikra", "mikra-srs-v1", "mikra-timer-v1"]]) {
    if (typeof doneCnt[subj] !== "number") continue;
    let srsObj = {};
    try { srsObj = JSON.parse(localStorage.getItem(srsKey) || "{}"); } catch (e) {}
    const vals = Object.values(srsObj).filter(x => x && typeof x.ti === "number");
    let study_seconds = 0, study_seconds_today = 0;
    const todayStr = localDateKey();
    let tx = {};
    try {
      tx = JSON.parse(localStorage.getItem(tmrKey) || "{}");
      const runDt = tx.runSince ? Math.max(0, (Date.now() - tx.runSince) / 1000) : 0;
      const qtSum = Object.values(tx.q || {}).reduce((a, v) => a + Math.max(0, Number(v) || 0), 0);
      study_seconds = Math.floor(Math.max(tx.sec || 0, qtSum) + runDt);
      study_seconds_today = Math.floor((tx.todayDate === todayStr ? (tx.todaySec || 0) : 0) + runDt);
    } catch (e) {}
    const rem = remMap[subj];
    const remTot = (rem && rem.study_seconds) || 0;
    const remTod = (rem && rem.study_today_date === todayStr) ? (rem.study_seconds_today || 0) : 0;
    const remQ = (rem && rem.studied_questions) || 0;
    const isLocalLive = !!(tx && tx.runSince);
    if (rem) {
      let txChanged = false;
      if (remTot > study_seconds) { study_seconds = remTot; tx.sec = remTot; if (tx.runSince) tx.runSince = Date.now(); txChanged = true; }
      if (remTod > study_seconds_today) { study_seconds_today = remTod; tx.todaySec = remTod; tx.todayDate = todayStr; txChanged = true; }
      if (txChanged) { try { localStorage.setItem(tmrKey, JSON.stringify(tx)); } catch (e) {} }
      if (!isLocalLive && study_seconds <= remTot && study_seconds_today <= remTod && doneCnt[subj] <= remQ) continue;
    }
    try {
      const nowIso = new Date().toISOString();
      const payload = {
        user_id: user.id,
        subject: subj,
        user_email: user.email || "",
        srs: srsObj,
        studied_sections: vals.length,
        studied_questions: Math.max(doneCnt[subj], remQ),
        mastered_sections: vals.filter(x => (x.lvl || 0) >= 1).length,
        study_seconds,
        study_seconds_today,
        study_today_date: todayStr,
        updated_at: nowIso
      };
      if (isLocalLive) {
        payload.is_studying = true;
        payload.timer_started_at = new Date(tx.sessStart || tx.runSince).toISOString();
        payload.last_heartbeat_at = nowIso;
      }
      const { error: upErr } = await sb.from("exam_progress").upsert(payload, { onConflict: "user_id,subject" });
      if (!upErr) didWrite = true;
    } catch (e) {}
  }
  return didWrite;
}
authLoading = !isAdmin && (activeMainView !== "home");

// ==========================================
// UNIFIED REALTIME CHANNEL (exam-live)
// ==========================================
let examLiveCh = null, examLiveOn = false, examLivePoll = null, examLiveTick = null;
function startExamLive() {
  if (!sb || examLiveCh) return;
  try {
    examLiveCh = sb.channel("exam-live")
      .on("broadcast", { event: "exam_upd" }, () => {
        if (showExamLead) loadExamLead(true);
        if (user) pullMyExamPlan();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_progress" }, () => {
        if (showExamLead) loadExamLead(true);
      })
      .on("broadcast", { event: "at_upd" }, (msg) => {
        if (isAdmin && msg && msg.payload && msg.payload.from !== AT_CLIENT_ID) {
          atPullCloud(true);
        }
      })
      .on("broadcast", { event: "disc_upd" }, (msg) => {
        if (isAdmin && msg && msg.payload && msg.payload.from !== AT_CLIENT_ID) {
          discPullCloud(true);
        }
      })
      .subscribe(st => {
        examLiveOn = (st === "SUBSCRIBED");
      });
  } catch (e) {}
  if (!examLivePoll) {
    examLivePoll = setInterval(() => {
      if (showExamLead && activeMainView === "home" && !document.hidden) loadExamLead(true);
    }, 15000);
  }
  if (!examLiveTick) {
    examLiveTick = setInterval(() => {
      if (!showExamLead || activeMainView !== "home" || document.hidden || !examLeadFetchedAt) return;
      const dt = Math.max(0, Math.floor((Date.now() - examLeadFetchedAt) / 1000));
      document.querySelectorAll("#viewHome [data-lbase]").forEach(el => {
        const base = Number(el.dataset.lbase || 0);
        const sec = base + dt;
        const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        const p = n => String(n).padStart(2, "0");
        if (el.dataset.lfmt === "clock") {
          el.textContent = h ? (h + ":" + p(m) + ":" + p(s)) : (p(m) + ":" + p(s));
        } else {
          el.textContent = h ? (h + "ч " + p(m) + "м " + p(s) + "с") : (m + "м " + p(s) + "с");
        }
      });
    }, 1000);
  }
}

async function loadExamLead(silent) {
  if (!sb) return;
  startExamLive();
  if (examLeadInFlight) { examLeadQueued = true; return; }
  examLeadInFlight = true;
  if (!silent && !examLeadRows.length) { examLeadBusy = true; examLeadErr = ""; render(); }
  else if (!silent) { examLeadBusy = true; examLeadErr = ""; render(); }
  try {
    // Never block leaderboard load on local-to-cloud sync; run sync in background
    if (!silent && user) {
      syncLocalExamProgressToCloud().then(changed => {
        if (changed && showExamLead) loadExamLead(true);
      }).catch(() => {});
    }
    const { data, error } = await sb.rpc("get_exam_leaderboard_v4");
    if (error) throw error;
    examLeadRows = data || [];
    examLeadFetchedAt = Date.now();
    examLeadErr = "";
    try { localStorage.setItem(EXAM_LEAD_CACHE_KEY, JSON.stringify({ rows: examLeadRows, ts: examLeadFetchedAt })); } catch (e) {}
  } catch (e) {
    if (!silent && !examLeadRows.length) examLeadErr = e.message || "Ошибка загрузки";
  }
  examLeadBusy = false;
  examLeadInFlight = false;
  if (showExamLead) render();
  if (examLeadQueued) {
    examLeadQueued = false;
    if (showExamLead) loadExamLead(true);
  }
}
function setExamLeadTab(t) { examLeadTab = t; render(); }
function fmtLeadName(email) {
  const e = (email || "").toLowerCase();
  if (e.includes("ilitsme")) return "Omar";
  if (e.includes("galimat")) return "Halimusik";
  if (e.includes("osmaev")) return "Adam";
  return email || "—";
}

let myExamPlan = { patan: null, mikra: null };
let myExamSrs = { patan: {}, mikra: {} };
let showRevMine = false, hmSubj = "all", hmFilter = "all", hmSelId = "";
const HM_ORE_NAMES = ["Камень","Уголь","Железо","Золото","Алмаз","Незерит"];
const HM_ORE_ICO = ["🪨","⬛","⬜","🟨","💎","🔥"];
function loadLocalSrsCache() {
  for (const [s, k] of [["patan","patan-srs-v1"],["mikra","mikra-srs-v1"]]) {
    try { myExamSrs[s] = JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch (e) { myExamSrs[s] = {}; }
  }
}
loadLocalSrsCache();
let showDailyPlan = false;
let showPaceCalc = false;
function toggleDailyPlan() { showDailyPlan = !showDailyPlan; render(); }
function renderDailyPlanBtn() {
  const m = getSubjPlanData("mikra"), p = getSubjPlanData("patan");
  const totToday = m.today + p.today, totPlan = m.planToday + p.planToday;
  const hitAll = totPlan > 0 && totToday >= totPlan;
  const bg = hitAll ? "var(--okbg)" : (showDailyPlan ? "var(--ac)" : "var(--soft)");
  const tCol = hitAll ? "var(--ok)" : (showDailyPlan ? "var(--on)" : "var(--tx)");
  return `<button class="s hdr-pill" style="background:${bg};color:${tCol}" onclick="toggleDailyPlan()" title="План на сегодня и калькулятор темпа">🎯 ${totToday}/${totPlan}</button>`;
}
let paceTab = "mikra";
let paceCfg = { t: 3, b: 6, n: 5 };
try {
  const pc = JSON.parse(localStorage.getItem("exam-pace-cfg-v1") || "{}");
  if (pc.t) paceCfg.t = +pc.t;
  if (pc.b) paceCfg.b = +pc.b;
  if (pc.n) paceCfg.n = +pc.n;
} catch (e) {}
function localDateKey(ts) {
  const d = ts ? new Date(ts) : new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function loadLocalPlanCache() {
  try {
    const ps = JSON.parse(localStorage.getItem("exam-plan-stats-v1") || "{}");
    const today = localDateKey();
    for (const s of ["patan", "mikra"]) {
      if (ps[s]) {
        myExamPlan[s] = {
          done: ps[s].done || 0,
          today: ps[s].date === today ? (ps[s].today || 0) : 0,
          total: ps[s].total || (s === "patan" ? 120 : 119)
        };
      }
    }
  } catch (e) {}
}
loadLocalPlanCache();
async function pullMyExamPlan() {
  loadLocalPlanCache();
  if (!sb || !user) return;
  try {
    const { data, error } = await sb.from("exam_progress").select("subject,studied_questions,done_today,done_today_date,goal_ovr,srs,sessions,updated_at").eq("user_id", user.id);
    if (error || !data) return;
    const today = localDateKey();
    let locMap = {};
    try { locMap = JSON.parse(localStorage.getItem("exam-plan-stats-v1") || "{}"); } catch (e) {}
    let ovrMap = {};
    try { ovrMap = JSON.parse(localStorage.getItem("exam-goal-ovr-v1") || "{}"); } catch (e) {}
    let ovrChanged = false;
    data.forEach(r => {
      if (r.subject !== "patan" && r.subject !== "mikra") return;
      if (Array.isArray(r.sessions) && r.sessions.length) {
        mergeIdxSessions(r.sessions, r.subject);
      }
      if (r.srs && typeof r.srs === "object") {
        const locS = myExamSrs[r.subject] || {};
        const merged = Object.assign({}, locS);
        Object.keys(r.srs).forEach(sk => {
          if (!merged[sk] || (r.srs[sk].last || 0) > (merged[sk].last || 0)) merged[sk] = r.srs[sk];
        });
        myExamSrs[r.subject] = merged;
      }
      if (r.goal_ovr && typeof r.goal_ovr === "object") {
        const lg = ovrMap[r.subject];
        if (!lg || (r.goal_ovr.ts || 0) > (lg.ts || 0)) {
          ovrMap[r.subject] = r.goal_ovr;
          ovrChanged = true;
        }
      }
      const tot = r.subject === "patan" ? 120 : 119;
      const loc = locMap[r.subject];
      const locTs = (loc && loc.ts) || 0;
      const remTs = r.updated_at ? Date.parse(r.updated_at) : 0;
      const remToday = r.done_today_date === today ? (r.done_today || 0) : 0;
      const locToday = (loc && loc.date === today) ? (loc.today || 0) : 0;
      if (loc && locTs > remTs + 2000) {
        myExamPlan[r.subject] = { done: loc.done || 0, today: locToday, total: loc.total || tot };
      } else {
        myExamPlan[r.subject] = {
          done: Math.max(r.studied_questions || 0, (loc && loc.date === today) ? (loc.done || 0) : 0),
          today: Math.max(remToday, locToday),
          total: tot
        };
      }
    });
    if (ovrChanged) { try { localStorage.setItem("exam-goal-ovr-v1", JSON.stringify(ovrMap)); } catch (e) {} }
    render();
  } catch (e) {}
}
function getGoalOvr(subj) {
  try {
    const m = JSON.parse(localStorage.getItem("exam-goal-ovr-v1") || "{}");
    const g = m[subj];
    if (g && g.perDay > 0 && (!g.until || localDateKey() <= g.until)) return g;
  } catch (e) {}
  return null;
}
function setGoalOvr(subj, perDay, addDays, target) {
  let entry = { perDay: 0, ts: Date.now() };
  try {
    const m = JSON.parse(localStorage.getItem("exam-goal-ovr-v1") || "{}");
    if (perDay) {
      const untilTs = Date.now() + Math.max(1, addDays) * 24 * 3600e3;
      entry = { perDay: Math.ceil(perDay), until: localDateKey(untilTs), untilLbl: fmtFutRu(addDays), target, ts: Date.now() };
    }
    m[subj] = entry;
    localStorage.setItem("exam-goal-ovr-v1", JSON.stringify(m));
  } catch (e) {}
  if (sb && user) {
    sb.from("exam_progress").upsert({ user_id: user.id, subject: subj, user_email: user.email || "", goal_ovr: entry, updated_at: new Date().toISOString() }, { onConflict: "user_id,subject" }).catch(() => {});
  }
  render();
}
function getSubjPlanData(subj) {
  const isP = subj === "patan";
  const total = (myExamPlan[subj] && myExamPlan[subj].total) || (isP ? 120 : 119);
  const done = (myExamPlan[subj] && myExamPlan[subj].done) || 0;
  const today = (myExamPlan[subj] && myExamPlan[subj].today) || 0;
  const examIso = isP ? "2027-01-20T09:00:00" : "2027-01-14T09:00:00";
  const days = Math.max(1, Math.ceil((new Date(examIso) - new Date()) / (24 * 3600e3)));
  const left = Math.max(0, total - done);
  const leftStart = Math.max(0, total - Math.max(0, done - today));
  const ovr = getGoalOvr(subj);
  const planToday = ovr ? ovr.perDay : Math.ceil(leftStart / days);
  const pace = left / days;
  return { subj, name: isP ? "🔬 Патан" : "🦠 Микра", examLbl: isP ? "20 янв" : "14 янв", total, done, today, left, days, planToday, pace, ovr };
}
function togglePaceCalc() { showPaceCalc = !showPaceCalc; render(); }
function setPaceTab(t) { paceTab = t; render(); }
function onPaceInput(key, val) {
  const v = parseFloat(val);
  if (!isNaN(v) && v > 0) {
    paceCfg[key] = v;
    try { localStorage.setItem("exam-pace-cfg-v1", JSON.stringify(paceCfg)); } catch (e) {}
    const box = document.getElementById("idxPaceRes");
    if (box) box.innerHTML = buildIdxPaceResHtml();
  }
}
function fmtFutRu(addD) {
  const d = new Date(Date.now() + addD * 24 * 3600e3);
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}
function calcSinglePaceHtml(subj, label, left, days) {
  const T = Math.max(0.5, Number(paceCfg.t) || 3);
  const B = Math.max(1, Number(paceCfg.b) || 6);
  const N = Math.max(1, Math.min(Math.max(1, days - 1), Math.round(Number(paceCfg.n) || 5)));
  const cur = days > 0 ? left / days : 0;
  const ovr = getGoalOvr(subj);
  const ovrLine = ovr ? `<div style="margin-bottom:6px;font-size:12px;color:var(--ok);display:flex;align-items:center;justify-content:space-between;gap:6px"><span>✔ Активна цель: <b>${ovr.perDay}/день</b> до ${esc(ovr.untilLbl || "")}</span><button class="s" style="width:auto;margin:0;padding:2px 8px;font-size:11.5px" onclick="setGoalOvr('${subj}',0)">Сбросить</button></div>` : "";
  if (left <= 0) return `<div class="plan-opt">🎉 <b>${label}</b>: все вопросы выучены!</div>`;
  if (cur <= T + 1e-9) {
    return ovrLine + `<div class="plan-opt" style="border-color:var(--ok)">✅ <b>${label}</b>: темп уже <b>${cur.toFixed(1)} вопр./день</b> (≤ ${T}). Просто держи по <b>${Math.ceil(cur)}/день</b>!</div>`;
  }
  const extra = Math.ceil(left - T * days);
  let o1 = "";
  if (B <= T) {
    o1 = `<div class="plan-opt"><b style="color:var(--ac)">Вариант 1 · Ударный темп:</b> задай значение больше ${T} вопр./день.</div>`;
  } else {
    const k = Math.ceil((left - T * days) / (B - T));
    if (k >= days) {
      const fin = Math.ceil(left / B);
      o1 = `<div class="plan-opt"><b style="color:var(--ac)">Вариант 1 · По ${B} вопр./день:</b> полностью закроешь за <b>${fin} дн.</b> (к ${fmtFutRu(fin)}).<div style="margin-top:6px"><button class="s" style="width:auto;margin:0;padding:4px 10px;font-size:12px;border-color:var(--ac);color:var(--ac);font-weight:700" onclick="setGoalOvr('${subj}',${B},${fin},${T})">✔ Выбрать (${B}/день)</button></div></div>`;
    } else {
      const totB = Math.min(left, k * B);
      const rem = Math.max(0, left - totB), remD = Math.max(1, days - k);
      o1 = `<div class="plan-opt"><b style="color:var(--ac)">Вариант 1 · Ударно по ${B}/день:</b> учи так ближайшие <b>${k} дн.</b> (всего ${totB} вопр.) → с <b>${fmtFutRu(k)}</b> темп станет <b>${(rem / remD).toFixed(1)}/день</b> (≤ ${T}).<div style="margin-top:6px"><button class="s" style="width:auto;margin:0;padding:4px 10px;font-size:12px;border-color:var(--ac);color:var(--ac);font-weight:700" onclick="setGoalOvr('${subj}',${B},${k},${T})">✔ Выбрать (${B}/день)</button></div></div>`;
    }
  }
  let o2 = "";
  if (days <= 1) {
    o2 = `<div class="plan-opt"><b style="color:var(--ac)">Вариант 2 · За срок:</b> остался 1 день (${left} вопр.).</div>`;
  } else {
    const X = Math.max(1, Math.ceil(left - T * (days - N)));
    const pd = X / N;
    const pdCeil = Math.ceil(pd);
    o2 = `<div class="plan-opt"><b style="color:var(--ac)">Вариант 2 · Выйти за ${N} дн.:</b> учи по <b>${pdCeil} вопр./день</b> (${pd.toFixed(1)}/д, всего ${X} вопр.) → с <b>${fmtFutRu(N)}</b> темп станет <b>≤ ${T}/день</b>.<div style="margin-top:6px"><button class="s" style="width:auto;margin:0;padding:4px 10px;font-size:12px;border-color:var(--ac);color:var(--ac);font-weight:700" onclick="setGoalOvr('${subj}',${pdCeil},${N},${T})">✔ Выбрать (${pdCeil}/день)</button></div></div>`;
  }
  return ovrLine + `<div class="mu" style="font-size:12px;margin-bottom:4px"><b>${label}</b>: сейчас <b>${cur.toFixed(1)}/день</b> (лишних <b>+${extra} вопр.</b> сверх цели ${T}/день)</div>${o1}${o2}`;
}
function buildIdxPaceResHtml() {
  const m = getSubjPlanData("mikra"), p = getSubjPlanData("patan");
  if (paceTab === "mikra") return calcSinglePaceHtml("mikra", "🦠 Микра", m.left, m.days);
  if (paceTab === "patan") return calcSinglePaceHtml("patan", "🔬 Патан", p.left, p.days);
  return calcSinglePaceHtml("mikra", "🦠 Микра", m.left, m.days) + '<div style="height:8px"></div>' + calcSinglePaceHtml("patan", "🔬 Патан", p.left, p.days);
}
let showIdxSess = false, idxSessDay = "today";
function toggleIdxSess() { showIdxSess = !showIdxSess; render(); }
function setIdxSessDay(d) { idxSessDay = d; render(); }
function loadIdxSessions() {
  try { const a = JSON.parse(localStorage.getItem("exam-sessions-v1") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function mergeIdxSessions(rem, subj) {
  const byS = new Map();
  loadIdxSessions().forEach(x => { if (x && x.s && x.e > x.s) byS.set(x.s, x); });
  (rem || []).forEach(x => {
    if (!x || !x.s || !x.e || x.e <= x.s) return;
    const p = byS.get(x.s);
    if (!p || x.e > p.e) byS.set(x.s, { s: x.s, e: x.e, subj: x.subj || subj, date: x.date || localDateKey(x.s) });
  });
  const cut = Date.now() - 14 * 24 * 3600e3;
  const clean = Array.from(byS.values()).filter(x => x.e >= cut).sort((a, b) => a.s - b.s).slice(-200);
  try { localStorage.setItem("exam-sessions-v1", JSON.stringify(clean)); } catch (e) {}
}
function fmtIdxHM(ms) { return new Date(ms).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }); }
function fmtIdxDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + "с";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "м";
  const hr = Math.floor(m / 60), rm = m % 60;
  return rm ? (hr + "ч " + rm + "м") : (hr + "ч");
}
function renderIdxSessionsHtml() {
  const todayStr = localDateKey(), yestStr = localDateKey(Date.now() - 24 * 3600e3);
  const tDay = idxSessDay === "yest" ? yestStr : todayStr;
  const list = loadIdxSessions().filter(x => (x.date || localDateKey(x.s)) === tDay).sort((a, b) => a.s - b.s);
  let studyMs = 0, brkMs = 0, rows = "";
  list.forEach((it, i) => {
    if (i > 0) {
      const gap = it.s - list[i - 1].e;
      if (gap >= 60000) {
        brkMs += gap;
        rows += `<div class="isess-row brk"><span>☕ Отдых · ${fmtIdxHM(list[i - 1].e)}–${fmtIdxHM(it.s)}</span><b>${fmtIdxDur(gap)}</b></div>`;
      }
    }
    const dur = Math.max(0, it.e - it.s);
    studyMs += dur;
    const ico = it.subj === "mikra" ? "🦠" : "🔬";
    rows += `<div class="isess-row study"><span><b>📚 Сессия ${i + 1}</b> ${ico} <span class="mu">${fmtIdxHM(it.s)}–${fmtIdxHM(it.e)}</span></span><b style="color:var(--ok)">${fmtIdxDur(dur)}</b></div>`;
  });
  if (tDay === todayStr && list.length) {
    const tail = Date.now() - list[list.length - 1].e;
    if (tail >= 60000) {
      brkMs += tail;
      rows += `<div class="isess-row brk"><span>💤 Сейчас отдых · с ${fmtIdxHM(list[list.length - 1].e)}</span><b>${fmtIdxDur(tail)}</b></div>`;
    }
  }
  const dayTabs = `<div style="display:flex;gap:6px;margin-bottom:8px">
    <button class="tab-pill ${idxSessDay==="today"?"on":""}" onclick="setIdxSessDay('today')">Сегодня</button>
    <button class="tab-pill ${idxSessDay==="yest"?"on":""}" onclick="setIdxSessDay('yest')">Вчера</button>
  </div>`;
  const sum = list.length
    ? `<div class="mu" style="font-size:12px;margin-bottom:4px">Учёба: <b style="color:var(--ok)">${fmtIdxDur(studyMs)}</b> (${list.length} сесс.) · Отдых: <b>${fmtIdxDur(brkMs)}</b></div>`
    : `<div class="mu" style="font-size:12px">За этот день сессий с таймером пока нет.</div>`;
  return `<div class="isess-box">${dayTabs}${sum}${rows}</div>`;
}
function renderDailyPlanBox() {
  const m = getSubjPlanData("mikra"), p = getSubjPlanData("patan");
  const totToday = m.today + p.today;
  const totPlan = m.planToday + p.planToday;
  const pct = totPlan > 0 ? Math.min(100, Math.round(totToday / totPlan * 100)) : 100;
  const hitAll = totPlan > 0 && totToday >= totPlan;
  const rowHtml = x => {
    const ok = x.today >= x.planToday && x.planToday > 0;
    return `<div class="plan-sub">
      <div><b>${x.name}</b> <span class="mu" style="font-size:11.5px">· ${x.examLbl} (${x.days} дн)</span></div>
      <div style="text-align:right;white-space:nowrap">
        <b style="color:${ok ? "var(--ok)" : "var(--tx)"}">${x.today} / ${x.planToday}</b>
        <span class="mu" style="font-size:11.5px">${x.ovr ? " · 🎯 ударно" : (" · темп " + x.pace.toFixed(1) + "/д")}</span>
      </div>
    </div>`;
  };
  let calcHtml = "";
  if (showPaceCalc) {
    const tabs = [["mikra","🦠 Микра"],["patan","🔬 Патан"],["both","📚 Оба"]].map(([k, lbl]) =>
      `<button class="tab-pill ${paceTab===k?"on":""}" onclick="setPaceTab('${k}')">${lbl}</button>`
    ).join("");
    calcHtml = `<div class="plan-calc">
      <div style="display:flex;gap:6px;flex-wrap:wrap">${tabs}</div>
      <div class="plan-inps">
        <label>Хочу темп <input type="number" step="0.5" min="0.5" max="30" value="${paceCfg.t}" oninput="onPaceInput('t',this.value)"> /д</label>
        <label>Ударно <input type="number" step="1" min="1" max="50" value="${paceCfg.b}" oninput="onPaceInput('b',this.value)"> /д</label>
        <label>За <input type="number" step="1" min="1" max="60" value="${paceCfg.n}" oninput="onPaceInput('n',this.value)"> дн.</label>
      </div>
      <div id="idxPaceRes">${buildIdxPaceResHtml()}</div>
    </div>`;
  }
  return `<div class="plan-card">
    <div class="plan-top">
      <div><b>🎯 План на сегодня</b> <span class="mu" style="font-size:12px">(оба предмета)</span></div>
      <div style="font-weight:800;font-size:16px;color:${hitAll ? "var(--ok)" : "var(--ac)"}">${totToday} / ${totPlan} ${hitAll ? "✔" : ""}</div>
    </div>
    <div class="plan-bar"><i style="width:${pct}%"></i></div>
    ${rowHtml(m)}
    ${rowHtml(p)}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
      <button class="s" style="flex:1;min-width:140px;margin:0;padding:7px 10px;font-size:12.5px" onclick="togglePaceCalc()">⚡ Калькулятор темпа ${showPaceCalc ? "▲" : "▼"}</button>
      <button class="s" style="flex:1;min-width:140px;margin:0;padding:7px 10px;font-size:12.5px" onclick="toggleIdxSess()">📅 Сессии за день ${showIdxSess ? "▲" : "▼"}</button>
    </div>
    ${calcHtml}
    ${showIdxSess ? renderIdxSessionsHtml() : ""}
  </div>`;
}

// ==========================================
// ADMIN ANTI-TIMER FULL CONTROLLER
// ==========================================
const AT_CACHE_KEY = "admin-focus-cache-v1";
const AT_CLIENT_ID = Math.random().toString(36).slice(2, 10);

const AT_DEFAULT_PRESETS = [
  { id: "sleep", label: "Сон", emoji: "😴", kind: "sleep" },
  { id: "cook", label: "Готовлю", emoji: "🍳", kind: "away" },
  { id: "eat", label: "Ем", emoji: "🍽", kind: "away" },
  { id: "shower", label: "Душ / Утро", emoji: "🚿", kind: "away" },
  { id: "rest", label: "Отдых", emoji: "🛋", kind: "away" },
  { id: "phone", label: "Телефон", emoji: "📱", kind: "away" },
  { id: "road", label: "Дорога", emoji: "🚶", kind: "away" },
  { id: "sport", label: "Спорт", emoji: "🏋️", kind: "away" },
  { id: "chores", label: "Дела", emoji: "🛒", kind: "away" },
  { id: "chat", label: "Общение", emoji: "💬", kind: "away" }
];
const AT_EMOJIS = ["☕","🍳","🍽","🚿","😴","🛋","📱","🚶","🏋️","🛒","💬","🚗","🚌","🎮","📺","📖","🧹","💊","🏥","🎧","💼","🫖","🍕","✨","🛌","🧘","🏃","🎬","🎵","📞","🧼","🍔"];
const AT_SUBJ_META = {
  mikra: { icon: "🦠", name: "Микра" },
  patan: { icon: "🔬", name: "Патан" },
  other: { icon: "📚", name: "Другое" }
};
let atState = null;
let atEntries = [];
let atBusy = false;
let atSyncStatus = "";
let atErr = "";
let atSelectedDate = localDateKey();
let atLastRenderDay = localDateKey();
let atShowBudgetEdit = false;
let atManagePresets = false;
let atEditPreset = null;
let atShowEmojiPicker = false;
let atCustomEmoji = "☕";
let atCustomLabel = "";
let atShowAdjustCur = false;
let atEditEntry = null;
let atTickTimer = null;
let atHbTimer = null;
let atDidInitialScroll = false;

function atDefaultState() {
  return {
    mode_active: false,
    current_kind: "study",
    current_label: "Учёба",
    current_emoji: "📚",
    current_subject: "mikra",
    current_note: "",
    current_started_at: new Date().toISOString(),
    study_synced_until: null,
    daily_away_budget_minutes: 180,
    presets: AT_DEFAULT_PRESETS.slice()
  };
}
function atGetState() {
  return atState || atDefaultState();
}
function atGetPresets() {
  const st = atGetState();
  return (Array.isArray(st.presets) && st.presets.length) ? st.presets : AT_DEFAULT_PRESETS;
}
function atDayBounds(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  return { start, end };
}
function atTodayParams() {
  const todayDate = localDateKey();
  const { start } = atDayBounds(todayDate);
  return { p_today_date: todayDate, p_today_start: new Date(start).toISOString() };
}
function atToDatetimeLocal(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
function atFromDatetimeLocal(str) {
  if (!str) return null;
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? null : dt.toISOString();
}
function atFmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sc = s % 60;
  const p = n => String(n).padStart(2, "0");
  return h > 0 ? (h + ":" + p(m) + ":" + p(sc)) : (p(m) + ":" + p(sc));
}
function atFmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + "с";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "м";
  const h = Math.floor(m / 60), rm = m % 60;
  return rm ? (h + "ч " + rm + "м") : (h + "ч");
}
function atFmtBudget(mins) {
  const m = Math.max(15, Math.round(mins || 180));
  const h = Math.floor(m / 60), rm = m % 60;
  return h ? (rm ? (h + "ч " + rm + "м") : (h + "ч")) : (rm + "м");
}
function atLoadCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(AT_CACHE_KEY) || "null");
    if (raw && raw.state) atState = raw.state;
    if (raw && Array.isArray(raw.entries)) atEntries = raw.entries;
  } catch (e) {}
}
function atSaveCache() {
  try {
    localStorage.setItem(AT_CACHE_KEY, JSON.stringify({ state: atState, entries: atEntries, ts: Date.now() }));
  } catch (e) {}
}
function atBroadcast(withExam) {
  try {
    if (!examLiveCh) startExamLive();
    if (examLiveCh) {
      examLiveCh.send({ type: "broadcast", event: "at_upd", payload: { from: AT_CLIENT_ID } }).catch(() => {});
      if (withExam && user) {
        examLiveCh.send({ type: "broadcast", event: "exam_upd", payload: { uid: user.id, from: AT_CLIENT_ID } }).catch(() => {});
      }
    }
  } catch (e) {}
}
function atApplyExamRows(examRows) {
  if (!Array.isArray(examRows) || !examRows.length) return;
  let allSess = loadIdxSessions();
  let lastEndMs = Number(localStorage.getItem("exam-last-study-end-v1") || 0) || 0;
  examRows.forEach(r => {
    if (!r || (r.subject !== "mikra" && r.subject !== "patan")) return;
    const tmrKey = r.subject === "mikra" ? "mikra-timer-v1" : "patan-timer-v1";
    try {
      const tx = JSON.parse(localStorage.getItem(tmrKey) || "{}");
      tx.sec = Number(r.study_seconds) || 0;
      if (r.study_today_date) {
        tx.todayDate = r.study_today_date;
        tx.todaySec = Number(r.study_seconds_today) || 0;
      }
      if (r.last_study_end_at) {
        const le = Date.parse(r.last_study_end_at) || 0;
        if (le > (tx.lastEnd || 0)) tx.lastEnd = le;
        if (le > lastEndMs) lastEndMs = le;
      }
      localStorage.setItem(tmrKey, JSON.stringify(tx));
    } catch (e) {}
    if (Array.isArray(r.sessions)) {
      allSess = allSess.filter(x => x && x.subj !== r.subject);
      r.sessions.forEach(x => {
        if (x && x.s && x.e && x.e > x.s) {
          allSess.push({ s: x.s, e: x.e, subj: r.subject, date: x.date || localDateKey(x.s) });
        }
      });
    }
  });
  const cut = Date.now() - 14 * 24 * 3600e3;
  const cleanSess = allSess.filter(x => x.e >= cut).sort((a, b) => a.s - b.s).slice(-200);
  try { localStorage.setItem("exam-sessions-v1", JSON.stringify(cleanSess)); } catch (e) {}
  if (lastEndMs) { try { localStorage.setItem("exam-last-study-end-v1", String(lastEndMs)); } catch (e) {} }
  if (showExamLead) loadExamLead(true);
  if (homeMounted && showDailyPlan && showIdxSess) renderHome();
}

function isUserTyping() {
  const ae = document.activeElement;
  return !!(ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA"));
}

async function atPullCloud(silent) {
  if (!sb || !user || !isAdmin) return;
  if (!silent) { atSyncStatus = "syncing"; atErr = ""; renderTimer(); }
  try {
    const sinceIso = new Date(Date.now() - 125 * 24 * 3600e3).toISOString();
    const [stRes, entRes] = await Promise.all([
      sb.from("admin_focus_state").select("*").eq("user_id", user.id).maybeSingle(),
      sb.from("admin_focus_entries")
        .select("*")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .gte("ended_at", sinceIso)
        .order("started_at", { ascending: true })
    ]);
    if (stRes.error) throw stRes.error;
    if (entRes.error) throw entRes.error;
    atState = stRes.data || atDefaultState();
    atEntries = entRes.data || [];
    atSyncStatus = "ok";
    atErr = "";
    atSaveCache();
  } catch (e) {
    atSyncStatus = "err";
    if (!silent) atErr = (e && e.message) || "Ошибка синхронизации";
  }
  if (!atEditEntry && !atShowAdjustCur && !atShowBudgetEdit && !atManagePresets && !atEditPreset && !isUserTyping()) renderTimer();
  else atTick();
}

async function atHeartbeat() {
  if (!sb || !user || !isAdmin) return;
  const st = atState;
  if (!st || !st.mode_active || st.current_kind !== "study") return;
  if (st.current_subject !== "mikra" && st.current_subject !== "patan") return;
  try {
    const { data, error } = await sb.rpc("admin_focus_heartbeat", atTodayParams());
    if (!error && data) {
      if (data.state) atState = data.state;
      if (data.exam_rows) atApplyExamRows(data.exam_rows);
      atSaveCache();
      atBroadcast(true);
    }
  } catch (e) {}
}

function atScrollCalRight() {
  requestAnimationFrame(() => {
    const w = document.getElementById("atCalWrap");
    if (w) w.scrollLeft = w.scrollWidth;
  });
}

async function atSwitch(modeActive, kind, label, emoji, subject, note) {
  if (!sb || !user || !isAdmin || atBusy) return;
  atBusy = true;
  atErr = "";
  atShowAdjustCur = false;
  renderTimer();
  try {
    const st = atGetState();
    const { data, error } = await sb.rpc("admin_focus_switch", {
      p_mode_active: !!modeActive,
      p_kind: kind || "study",
      p_label: label || (kind === "study" ? "Учёба" : kind === "sleep" ? "Сон" : "Отдых"),
      p_emoji: emoji || (kind === "study" ? "📚" : kind === "sleep" ? "😴" : "☕"),
      p_subject: subject || st.current_subject || "mikra",
      p_note: note || "",
      ...atTodayParams()
    });
    if (error) throw error;
    if (data && data.state) atState = data.state;
    if (data && data.entry) {
      atEntries = atEntries.filter(x => x.id !== data.entry.id);
      atEntries.push(data.entry);
      atEntries.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
    }
    if (data && data.exam_rows) atApplyExamRows(data.exam_rows);
    atSyncStatus = "ok";
    atSaveCache();
    atBroadcast(true);
  } catch (e) {
    atErr = (e && e.message) || "Не удалось переключить";
  }
  atBusy = false;
  renderTimer();
}

function atStartMode(kind, subj) {
  const st = atGetState();
  const s = subj || st.current_subject || "mikra";
  if (kind === "sleep") atSwitch(true, "sleep", "Сон", "😴", s, "");
  else atSwitch(true, "study", "Учёба", "📚", s, "");
}
function atStopMode() {
  if (!confirm("Выключить режим анти-таймера? Текущий отрезок сохранится.")) return;
  const st = atGetState();
  atSwitch(false, "study", "Учёба", "📚", st.current_subject || "mikra", "");
}
function atReturnToStudy(subj) {
  const st = atGetState();
  const s = subj || st.current_subject || "mikra";
  atSwitch(true, "study", "Учёба", "📚", s, "");
}
async function atSelectSubject(subj) {
  const st = atGetState();
  if (st.mode_active && st.current_kind === "study") {
    if (st.current_subject === subj) return;
    await atSwitch(true, "study", "Учёба", "📚", subj, "");
  } else {
    atState = Object.assign({}, st, { current_subject: subj });
    atSaveCache();
    renderTimer();
    if (sb && user && isAdmin) {
      sb.from("admin_focus_state").upsert({
        user_id: user.id,
        current_subject: subj,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" }).then(() => atBroadcast(false)).catch(() => {});
    }
  }
}
function atSwitchPreset(idx) {
  const presets = atGetPresets();
  const p = presets[idx];
  if (!p) return;
  const st = atGetState();
  if (st.mode_active && st.current_kind === p.kind && st.current_label === p.label) return;
  atSwitch(true, p.kind || "away", p.label, p.emoji || "☕", st.current_subject || "mikra", "");
}
async function atStartCustomAction(saveToPresets) {
  const inp = document.getElementById("atCustomInp");
  const raw = (inp ? inp.value : atCustomLabel).trim();
  if (!raw) {
    atErr = "Напиши название действия";
    renderTimer();
    return;
  }
  const label = raw.slice(0, 40);
  const emoji = atCustomEmoji || "☕";
  atCustomLabel = "";
  atShowEmojiPicker = false;
  if (saveToPresets) {
    const cur = atGetPresets().slice();
    if (!cur.some(x => x.label.toLowerCase() === label.toLowerCase())) {
      cur.push({ id: "c_" + Date.now().toString(36), label, emoji, kind: "away" });
      await atSavePresets(cur, true);
    }
  }
  const st = atGetState();
  await atSwitch(true, "away", label, emoji, st.current_subject || "mikra", "");
}
function atPickCustomEmoji(idx) {
  atCustomEmoji = AT_EMOJIS[idx] || "☕";
  atShowEmojiPicker = false;
  renderTimer();
}
async function atSavePresets(nextPresets, silent) {
  if (!sb || !user || !isAdmin) return;
  const st = atGetState();
  atState = Object.assign({}, st, { presets: nextPresets });
  atSaveCache();
  if (!silent) renderTimer();
  try {
    const { error } = await sb.from("admin_focus_state").upsert({
      user_id: user.id,
      presets: nextPresets,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (error) throw error;
    atBroadcast(false);
  } catch (e) {
    atErr = (e && e.message) || "Ошибка сохранения пресетов";
    if (!silent) renderTimer();
  }
}
function atToggleManagePresets() {
  atManagePresets = !atManagePresets;
  atEditPreset = null;
  atShowEmojiPicker = false;
  atErr = "";
  renderTimer();
}
function atOpenEditPreset(idx) {
  const p = atGetPresets()[idx];
  if (!p) return;
  if (atEditPreset && atEditPreset.idx === idx) {
    atEditPreset = null;
  } else {
    atEditPreset = {
      idx,
      id: p.id || ("p_" + idx),
      label: p.label || "",
      emoji: p.emoji || "☕",
      kind: p.kind === "sleep" ? "sleep" : "away"
    };
  }
  atErr = "";
  renderTimer();
  if (atEditPreset) {
    requestAnimationFrame(() => {
      const f = document.getElementById("atPrForm");
      if (f) f.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }
}
function atOpenNewPreset() {
  atEditPreset = { idx: -1, id: null, label: "", emoji: "☕", kind: "away" };
  atErr = "";
  renderTimer();
  requestAnimationFrame(() => {
    const f = document.getElementById("atPrForm");
    if (f) f.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const inp = document.getElementById("atPrLbl");
    if (inp) inp.focus();
  });
}
function atCancelEditPreset() {
  atEditPreset = null;
  atErr = "";
  renderTimer();
}
function atSyncPresetInputs() {
  if (!atEditPreset) return;
  const em = document.getElementById("atPrEm");
  const lb = document.getElementById("atPrLbl");
  if (em) atEditPreset.emoji = em.value;
  if (lb) atEditPreset.label = lb.value;
}
function atSetPresetKind(k) {
  if (!atEditPreset) return;
  atSyncPresetInputs();
  atEditPreset.kind = k === "sleep" ? "sleep" : "away";
  renderTimer();
}
function atPickPresetEmoji(idx) {
  if (!atEditPreset) return;
  atSyncPresetInputs();
  atEditPreset.emoji = AT_EMOJIS[idx] || "☕";
  renderTimer();
}
async function atSavePresetForm() {
  if (!atEditPreset) return;
  atSyncPresetInputs();
  const label = (atEditPreset.label || "").trim().slice(0, 40);
  if (!label) {
    atErr = "Напиши название пресета";
    renderTimer();
    return;
  }
  const kind = atEditPreset.kind === "sleep" ? "sleep" : "away";
  const emoji = (atEditPreset.emoji || "").trim().slice(0, 8) || (kind === "sleep" ? "😴" : "☕");
  const next = atGetPresets().map(x => Object.assign({}, x));
  if (atEditPreset.idx === -1) {
    next.push({ id: "p_" + Date.now().toString(36), label, emoji, kind });
  } else if (atEditPreset.idx >= 0 && atEditPreset.idx < next.length) {
    next[atEditPreset.idx] = {
      id: next[atEditPreset.idx].id || ("p_" + Date.now().toString(36)),
      label,
      emoji,
      kind
    };
  }
  atEditPreset = null;
  atErr = "";
  await atSavePresets(next, false);
}
async function atMovePreset(idx, delta) {
  const next = atGetPresets().map(x => Object.assign({}, x));
  const target = idx + delta;
  if (idx < 0 || idx >= next.length || target < 0 || target >= next.length) return;
  atSyncPresetInputs();
  const tmp = next[idx];
  next[idx] = next[target];
  next[target] = tmp;
  if (atEditPreset && atEditPreset.idx === idx) atEditPreset.idx = target;
  await atSavePresets(next, false);
}
function atDeletePreset(idx) {
  const cur = atGetPresets();
  if (cur.length <= 1) {
    atErr = "Должен остаться хотя бы один пресет";
    renderTimer();
    return;
  }
  const p = cur[idx];
  if (!p) return;
  if (!confirm("Удалить пресет «" + (p.emoji || "") + " " + p.label + "»?")) return;
  const next = cur.filter((_, i) => i !== idx);
  atEditPreset = null;
  atErr = "";
  atSavePresets(next, false);
}
function atResetPresets() {
  if (!confirm("Сбросить пресеты к стандартному списку?")) return;
  atEditPreset = null;
  atErr = "";
  atSavePresets(AT_DEFAULT_PRESETS.slice(), false);
}
async function atSaveBudget(mins) {
  const v = Math.max(15, Math.min(1440, Math.round(Number(mins) || 180)));
  const st = atGetState();
  atState = Object.assign({}, st, { daily_away_budget_minutes: v });
  atShowBudgetEdit = false;
  atSaveCache();
  renderTimer();
  if (!sb || !user || !isAdmin) return;
  try {
    const { error } = await sb.from("admin_focus_state").upsert({
      user_id: user.id,
      daily_away_budget_minutes: v,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (error) throw error;
    atBroadcast(false);
  } catch (e) {
    atErr = (e && e.message) || "Ошибка сохранения лимита";
    renderTimer();
  }
}

// Adjust currently running activity (backdate if forgot to tap in time)
function atToggleAdjustCur() {
  atShowAdjustCur = !atShowAdjustCur;
  atErr = "";
  renderTimer();
}
async function atBackdateCurrent(minsAgo) {
  if (!sb || !user || !isAdmin || atBusy) return;
  const st = atGetState();
  if (!st.mode_active) return;
  const baseMs = Date.parse(st.current_started_at) || Date.now();
  const newStartIso = new Date(baseMs - minsAgo * 60000).toISOString();
  await atApplyAdjustCurrent(newStartIso, true, st.current_label, st.current_emoji, st.current_subject, st.current_note || "");
}
async function atSaveAdjustCurrentForm() {
  const st = atGetState();
  const startEl = document.getElementById("atAdjStart");
  const trimEl = document.getElementById("atAdjTrim");
  const lblEl = document.getElementById("atAdjLbl");
  const emEl = document.getElementById("atAdjEm");
  const noteEl = document.getElementById("atAdjNote");
  const iso = atFromDatetimeLocal(startEl ? startEl.value : "");
  if (!iso) { atErr = "Укажи корректное время начала"; renderTimer(); return; }
  await atApplyAdjustCurrent(
    iso,
    trimEl ? !!trimEl.checked : true,
    lblEl ? lblEl.value : st.current_label,
    emEl ? emEl.value : st.current_emoji,
    st.current_subject,
    noteEl ? noteEl.value : ""
  );
}
async function atApplyAdjustCurrent(newStartIso, trimPrev, label, emoji, subject, note) {
  if (!sb || !user || !isAdmin || atBusy) return;
  atBusy = true;
  atErr = "";
  renderTimer();
  try {
    const { data, error } = await sb.rpc("admin_focus_adjust_current", {
      p_new_started_at: newStartIso,
      p_trim_prev: !!trimPrev,
      p_label: label || "",
      p_emoji: emoji || "",
      p_subject: subject || "mikra",
      p_note: note || "",
      ...atTodayParams()
    });
    if (error) throw error;
    if (data && data.state) atState = data.state;
    if (data && data.exam_rows) atApplyExamRows(data.exam_rows);
    atShowAdjustCur = false;
    atSaveCache();
    atBroadcast(true);
    await atPullCloud(true);
  } catch (e) {
    atErr = (e && e.message) || "Не удалось обновить время";
  }
  atBusy = false;
  renderTimer();
}

// Edit or manually add a past entry
function atOpenNewEntry() {
  const todayStr = localDateKey();
  const { start: dayStart } = atDayBounds(atSelectedDate);
  let eMs, sMs;
  if (atSelectedDate === todayStr) {
    eMs = Date.now();
    sMs = eMs - 30 * 60000;
  } else {
    sMs = dayStart + 10 * 3600e3;
    eMs = sMs + 30 * 60000;
  }
  atEditEntry = {
    id: null,
    kind: "away",
    label: "Отдых",
    emoji: "🛋",
    subject: atGetState().current_subject || "mikra",
    startLocal: atToDatetimeLocal(sMs),
    endLocal: atToDatetimeLocal(eMs),
    note: ""
  };
  atErr = "";
  renderTimer();
}
function atOpenEditEntryById(id) {
  const row = atEntries.find(x => x.id === id);
  if (!row) return;
  atEditEntry = {
    id: row.id,
    kind: row.kind,
    label: row.label,
    emoji: row.emoji,
    subject: row.subject || atGetState().current_subject || "mikra",
    startLocal: atToDatetimeLocal(Date.parse(row.started_at)),
    endLocal: atToDatetimeLocal(Date.parse(row.ended_at)),
    note: row.note || ""
  };
  atErr = "";
  renderTimer();
}
function atCancelEditEntry() {
  atEditEntry = null;
  atErr = "";
  renderTimer();
}
function atSetEditKind(k) {
  if (!atEditEntry) return;
  atSyncEditInputs();
  atEditEntry.kind = k;
  if (k === "study") { atEditEntry.label = "Учёба"; atEditEntry.emoji = "📚"; }
  else if (k === "sleep") { atEditEntry.label = "Сон"; atEditEntry.emoji = "😴"; }
  else if (atEditEntry.label === "Учёба" || atEditEntry.label === "Сон") { atEditEntry.label = "Отдых"; atEditEntry.emoji = "🛋"; }
  renderTimer();
}
function atSetEditSubj(s) {
  if (!atEditEntry) return;
  atSyncEditInputs();
  atEditEntry.subject = s;
  renderTimer();
}
function atApplyEditPreset(idx) {
  if (!atEditEntry) return;
  atSyncEditInputs();
  const p = atGetPresets()[idx];
  if (!p) return;
  atEditEntry.kind = p.kind || "away";
  atEditEntry.label = p.label;
  atEditEntry.emoji = p.emoji;
  renderTimer();
}
function atSyncEditInputs() {
  if (!atEditEntry) return;
  const l = document.getElementById("atEdLbl"), e = document.getElementById("atEdEm");
  const s = document.getElementById("atEdStart"), en = document.getElementById("atEdEnd"), n = document.getElementById("atEdNote");
  if (l) atEditEntry.label = l.value;
  if (e) atEditEntry.emoji = e.value;
  if (s) atEditEntry.startLocal = s.value;
  if (en) atEditEntry.endLocal = en.value;
  if (n) atEditEntry.note = n.value;
}
async function atSaveEntryForm() {
  if (!sb || !user || !isAdmin || !atEditEntry || atBusy) return;
  atSyncEditInputs();
  const sIso = atFromDatetimeLocal(atEditEntry.startLocal);
  const eIso = atFromDatetimeLocal(atEditEntry.endLocal);
  if (!sIso || !eIso || Date.parse(eIso) <= Date.parse(sIso)) {
    atErr = "Время окончания должно быть позже времени начала";
    renderTimer();
    return;
  }
  atBusy = true;
  atErr = "";
  renderTimer();
  try {
    const { data, error } = await sb.rpc("admin_focus_upsert_entry", {
      p_id: atEditEntry.id,
      p_kind: atEditEntry.kind,
      p_label: (atEditEntry.label || "").trim() || (atEditEntry.kind === "study" ? "Учёба" : atEditEntry.kind === "sleep" ? "Сон" : "Отдых"),
      p_emoji: (atEditEntry.emoji || "").trim() || (atEditEntry.kind === "study" ? "📚" : atEditEntry.kind === "sleep" ? "😴" : "☕"),
      p_subject: atEditEntry.kind === "study" ? (atEditEntry.subject || "mikra") : null,
      p_started_at: sIso,
      p_ended_at: eIso,
      p_note: (atEditEntry.note || "").trim(),
      ...atTodayParams()
    });
    if (error) throw error;
    if (data && data.entry) {
      atEntries = atEntries.filter(x => x.id !== data.entry.id);
      atEntries.push(data.entry);
      atEntries.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
    }
    if (data && data.exam_rows) atApplyExamRows(data.exam_rows);
    atEditEntry = null;
    atSaveCache();
    atBroadcast(true);
  } catch (e) {
    atErr = (e && e.message) || "Ошибка сохранения записи";
  }
  atBusy = false;
  renderTimer();
}
async function atDeleteEntryById(id) {
  if (!sb || !user || !isAdmin || atBusy) return;
  if (!confirm("Удалить эту запись?")) return;
  atBusy = true;
  atErr = "";
  renderTimer();
  try {
    const { data, error } = await sb.rpc("admin_focus_delete_entry", {
      p_id: id,
      p_today_date: localDateKey()
    });
    if (error) throw error;
    atEntries = atEntries.filter(x => x.id !== id);
    if (atEditEntry && atEditEntry.id === id) atEditEntry = null;
    if (data && data.exam_rows) atApplyExamRows(data.exam_rows);
    atSaveCache();
    atBroadcast(true);
  } catch (e) {
    atErr = (e && e.message) || "Не удалось удалить запись";
  }
  atBusy = false;
  renderTimer();
}

// Date navigation & aggregation
function atSelectDate(dateKey) {
  atSelectedDate = dateKey;
  atEditEntry = null;
  renderTimer();
}
function atShiftDate(delta) {
  const [y, m, d] = atSelectedDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const next = localDateKey(dt.getTime());
  const today = localDateKey();
  atSelectedDate = next > today ? today : next;
  atEditEntry = null;
  renderTimer();
}

function atBuildDayData(dateKey, nowMs) {
  const { start: dayStart, end: dayEnd } = atDayBounds(dateKey);
  const st = atGetState();
  const segments = [];
  let studyMs = 0, awayMs = 0, sleepMs = 0, studyCount = 0;
  const actionTotals = new Map();

  const pushClip = (item, isLive) => {
    const fs = Date.parse(item.started_at);
    const fe = isLive ? nowMs : Date.parse(item.ended_at);
    if (isNaN(fs) || isNaN(fe) || fe <= fs) return;
    const cs = Math.max(fs, dayStart);
    const ce = Math.min(fe, dayEnd);
    if (ce <= cs) return;
    const durMs = ce - cs;
    if (item.kind === "study") { studyMs += durMs; studyCount++; }
    else if (item.kind === "sleep") { sleepMs += durMs; }
    else { awayMs += durMs; }

    if (item.kind !== "study") {
      const k = item.kind + "|" + (item.label || "");
      const prev = actionTotals.get(k);
      if (prev) prev.ms += durMs;
      else actionTotals.set(k, { kind: item.kind, emoji: item.emoji || (item.kind === "sleep" ? "😴" : "☕"), label: item.label || "Отдых", ms: durMs });
    }
    segments.push({
      id: item.id || null,
      isLive: !!isLive,
      kind: item.kind,
      label: item.label,
      emoji: item.emoji,
      subject: item.subject || null,
      note: item.note || "",
      clipStart: cs,
      clipEnd: ce,
      fullStart: fs,
      fullEnd: fe,
      durMs,
      fullDurMs: fe - fs,
      spannedBefore: fs < dayStart,
      spannedAfter: !isLive && fe > dayEnd
    });
  };

  atEntries.forEach(e => pushClip(e, false));
  if (st.mode_active && st.current_started_at) {
    pushClip({
      id: null,
      kind: st.current_kind,
      label: st.current_label,
      emoji: st.current_emoji,
      subject: st.current_kind === "study" ? st.current_subject : null,
      note: st.current_note || "",
      started_at: st.current_started_at
    }, true);
  }
  segments.sort((a, b) => a.clipStart - b.clipStart);
  const byAction = Array.from(actionTotals.values()).sort((a, b) => b.ms - a.ms);
  return { dateKey, studyMs, awayMs, sleepMs, studyCount, segments, byAction };
}

function atBuildHeatmap(nowMs) {
  const st = atGetState();
  const budgetMs = (st.daily_away_budget_minutes || 180) * 60000;
  const map = {};
  const addSpan = (kind, fs, fe) => {
    if (isNaN(fs) || isNaN(fe) || fe <= fs) return;
    let cur = fs;
    let guard = 0;
    while (cur < fe && guard < 14) {
      guard++;
      const dk = localDateKey(cur);
      const { end: nextMid } = atDayBounds(dk);
      const segEnd = Math.min(fe, nextMid);
      const dt = segEnd - cur;
      if (!map[dk]) map[dk] = { studyMs: 0, awayMs: 0, sleepMs: 0, hasData: true };
      if (kind === "study") map[dk].studyMs += dt;
      else if (kind === "sleep") map[dk].sleepMs += dt;
      else map[dk].awayMs += dt;
      cur = segEnd;
    }
  };
  atEntries.forEach(e => addSpan(e.kind, Date.parse(e.started_at), Date.parse(e.ended_at)));
  if (st.mode_active && st.current_started_at) {
    addSpan(st.current_kind, Date.parse(st.current_started_at), nowMs);
  }

  const today = new Date(nowMs);
  const todayKey = localDateKey(nowMs);
  const totalWeeks = 16;
  const dow = (today.getDay() + 6) % 7;
  const endSun = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - dow));
  const startMon = new Date(endSun.getFullYear(), endSun.getMonth(), endSun.getDate() - totalWeeks * 7 + 1);

  const weeks = [];
  const cursor = new Date(startMon);
  for (let w = 0; w < totalWeeks; w++) {
    const col = [];
    for (let r = 0; r < 7; r++) {
      const key = localDateKey(cursor.getTime());
      const info = map[key] || { studyMs: 0, awayMs: 0, sleepMs: 0, hasData: false };
      let cls = "";
      if (info.hasData) {
        if (info.awayMs <= budgetMs * 0.5 && info.studyMs >= 1800000) cls = "c4";
        else if (info.awayMs <= budgetMs) cls = "c3";
        else if (info.awayMs <= budgetMs * 1.4) cls = "c2";
        else cls = "c1";
      }
      col.push({ date: key, isFuture: key > todayKey, cls, ...info });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(col);
  }

  let streak = 0;
  const sCur = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayInfo = map[todayKey];
  if (!todayInfo || !todayInfo.hasData) sCur.setDate(sCur.getDate() - 1);
  while (true) {
    const dk = localDateKey(sCur.getTime());
    const inf = map[dk];
    if (inf && inf.hasData && inf.awayMs <= budgetMs) {
      streak++;
      sCur.setDate(sCur.getDate() - 1);
    } else break;
  }

  return { weeks, streak, budgetMs };
}


function atFmtBnav(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + "с";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "м";
  const h = Math.floor(m / 60), rm = m % 60;
  return h + "ч" + (rm ? String(rm).padStart(2, "0") : "");
}

function atCalcTodayAwayMs(nowMs) {
  const { start: dayStart, end: dayEnd } = atDayBounds(localDateKey(nowMs));
  const st = atGetState();
  let awayMs = 0;
  const addClip = (kind, fs, fe) => {
    if (kind === "study" || kind === "sleep" || isNaN(fs) || isNaN(fe) || fe <= fs) return;
    const cs = Math.max(fs, dayStart), ce = Math.min(fe, dayEnd);
    if (ce > cs) awayMs += (ce - cs);
  };
  atEntries.forEach(e => addClip(e.kind, Date.parse(e.started_at), Date.parse(e.ended_at)));
  if (st.mode_active && st.current_started_at) {
    addClip(st.current_kind, Date.parse(st.current_started_at), nowMs);
  }
  return awayMs;
}

function renderTimerTopChrome() {
  const el = document.getElementById("atTopChrome");
  if (!el || !isAdmin) return;
  const curTheme = document.documentElement.getAttribute("data-theme");
  const isDark = curTheme === "dark" || (!curTheme && window.matchMedia("(prefers-color-scheme:dark)").matches);
  const st = atGetState();
  const syncTxt = atSyncStatus === "syncing" ? "⏳" : atSyncStatus === "err" ? "⚠️" : "☁️";
  const syncTitle = atSyncStatus === "syncing" ? "Синхронизация…" : atSyncStatus === "err" ? "Ошибка сети" : "Синхронизировано";
  el.innerHTML = `<div class="topbar">
    <div class="title-wrap">
      <h1>⚡ Анти-таймер</h1>
      <span class="adm-ico" title="Доступно только администратору" aria-label="Доступно только администратору">${ADM_ICO_SVG}</span>
      <span class="sync-pill" title="${syncTitle}">${syncTxt}</span>
    </div>
    <div class="topbar-r">
      ${st.mode_active ? `<button class="s" style="width:auto;padding:7px 11px;font-size:12.5px;color:var(--bad);border-color:color-mix(in srgb,var(--bad) 45%,var(--bd))" onclick="atStopMode()" ${atBusy ? "disabled" : ""}>⏹ Выкл</button>` : ""}
      <button class="s ico" onclick="atPullCloud(false)" title="Обновить из облака" ${atBusy ? "disabled" : ""}>🔄</button>
      <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
    </div>
  </div>`;
}

function renderRestrictedHtml(pageTitle, descText) {
  const curTheme = document.documentElement.getAttribute("data-theme");
  const isDark = curTheme === "dark" || (!curTheme && window.matchMedia("(prefers-color-scheme:dark)").matches);
  if (authLoading) {
    return `<div class="w-narrow">
      <div class="topbar">
        <button class="s back" onclick="switchMainView('home')">← Brainstorm</button>
        <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
      </div>
      <div class="c"><div class="mu">Проверка доступа…</div></div>
    </div>`;
  }
  return `<div class="w-narrow">
    <div class="topbar">
      <button class="s back" onclick="switchMainView('home')">← Brainstorm</button>
      <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
    </div>
    <div class="c">
      <h1>Доступ ограничен</h1>
      <div class="mu" style="margin-top:6px">${descText}</div>
      <button style="margin-top:14px" onclick="switchMainView('home')">Вернуться на главную</button>
    </div>
  </div>`;
}

function renderTimer() {
  const wrap = document.getElementById("viewTimer");
  if (!wrap) return;
  timerMounted = true;

  if (authLoading || !user || !isAdmin) {
    wrap.innerHTML = renderRestrictedHtml("Анти-таймер · Brainstorm", "Страница анти-таймера доступна только администратору. Войдите в аккаунт на главной странице Brainstorm.");
    syncDocTitle();
    return;
  }

  if (!document.getElementById("atBody")) {
    wrap.innerHTML = `<div id="atTopChrome"></div><div id="atBody"></div>`;
  }

  const st = atGetState();
  const now = Date.now();
  const todayStr = localDateKey(now);
  atLastRenderDay = todayStr;
  const curDur = st.mode_active ? Math.max(0, now - (Date.parse(st.current_started_at) || now)) : 0;
  renderTimerTopChrome();
  updateBnavBadges(now);
  syncDocTitle();

  const budgetMins = st.daily_away_budget_minutes || 180;
  const budgetMs = budgetMins * 60000;
  const td = atBuildDayData(todayStr, now);
  const selDay = atSelectedDate === todayStr ? td : atBuildDayData(atSelectedDate, now);
  const hm = atBuildHeatmap(now);
  const presets = atGetPresets();

  const curSubj = AT_SUBJ_META[st.current_subject] || AT_SUBJ_META.mikra;

  const ratio = td.awayMs / Math.max(1, budgetMs);
  const over = td.awayMs > budgetMs;
  const bColor = over ? "var(--bad)" : (ratio >= 0.7 ? "var(--mid)" : "var(--ok)");
  const awakeMs = td.studyMs + td.awayMs;
  const studyPct = awakeMs > 0 ? Math.round((td.studyMs / awakeMs) * 100) : 0;

  // 1) Hero Live State Card
  const subjButtons = ["mikra", "patan", "other"].map(sk => {
    const sm = AT_SUBJ_META[sk];
    const active = st.current_subject === sk;
    return `<button class="at-pill ${active ? (st.mode_active && st.current_kind === "study" ? "ok" : "on") : ""}" onclick="atSelectSubject('${sk}')" ${atBusy ? "disabled" : ""}>${sm.icon} ${sm.name}</button>`;
  }).join("");

  let adjustHtml = "";
  if (atShowAdjustCur && st.mode_active) {
    adjustHtml = `<div class="at-form">
      <div style="font-weight:700;margin-bottom:4px">✎ Исправить текущее действие</div>
      <div class="mu" style="font-size:12px;margin-bottom:8px">Забыл нажать вовремя? Сдвинь начало назад (предыдущая запись подрежется автоматически):</div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
        ${[5, 10, 15, 30, 60].map(m => `<button class="at-pill" onclick="atBackdateCurrent(${m})" ${atBusy ? "disabled" : ""}>−${m === 60 ? "1ч" : (m + "м")}</button>`).join("")}
      </div>
      <div class="at-form-row">
        <div>
          <label>Точное время начала</label>
          <input id="atAdjStart" type="datetime-local" value="${atToDatetimeLocal(Date.parse(st.current_started_at) || now)}">
        </div>
        ${st.current_kind !== "study" ? `<div>
          <label>Название и эмодзи</label>
          <div style="display:flex;gap:5px">
            <input id="atAdjEm" type="text" maxlength="4" value="${esc(st.current_emoji || "☕")}" style="width:50px;text-align:center">
            <input id="atAdjLbl" type="text" maxlength="40" value="${esc(st.current_label || "")}" style="flex:1">
          </div>
        </div>` : `<div>
          <label>Заметка (необязательно)</label>
          <input id="atAdjNote" type="text" maxlength="100" value="${esc(st.current_note || "")}" placeholder="Напр. билеты 1–5">
        </div>`}
      </div>
      ${st.current_kind !== "study" ? `<label>Заметка (необязательно)</label><input id="atAdjNote" type="text" maxlength="100" value="${esc(st.current_note || "")}" placeholder="Напр. завтрак, магазин">` : ""}
      <label style="display:flex;align-items:center;gap:6px;margin-top:9px;cursor:pointer;color:var(--tx)">
        <input id="atAdjTrim" type="checkbox" checked style="width:16px;height:16px;margin:0;accent-color:var(--ac)">
        <span>Подрезать конец предыдущей записи</span>
      </label>
      <div class="row" style="margin-top:10px">
        <button onclick="atSaveAdjustCurrentForm()" ${atBusy ? "disabled" : ""} style="padding:9px 12px;font-size:13.5px">Сохранить</button>
        <button class="s" onclick="atToggleAdjustCur()" style="padding:9px 12px;font-size:13.5px">Отмена</button>
      </div>
    </div>`;
  }

  let heroHtml = "";
  if (!st.mode_active) {
    heroHtml = `<div class="at-hero">
      <div style="font-weight:700;font-size:16px">Учёба по умолчанию</div>
      <div class="mu" style="font-size:13px;margin-top:4px">В основе ты учишься, а засекаешь только дела вне учёбы. Время учёбы синхронизируется с выбранным предметом.</div>
      <div class="at-subrow">${subjButtons}</div>
      <div class="row" style="margin-top:14px">
        <button class="ok" onclick="atStartMode('study')" ${atBusy ? "disabled" : ""} style="padding:11px 14px;font-size:14px">▶ Включить (учусь)</button>
        <button class="s" onclick="atStartMode('sleep')" ${atBusy ? "disabled" : ""} style="padding:11px 14px;font-size:14px;border-color:var(--slp);color:var(--slp)">😴 Пошёл спать</button>
      </div>
    </div>`;
  } else if (st.current_kind === "study") {
    heroHtml = `<div class="at-hero study" data-at-hero>
      <div style="display:flex;justify-content:center;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px">
        <span style="color:var(--ok);font-weight:700"><span class="live-dot"></span>Учусь сейчас</span>
        <span class="mu">· с ${fmtHM(Date.parse(st.current_started_at))}</span>
        <button class="at-mini-btn" onclick="atToggleAdjustCur()" title="Изменить время начала">✎ начало</button>
      </div>
      <div class="at-clock" style="color:var(--ok)" data-at-live-dur>${atFmtClock(curDur)}</div>
      <div class="at-subrow">${subjButtons}</div>
      <div class="mu" style="font-size:12px;margin-top:9px">Отвлекаешься? Нажми действие ниже — учёба сохранится автоматически ↓</div>
      ${adjustHtml}
    </div>`;
  } else if (st.current_kind === "sleep") {
    heroHtml = `<div class="at-hero sleep" data-at-hero>
      <div style="display:flex;justify-content:center;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px">
        <span style="color:var(--slp);font-weight:700">😴 Сон</span>
        <span class="mu">· с ${fmtHM(Date.parse(st.current_started_at))}</span>
        <button class="at-mini-btn" onclick="atToggleAdjustCur()" title="Изменить время начала">✎ начало</button>
      </div>
      <div class="at-clock" style="color:var(--slp)" data-at-live-dur>${atFmtClock(curDur)}</div>
      <button class="ok" onclick="atReturnToStudy()" ${atBusy ? "disabled" : ""} style="margin-top:10px;padding:11px 14px;font-size:14.5px">☀️ Проснулся — к учёбе (${curSubj.icon} ${curSubj.name})</button>
      <div class="mu" style="font-size:12px;margin-top:7px">Или нажми действие ниже (напр. 🚿 Душ / 🍳 Еда) — сон закроется сам</div>
      ${adjustHtml}
    </div>`;
  } else {
    const otherSubj = st.current_subject === "mikra" ? "patan" : "mikra";
    const om = AT_SUBJ_META[otherSubj];
    heroHtml = `<div class="at-hero away ${over ? "over" : ""}" data-at-hero>
      <div style="display:flex;justify-content:center;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px">
        <span style="color:${over ? "var(--bad)" : "var(--mid)"};font-weight:700">${esc(st.current_emoji || "☕")} ${esc(st.current_label || "Вне учёбы")}</span>
        <span class="mu">· с ${fmtHM(Date.parse(st.current_started_at))}</span>
        <button class="at-mini-btn" onclick="atToggleAdjustCur()" title="Изменить время начала">✎ начало</button>
      </div>
      <div class="at-clock" style="color:${over ? "var(--bad)" : "var(--mid)"}" data-at-live-dur>${atFmtClock(curDur)}</div>
      <button class="ok" onclick="atReturnToStudy()" ${atBusy ? "disabled" : ""} style="margin-top:10px;padding:11px 14px;font-size:14.5px">📚 Вернуться к учёбе (${curSubj.icon} ${curSubj.name})</button>
      <div class="at-subrow">
        <button class="at-pill" onclick="atReturnToStudy('${otherSubj}')" ${atBusy ? "disabled" : ""}>→ ${om.icon} ${om.name}</button>
        ${st.current_subject !== "other" ? `<button class="at-pill" onclick="atReturnToStudy('other')" ${atBusy ? "disabled" : ""}>→ 📚 Другое</button>` : ""}
      </div>
      ${adjustHtml}
    </div>`;
  }

  // 2) Motivational Daily Budget Card
  let budgetEditHtml = "";
  if (atShowBudgetEdit) {
    budgetEditHtml = `<div style="margin-top:10px;padding:10px;border-radius:11px;background:var(--bg);border:1px solid var(--bd)">
      <div style="font-size:12px;color:var(--mu);margin-bottom:7px">Дневной лимит времени вне учёбы (без сна):</div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
        ${[60, 90, 120, 150, 180, 240, 300].map(m => `<button class="at-pill ${budgetMins === m ? "on" : ""}" onclick="atSaveBudget(${m})">${atFmtBudget(m)}</button>`).join("")}
      </div>
      <div class="at-custom" style="margin-top:4px">
        <input id="atBudInp" type="number" min="15" max="1440" step="15" value="${budgetMins}" placeholder="Минут">
        <button onclick="atSaveBudget(document.getElementById('atBudInp').value)">Ок</button>
        <button class="s" onclick="atShowBudgetEdit=false;renderTimer()">✕</button>
      </div>
    </div>`;
  }

  const heroCardHtml = `<div class="c">
    ${heroHtml}
    <div class="at-kpis">
      <div class="at-kpi">
        <div class="lbl">Вне учёбы</div>
        <div class="val" style="color:${bColor}" data-at-today-away>${atFmtDur(td.awayMs)}</div>
        <div class="sub">лимит ${atFmtBudget(budgetMins)}</div>
      </div>
      <div class="at-kpi">
        <div class="lbl">Учёба</div>
        <div class="val" style="color:var(--ok)" data-at-today-study>${atFmtDur(td.studyMs)}</div>
        <div class="sub" data-at-today-pct>${awakeMs > 0 ? (studyPct + "% бодрств.") : "сегодня"}</div>
      </div>
      <div class="at-kpi">
        <div class="lbl">Сон</div>
        <div class="val" style="color:var(--slp)" data-at-today-sleep>${atFmtDur(td.sleepMs)}</div>
        <div class="sub">отдельно</div>
      </div>
    </div>
    <div class="at-bbar"><i data-at-budget-fill style="width:${Math.min(100, Math.round(ratio * 100))}%;background:${bColor}"></i></div>
    <div class="at-bmeta">
      <span data-at-budget-note style="color:${bColor};font-weight:600">${over ? ("⚠️ Превышен на " + atFmtDur(td.awayMs - budgetMs)) : ("🔥 Осталось " + atFmtDur(budgetMs - td.awayMs) + " в лимите")}</span>
      <button class="at-mini-btn" style="border-color:var(--bd);color:var(--tx);padding:3px 9px" onclick="atShowBudgetEdit=!atShowBudgetEdit;renderTimer()">🎯 Лимит: ${atFmtBudget(budgetMins)}</button>
    </div>
    ${budgetEditHtml}
  </div>`;

  // 3) Quick Action Switcher Card
  const presetChips = presets.map((p, idx) => {
    const isCur = st.mode_active && st.current_kind === p.kind && st.current_label === p.label;
    const isSlp = p.kind === "sleep";
    if (atManagePresets) {
      const isEd = atEditPreset && atEditPreset.idx === idx;
      return `<button class="at-chip mng ${isSlp ? "slp" : ""} ${isEd ? "ed" : ""}" onclick="atOpenEditPreset(${idx})" title="Нажмите, чтобы изменить пресет">${esc(p.emoji)} ${esc(p.label)} <span class="at-chip-ed">✎</span></button>`;
    }
    return `<button class="at-chip ${isSlp ? "slp" : ""} ${isCur ? "cur" : ""}" onclick="atSwitchPreset(${idx})" ${atBusy ? "disabled" : ""}>${esc(p.emoji)} ${esc(p.label)}</button>`;
  }).join("") + (atManagePresets
    ? `<button class="at-chip add-new ${atEditPreset && atEditPreset.idx === -1 ? "ed" : ""}" onclick="atOpenNewPreset()" title="Добавить новый пресет">+ Новый</button>`
    : "");

  let presetEditorHtml = "";
  if (atManagePresets && atEditPreset) {
    const ep = atEditPreset;
    const isNew = ep.idx === -1;
    const canLeft = !isNew && ep.idx > 0;
    const canRight = !isNew && ep.idx < presets.length - 1;
    const canDel = !isNew && presets.length > 1;
    presetEditorHtml = `<div class="at-form" id="atPrForm">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
        <b>${isNew ? "+ Новый пресет" : "✎ Изменить пресет"}</b>
        ${!isNew ? `<div style="display:flex;gap:4px">
          <button class="at-mini-btn" style="background:var(--soft);color:var(--tx)" onclick="atMovePreset(${ep.idx},-1)" ${canLeft ? "" : "disabled"} title="Переместить влево">←</button>
          <button class="at-mini-btn" style="background:var(--soft);color:var(--tx)" onclick="atMovePreset(${ep.idx},1)" ${canRight ? "" : "disabled"} title="Переместить вправо">→</button>
        </div>` : ""}
      </div>
      <div style="display:flex;gap:7px;align-items:center">
        <input id="atPrEm" type="text" maxlength="8" value="${esc(ep.emoji)}" oninput="if(atEditPreset)atEditPreset.emoji=this.value" style="width:62px;text-align:center;font-size:20px;padding:6px" title="Эмодзи">
        <input id="atPrLbl" type="text" maxlength="40" value="${esc(ep.label)}" oninput="if(atEditPreset)atEditPreset.label=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault();atSavePresetForm();}else if(event.key==='Escape'){atCancelEditPreset();}" placeholder="Название пресета" style="flex:1">
      </div>
      <div class="at-em-grid" style="max-height:142px;overflow-y:auto">
        ${AT_EMOJIS.map((em, i) => `<button class="at-em-btn ${ep.emoji === em ? "on" : ""}" onclick="atPickPresetEmoji(${i})">${em}</button>`).join("")}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
        <button class="at-pill ${ep.kind !== "sleep" ? "on" : ""}" onclick="atSetPresetKind('away')">☕ Вне учёбы (в лимит)</button>
        <button class="at-pill ${ep.kind === "sleep" ? "slp" : ""}" style="${ep.kind === "sleep" ? "box-shadow:0 0 0 2px var(--slp)" : ""}" onclick="atSetPresetKind('sleep')">😴 Сон (отдельно)</button>
      </div>
      <div class="row" style="margin-top:12px">
        <button onclick="atSavePresetForm()" style="padding:10px 14px;font-size:14px">${isNew ? "Добавить" : "Сохранить"}</button>
        <button class="s" onclick="atCancelEditPreset()" style="padding:10px 14px;font-size:14px">Отмена</button>
        ${!isNew ? `<button class="s" onclick="atDeletePreset(${ep.idx})" ${canDel ? "" : "disabled"} style="padding:10px 12px;font-size:14px;color:var(--bad);flex:none" title="${canDel ? "Удалить пресет" : "Нельзя удалить последний пресет"}">🗑</button>` : ""}
      </div>
    </div>`;
  }

  const emojiPickerHtml = !atManagePresets && atShowEmojiPicker
    ? `<div class="at-em-grid">${AT_EMOJIS.map((em, i) => `<button class="at-em-btn ${atCustomEmoji === em ? "on" : ""}" onclick="atPickCustomEmoji(${i})">${em}</button>`).join("")}</div>`
    : "";

  const actionsCardHtml = `<div class="c">
    <div class="at-sec-hdr">
      <span>${atManagePresets ? "⚙ Редактирование пресетов" : "⚡ Засечь действие"}</span>
      <div style="display:flex;gap:5px;align-items:center">
        ${atManagePresets ? `<button class="at-mini-btn" style="background:var(--soft);color:var(--tx)" onclick="atResetPresets()">Сбросить</button>` : ""}
        <button class="at-mini-btn" style="${atManagePresets ? "background:var(--ac);color:var(--on)" : "background:var(--soft);color:var(--tx)"}" onclick="atToggleManagePresets()">${atManagePresets ? "Готово" : "⚙ Пресеты"}</button>
      </div>
    </div>
    ${atManagePresets ? `<div class="mu" style="font-size:12.5px;margin-bottom:10px">Нажми на пресет, чтобы изменить название, эмодзи, тип или порядок</div>` : ""}
    <div class="at-presets">${presetChips}</div>
    ${presetEditorHtml}
    ${!atManagePresets ? `<div class="at-custom">
      <button class="s" style="padding:8px 10px;font-size:16px" onclick="atShowEmojiPicker=!atShowEmojiPicker;renderTimer()" title="Выбрать эмодзи">${esc(atCustomEmoji)}</button>
      <input id="atCustomInp" type="text" maxlength="40" value="${esc(atCustomLabel)}" oninput="atCustomLabel=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault();atStartCustomAction(false);}" placeholder="Своё действие (чай, магазин...)">
      <button onclick="atStartCustomAction(false)" ${atBusy ? "disabled" : ""} title="Запустить сейчас">▶</button>
      <button class="s" onclick="atStartCustomAction(true)" ${atBusy ? "disabled" : ""} title="Сохранить в пресеты и запустить">+</button>
    </div>` : ""}
    ${emojiPickerHtml}
  </div>`;

  // 4) Calendar Heatmap Card
  const calCols = hm.weeks.map(col => `<div class="at-cal-col">${col.map(c => {
    const tip = c.hasData
      ? `${c.date}: Учёба ${atFmtDur(c.studyMs)} · Вне учёбы ${atFmtDur(c.awayMs)} · Сон ${atFmtDur(c.sleepMs)}`
      : `${c.date}: нет записей`;
    const selCls = c.date === atSelectedDate ? " sel" : "";
    return `<button class="at-cell ${c.cls}${selCls}" ${c.isFuture ? "disabled" : `onclick="atSelectDate('${c.date}')"`} title="${esc(tip)}"></button>`;
  }).join("")}</div>`).join("");

  const calCardHtml = `<div class="c">
    <div class="at-sec-hdr">
      <span>📅 Календарь (16 недель)</span>
      <span style="font-size:12.5px;color:${hm.streak ? "var(--ok)" : "var(--mu)"};font-weight:700">🔥 В лимите: ${hm.streak} дн.</span>
    </div>
    <div class="at-cal-wrap" id="atCalWrap">
      <div class="at-cal">
        <div class="at-cal-days"><span>Пн</span><span>Ср</span><span>Пт</span><span>Вс</span></div>
        ${calCols}
      </div>
    </div>
    <div class="at-legend">
      <span>Нажми на день, чтобы открыть его сессии</span>
      <span style="display:inline-flex;align-items:center;gap:5px">
        <span class="sq" style="background:rgba(148,163,184,.16)"></span>нет
        <span class="sq" style="background:#16a34a"></span>≤50%
        <span class="sq" style="background:rgba(34,197,94,.5)"></span>в лимите
        <span class="sq" style="background:rgba(245,158,11,.7)"></span>выше
        <span class="sq" style="background:rgba(239,68,68,.78)"></span>много
      </span>
    </div>
  </div>`;

  // 5) Selected Day 24h Timeline & Sessions Card
  const selDateLbl = new Date(atSelectedDate + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
  const { start: selStartMs } = atDayBounds(atSelectedDate);
  const barBlocks = selDay.segments.map(seg => {
    const leftPct = Math.max(0, ((seg.clipStart - selStartMs) / 86400000) * 100);
    const widthPct = Math.max(0.8, (seg.durMs / 86400000) * 100);
    const col = seg.kind === "study" ? "var(--ok)" : seg.kind === "sleep" ? "var(--slp)" : "var(--mid)";
    const tip = `${seg.label} (${fmtHM(seg.clipStart)}–${seg.isLive ? "…" : fmtHM(seg.clipEnd)} · ${atFmtDur(seg.durMs)})`;
    return `<i style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;background:${col}" title="${esc(tip)}"></i>`;
  }).join("");

  const actionTagsHtml = selDay.byAction.length
    ? `<div class="at-tags">${selDay.byAction.map(a => `<span class="at-tag" style="${a.kind === "sleep" ? "border-color:color-mix(in srgb,var(--slp) 40%,var(--bd));color:var(--slp)" : ""}">${esc(a.emoji)} ${esc(a.label)} <b>${atFmtDur(a.ms)}</b></span>`).join("")}</div>`
    : "";

  const rowsHtml = selDay.segments.length
    ? `<div class="at-rows">${selDay.segments.map(seg => {
        const sm = seg.subject ? AT_SUBJ_META[seg.subject] : null;
        const subjTag = seg.kind === "study" && sm ? ` <span class="mu" style="font-size:11.5px">(${sm.icon} ${sm.name})</span>` : "";
        const timeStr = (seg.spannedBefore ? "00:00" : fmtHM(seg.clipStart)) + "–" + (seg.isLive ? "…" : (seg.spannedAfter ? "24:00" : fmtHM(seg.clipEnd)));
        const spanHint = (seg.spannedBefore || seg.spannedAfter) ? ` <span class="mu" style="font-size:11px">(всего ${atFmtDur(seg.fullDurMs)})</span>` : "";
        const noteHint = seg.note ? ` <span class="mu" style="font-size:11.5px">· ${esc(seg.note)}</span>` : "";
        const durColor = seg.kind === "study" ? "var(--ok)" : seg.kind === "sleep" ? "var(--slp)" : "var(--mid)";
        const acts = seg.isLive
          ? `<button class="at-mini-btn" onclick="atToggleAdjustCur()" title="Изменить начало">✎</button>`
          : `<button class="at-mini-btn" onclick="atOpenEditEntryById('${esc(seg.id)}')" title="Редактировать">✎</button><button class="at-mini-btn" onclick="atDeleteEntryById('${esc(seg.id)}')" title="Удалить" style="color:var(--bad)">🗑</button>`;
        return `<div class="at-row ${seg.kind}${seg.isLive ? " live" : ""}">
          <div style="min-width:0">
            <div><b>${esc(seg.emoji || (seg.kind === "study" ? "📚" : seg.kind === "sleep" ? "😴" : "☕"))} ${esc(seg.label)}</b>${subjTag}${seg.isLive ? ` <span style="color:var(--ok);font-size:11.5px;font-weight:700">· сейчас</span>` : ""}</div>
            <div class="mu" style="font-size:11.5px;font-variant-numeric:tabular-nums">${timeStr}${spanHint}${noteHint}</div>
          </div>
          <div class="at-row-acts">
            <b style="color:${durColor};font-variant-numeric:tabular-nums;white-space:nowrap"${seg.isLive ? " data-at-live-row" : ""}>${atFmtDur(seg.durMs)}</b>
            ${acts}
          </div>
        </div>`;
      }).join("")}</div>`
    : `<div class="mu" style="font-size:13px;text-align:center;padding:18px 8px">За этот день записей пока нет.</div>`;

  let editFormHtml = "";
  if (atEditEntry) {
    const ed = atEditEntry;
    const kindBtns = [["study","📚 Учёба"],["away","☕ Вне учёбы"],["sleep","😴 Сон"]].map(([k, lbl]) =>
      `<button class="at-pill ${ed.kind === k ? "on" : ""}" onclick="atSetEditKind('${k}')">${lbl}</button>`
    ).join("");
    const edSubjBtns = ed.kind === "study"
      ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:7px">${["mikra","patan","other"].map(sk => {
          const sm = AT_SUBJ_META[sk];
          return `<button class="at-pill ${ed.subject === sk ? "ok" : ""}" onclick="atSetEditSubj('${sk}')">${sm.icon} ${sm.name}</button>`;
        }).join("")}</div>`
      : `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:7px">${presets.map((p, idx) => `<button class="at-pill ${ed.label === p.label ? "on" : ""}" style="padding:4px 9px;font-size:12px" onclick="atApplyEditPreset(${idx})">${esc(p.emoji)} ${esc(p.label)}</button>`).join("")}</div>
         <div style="display:flex;gap:6px;margin-top:7px">
           <input id="atEdEm" type="text" maxlength="4" value="${esc(ed.emoji)}" style="width:50px;text-align:center">
           <input id="atEdLbl" type="text" maxlength="40" value="${esc(ed.label)}" placeholder="Название действия" style="flex:1">
         </div>`;
    editFormHtml = `<div class="at-form">
      <div style="font-weight:700;margin-bottom:7px">${ed.id ? "✎ Редактировать запись" : "+ Добавить запись вручную"}</div>
      <div style="display:flex;gap:5px;flex-wrap:wrap">${kindBtns}</div>
      ${edSubjBtns}
      <div class="at-form-row">
        <div><label>Начало</label><input id="atEdStart" type="datetime-local" value="${ed.startLocal}"></div>
        <div><label>Конец</label><input id="atEdEnd" type="datetime-local" value="${ed.endLocal}"></div>
      </div>
      <label>Заметка (необязательно)</label>
      <input id="atEdNote" type="text" maxlength="120" value="${esc(ed.note || "")}" placeholder="Комментарий...">
      <div class="row" style="margin-top:10px">
        <button onclick="atSaveEntryForm()" ${atBusy ? "disabled" : ""} style="padding:9px 12px;font-size:13.5px">Сохранить</button>
        <button class="s" onclick="atCancelEditEntry()" style="padding:9px 12px;font-size:13.5px">Отмена</button>
        ${ed.id ? `<button class="s" onclick="atDeleteEntryById('${esc(ed.id)}')" style="padding:9px 11px;font-size:13.5px;border-color:var(--bad);color:var(--bad);flex:none">🗑</button>` : ""}
      </div>
    </div>`;
  }

  const dayCardHtml = `<div class="c">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <div>
        <div style="font-size:15px;font-weight:700;text-transform:capitalize">${esc(selDateLbl)}</div>
        <div class="mu" style="font-size:12px;font-variant-numeric:tabular-nums;margin-top:2px">
          Учёба: <b style="color:var(--ok)"${atSelectedDate === todayStr ? " data-at-sel-study" : ""}>${atFmtDur(selDay.studyMs)}</b> (${selDay.studyCount}) ·
          Вне учёбы: <b style="color:${selDay.awayMs > budgetMs ? "var(--bad)" : "var(--mid)"}"${atSelectedDate === todayStr ? " data-at-sel-away" : ""}>${atFmtDur(selDay.awayMs)}</b> ·
          Сон: <b style="color:var(--slp)"${atSelectedDate === todayStr ? " data-at-sel-sleep" : ""}>${atFmtDur(selDay.sleepMs)}</b>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:5px">
        <button class="s" style="width:auto;margin:0;padding:5px 9px;font-size:13px" onclick="atShiftDate(-1)" title="Предыдущий день">‹</button>
        <button class="s" style="width:auto;margin:0;padding:5px 10px;font-size:12px;${atSelectedDate === todayStr ? "border-color:var(--ac);color:var(--ac);font-weight:700" : ""}" onclick="atSelectDate('${todayStr}')">Сегодня</button>
        <button class="s" style="width:auto;margin:0;padding:5px 9px;font-size:13px" onclick="atShiftDate(1)" ${atSelectedDate >= todayStr ? "disabled" : ""} title="Следующий день">›</button>
        <button class="s" style="width:auto;margin:0;padding:5px 10px;font-size:12px;border-color:var(--ac);color:var(--ac);font-weight:700" onclick="atOpenNewEntry()" title="Добавить запись вручную">+ Запись</button>
      </div>
    </div>
    <div class="at-bar24">${barBlocks}</div>
    <div class="at-bar24-lbls"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
    ${actionTagsHtml}
    ${editFormHtml}
    ${rowsHtml}
  </div>`;

  const viewTimerEl = document.getElementById("atBody");
  if (viewTimerEl) {
    viewTimerEl.innerHTML = `
      ${atErr ? `<div class="err">${esc(atErr)}</div>` : ""}
      <div class="at-grid">
        <div class="at-col">
          ${heroCardHtml}
          ${actionsCardHtml}
        </div>
        <div class="at-col">
          ${calCardHtml}
          ${dayCardHtml}
        </div>
      </div>
    `;
  }

  if (!atDidInitialScroll && activeMainView === "timer") {
    atDidInitialScroll = true;
    atScrollCalRight();
  }
}

function atTick() {
  if (!isAdmin) return;
  const now = Date.now();
  const todayStr = localDateKey(now);
  if (todayStr !== atLastRenderDay) {
    if (atSelectedDate === atLastRenderDay) atSelectedDate = todayStr;
    atLastRenderDay = todayStr;
    if (timerMounted) renderTimer();
    updateBnavBadges(now);
    return;
  }
  discCheckRollover();
  updateBnavBadges(now);
  syncDocTitle();

  const st = atGetState();
  if (!st.mode_active || !timerMounted || activeMainView !== "timer") return;

  const curDur = Math.max(0, now - (Date.parse(st.current_started_at) || now));
  const td = atBuildDayData(todayStr, now);
  const budgetMs = (st.daily_away_budget_minutes || 180) * 60000;

  const clk = document.querySelector("#viewTimer [data-at-live-dur]");
  if (clk) clk.textContent = atFmtClock(curDur);
  const liveRow = document.querySelector("#viewTimer [data-at-live-row]");
  if (liveRow) liveRow.textContent = atFmtDur(curDur);

  const elAway = document.querySelector("#viewTimer [data-at-today-away]");
  const elStudy = document.querySelector("#viewTimer [data-at-today-study]");
  const elSleep = document.querySelector("#viewTimer [data-at-today-sleep]");
  const elPct = document.querySelector("#viewTimer [data-at-today-pct]");
  const elFill = document.querySelector("#viewTimer [data-at-budget-fill]");
  const elNote = document.querySelector("#viewTimer [data-at-budget-note]");
  const hero = document.querySelector("#viewTimer [data-at-hero]");

  const ratio = td.awayMs / Math.max(1, budgetMs);
  const over = td.awayMs > budgetMs;
  const bColor = over ? "var(--bad)" : (ratio >= 0.7 ? "var(--mid)" : "var(--ok)");
  const awakeMs = td.studyMs + td.awayMs;
  const studyPct = awakeMs > 0 ? Math.round((td.studyMs / awakeMs) * 100) : 0;

  if (elAway) { elAway.textContent = atFmtDur(td.awayMs); elAway.style.color = bColor; }
  if (elStudy) elStudy.textContent = atFmtDur(td.studyMs);
  if (elSleep) elSleep.textContent = atFmtDur(td.sleepMs);
  if (elPct) elPct.textContent = awakeMs > 0 ? (studyPct + "% бодрств.") : "сегодня";
  if (elFill) {
    elFill.style.width = Math.min(100, Math.round(ratio * 100)) + "%";
    elFill.style.background = bColor;
  }
  if (elNote) {
    elNote.style.color = bColor;
    elNote.textContent = over
      ? ("⚠️ Превышен на " + atFmtDur(td.awayMs - budgetMs))
      : ("🔥 Осталось " + atFmtDur(budgetMs - td.awayMs) + " в лимите");
  }
  if (hero && st.current_kind === "away") {
    hero.classList.toggle("over", over);
  }
  if (atSelectedDate === todayStr) {
    const ss = document.querySelector("#viewTimer [data-at-sel-study]");
    const sa = document.querySelector("#viewTimer [data-at-sel-away]");
    const sl = document.querySelector("#viewTimer [data-at-sel-sleep]");
    if (ss) ss.textContent = atFmtDur(td.studyMs);
    if (sa) { sa.textContent = atFmtDur(td.awayMs); sa.style.color = over ? "var(--bad)" : "var(--mid)"; }
    if (sl) sl.textContent = atFmtDur(td.sleepMs);
  }
}

// ==========================================
// DISCIPLINE DIARY FULL CONTROLLER
// ==========================================
const DISC_LS_KEY = "disc";
const DISC_V = [
  ["Воздержание","Ешьте не до отвала; пейте не до опьянения."],
  ["Молчание","Говорите только то, что принесёт пользу другим или вам."],
  ["Порядок","Каждой вещи своё место, каждому делу своё время."],
  ["Решительность","Решив сделать нужное, делайте без отступлений."],
  ["Бережливость","Тратьте только на благо себе или другим."],
  ["Трудолюбие","Не теряйте времени. Занимайтесь полезным."],
  ["Искренность","Не обманывайте. Мыслите честно и говорите так же."],
  ["Справедливость","Никому не вредите ни делом, ни бездействием."],
  ["Умеренность","Избегайте крайностей и не копите обиды."],
  ["Чистота","Держите в чистоте тело, одежду и жилище."],
  ["Спокойствие","Не волнуйтесь из-за мелочей и неизбежного."],
  ["Целомудрие","Берегите свои силы, покой и доброе имя, своё и чужое."],
  ["Смирение","Подражайте Иисусу и Сократу."]
];
const DISC_GROUPS = [["m","Утро"],["d","День"],["e","Вечер"],["n","Не делаю"]];
const DISC_DEF = {
  m:["Встать по первому будильнику","Стакан воды","Зарядка 15 минут","Заправить кровать","Составить план дня"],
  d:["Глубокая работа 2 часа","Движение или тренировка","Читать 20 страниц","Учёба или навык"],
  e:["Порядок на месте","Приготовить всё на завтра","Подвести итог дня","Лечь до 23:00"],
  n:["Телефон в первый час после сна","Бесцельная лента соцсетей","Сладкое и фастфуд","Откладывать главное дело"]
};
const DISC_CREED = "Дисциплина выше настроения.\nСначала главное, потом приятное.\nПропустил раз: вернись сегодня же.";
const DISC_DOC_RE = /^(config|d-\d{4}-\d{2}-\d{2})$/;

const discIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const discParse = s => new Date(s + "T12:00");
const discAdd = (s, n) => { const d = discParse(s); d.setDate(d.getDate() + n); return discIso(d); };
const discMonday = s => discAdd(s, -((discParse(s).getDay() + 6) % 7));
const discFmt = (s, o) => discParse(s).toLocaleDateString("ru-RU", o);

let discStore = {};
function discLoadLocal() {
  try { discStore = JSON.parse(localStorage.getItem(DISC_LS_KEY) || "{}") || {}; } catch (e) { discStore = {}; }
}
discLoadLocal();

let discReady = false;
let discSyncStatus = "";
let discStatusText = "Загружаю записи…";
const discDirty = new Set();
const discTimers = {};
const discChain = {};

let discToday = discIso(new Date());
let discSel = discToday;
let discWk = discMonday(discToday);
let discMode = "h";
let discTab = "today";

const discGet = (doc, k, def) => (discStore[doc] && discStore[doc][k] && ("v" in discStore[doc][k])) ? discStore[doc][k].v : def;
function discSaveLocal() {
  try { localStorage.setItem(DISC_LS_KEY, JSON.stringify(discStore)); } catch (e) {}
}
function discSetStatus(t) {
  discStatusText = t;
  const el = document.getElementById("discStatus");
  if (el) el.textContent = t;
}
function discBroadcast(doc) {
  try {
    if (!examLiveCh) startExamLive();
    if (examLiveCh) examLiveCh.send({ type: "broadcast", event: "disc_upd", payload: { from: AT_CLIENT_ID, doc } }).catch(() => {});
  } catch (e) {}
}
function discSet(doc, k, v) {
  if (!discStore[doc]) discStore[doc] = {};
  discStore[doc][k] = { v, t: Date.now() };
  discSaveLocal();
  discPush(doc);
  updateBnavBadges();
}
function discPush(doc) {
  if (!DISC_DOC_RE.test(doc)) return;
  discDirty.add(doc);
  if (!sb || !user || !isAdmin || !discReady) return;
  discSyncStatus = "syncing";
  renderDiscTopChrome();
  clearTimeout(discTimers[doc]);
  discTimers[doc] = setTimeout(() => {
    discChain[doc] = (discChain[doc] || Promise.resolve()).then(async () => {
      const payload = discStore[doc] || {};
      const { error } = await sb.from("admin_discipline_docs").upsert({
        user_id: user.id,
        doc_id: doc,
        data: payload,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id,doc_id" });
      if (error) throw error;
      discDirty.delete(doc);
      discSyncStatus = "ok";
      discSetStatus("Сохранено в облаке");
      renderDiscTopChrome();
      discBroadcast(doc);
    }).catch(() => {
      discSyncStatus = "err";
      discSetStatus("Не удалось сохранить в облако. Запись осталась на этом устройстве.");
      renderDiscTopChrome();
    });
  }, 600);
}
async function discPullCloud(silent) {
  if (!sb || !user || !isAdmin) return;
  if (!silent) { discSyncStatus = "syncing"; renderDiscTopChrome(); }
  try {
    const { data, error } = await sb.from("admin_discipline_docs")
      .select("doc_id, data")
      .eq("user_id", user.id);
    if (error) throw error;
    let changed = false;
    const remote = {};
    for (const row of (data || [])) {
      const r = (row.data && typeof row.data === "object") ? row.data : {};
      remote[row.doc_id] = r;
      if (!discStore[row.doc_id]) discStore[row.doc_id] = {};
      const l = discStore[row.doc_id];
      for (const k in r) {
        if (r[k] && typeof r[k] === "object" && "v" in r[k] && (!l[k] || (r[k].t || 0) > (l[k].t || 0))) {
          l[k] = { v: r[k].v, t: r[k].t || 0 };
          changed = true;
        }
      }
    }
    const wasReady = discReady;
    discReady = true;
    for (const doc in discStore) {
      if (!DISC_DOC_RE.test(doc)) continue;
      const locDoc = discStore[doc] || {};
      const remDoc = remote[doc] || {};
      const hasNewer = discDirty.has(doc) || Object.keys(locDoc).some(k => locDoc[k] && !((remDoc[k] && remDoc[k].t) >= (locDoc[k].t || 0)));
      if (hasNewer) discPush(doc);
    }
    discSyncStatus = "ok";
    discSetStatus("Записи сохраняются в облаке");
    if (changed) discSaveLocal();
    renderDiscTopChrome();
    if ((changed || !wasReady) && !isUserTyping()) discRender();
  } catch (e) {
    discSyncStatus = "err";
    discSetStatus("Облако недоступно. Записи хранятся на этом устройстве.");
    renderDiscTopChrome();
  }
}

const discGroups = () => discGet("config", "groups", DISC_GROUPS.map(([id, t]) => ({ id, t })));
const discVirtues = () => discGet("config", "virtues", DISC_V.map(([t, d], i) => ({ id: "v" + i, t, d })));
const discPrios = () => discGet("config", "prios", ["Самое важное", "Второе по важности", "Третье"].map((t, i) => ({ id: "p" + i, t })));
const discQuestions = () => discGet("config", "questions", [["goal", "Какое добро я сделаю сегодня?"], ["good", "Что хорошего я сделал?"], ["fix", "Что исправлю завтра?"]].map(([id, t]) => ({ id, t })));
const discSections = () => discGet("config", "sections", [["creed", "Мои правила"], ["prios", "Главное на день"], ["habits", "Привычки"], ["virtue", "Добродетель недели"], ["faults", "Где оступился"], ["summary", "Итог дня"]].map(([id, t]) => ({ id, t, on: true })));
const discItems = g => discGet("config", g, (DISC_DEF[g] || []).map((t, i) => ({ id: g + i, t })));
const discList = k => k === "groups" ? discGroups() : k === "virtues" ? discVirtues() : k === "prios" ? discPrios() : k === "questions" ? discQuestions() : k === "sections" ? discSections() : discItems(k);
const discAll = () => discGroups().flatMap(g => discItems(g.id));
const discVIndex = d => {
  const n = discVirtues().length || 1;
  const start = discGet("config", "start", "2026-12-21");
  return ((Math.round((discParse(discMonday(d)) - discParse(start)) / 6048e5) % n) + n) % n;
};
const discGoalPct = () => Math.min(100, Math.max(1, +discGet("config", "goalPct", 70) || 70));
const discPct = d => {
  const a = discAll();
  return a.length ? Math.round(100 * a.filter(i => discGet("d-" + d, i.id)).length / a.length) : 0;
};
function discStreak() {
  let n = 0, m = discGoalPct(), d = discPct(discToday) >= m ? discToday : discAdd(discToday, -1);
  while (n < 3650 && discPct(d) >= m) { n++; d = discAdd(d, -1); }
  return n;
}

function discLook() {
  const root = document.getElementById("discRoot");
  if (!root) return;
  const a = discGet("config", "accent", "");
  if (/^#[0-9a-f]{6}$/i.test(a)) {
    const n = parseInt(a.slice(1), 16);
    const light = (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.6 + (n & 255) * 0.1 > 150;
    root.style.setProperty("--d-acc", a);
    root.style.setProperty("--d-on", light ? "#111" : "#fff");
  } else {
    root.style.removeProperty("--d-acc");
    root.style.removeProperty("--d-on");
  }
}

function discBlock(s) {
  const day = "d-" + discSel, V_ = discVirtues(), v = discVIndex(discSel);
  const h2 = (extra = "") => `<h2>${esc(s.t)}<small>${extra}</small></h2>`;
  if (s.id === "creed") return `<div class="d-box d-creed">${esc(discGet("config", "creed", DISC_CREED))}</div>`;
  if (s.id === "prios") {
    const ps = discPrios();
    return !ps.length ? "" : h2() + `<div class="d-box d-prio">${ps.map((p, i) => {
      const dk = "pd" + p.id.slice(1), on = discGet(day, dk);
      return `<div class="d-row ${on ? "on" : ""}"><button type="button" data-toggle="${esc(dk)}" aria-pressed="${!!on}" aria-label="Дело ${i + 1} сделано"><span class="d-mark">${on ? "✓" : (i + 1)}</span></button><input class="d-field d-txt" id="disc-${esc(p.id)}" data-text="${esc(p.id)}" value="${esc(discGet(day, p.id, ""))}" placeholder="${esc(p.t)}"></div>`;
    }).join("")}</div>`;
  }
  if (s.id === "habits") {
    return discGroups().map(g => {
      const l = discItems(g.id);
      return !l.length ? "" : `<h2>${esc(g.t)}<small>${g.id === "n" ? "удержался: отметь · " : ""}${l.filter(i => discGet(day, i.id)).length} из ${l.length}</small></h2><div class="d-box">${l.map(i => {
        const on = discGet(day, i.id);
        return `<button type="button" class="d-row ${on ? "on" : ""}" data-toggle="${esc(i.id)}" aria-pressed="${!!on}"><span class="d-mark">${on ? "✓" : ""}</span><span class="d-txt">${esc(i.t)}</span></button>`;
      }).join("")}</div>`;
    }).join("");
  }
  if (!V_.length && (s.id === "virtue" || s.id === "faults")) return "";
  if (s.id === "virtue") return h2(`${v + 1} из ${V_.length}`) + `<div class="d-box d-virtue"><h3>${esc(V_[v].t)}</h3><p>${esc(V_[v].d)}</p></div>`;
  if (s.id === "faults") return h2("нажми, чтобы поставить точку") + `<div class="d-chips">${V_.map(x => `<button type="button" data-toggle="${esc(x.id)}" aria-pressed="${!!discGet(day, x.id)}">${esc(x.t)}</button>`).join("")}</div>`;
  const qs = discQuestions();
  return !qs.length ? "" : h2() + `<div class="d-box">${qs.map(q => `<label class="d-q" for="disc-${esc(q.id)}">${esc(q.t)}</label><textarea class="d-field" rows="2" id="disc-${esc(q.id)}" data-text="${esc(q.id)}">${esc(discGet(day, q.id, ""))}</textarea>`).join("")}</div>`;
}

function discRenderToday() {
  const el = document.getElementById("discToday");
  if (!el) return;
  const p = discPct(discSel), mon = discMonday(discSel);
  let h = `<div class="d-hdr"><div><h1>${discSel === discToday ? esc(discGet("config", "title", "Сегодня")) : discFmt(discSel, { weekday: "long" }).replace(/^./, c => c.toUpperCase())}</h1><p>${discFmt(discSel, { day: "numeric", month: "long" })}, серия: ${discStreak()} дн.</p></div><div class="d-ring" style="--p:${p}" aria-label="Выполнено ${p}%"><b>${p}%</b></div></div><div class="d-strip">`;
  for (let i = 0; i < 7; i++) {
    const d = discAdd(mon, i);
    h += `<button type="button" data-day="${d}" aria-pressed="${d === discSel}" ${d > discToday ? "disabled" : ""}>${discFmt(d, { weekday: "short" })}<b>${discParse(d).getDate()}</b></button>`;
  }
  el.innerHTML = h + "</div>" + discSections().filter(s => s.on).map((s, i) => (i === 0 && s.id === "creed" ? '<div style="height:14px"></div>' : "") + discBlock(s)).join("");
}

function discRenderWeek() {
  const el = document.getElementById("discWeek");
  if (!el) return;
  const V_ = discVirtues(), days = [0, 1, 2, 3, 4, 5, 6].map(i => discAdd(discWk, i)), vi = discVIndex(discWk), f = discMode === "v" && V_.length > 0;
  const rows = f ? V_ : discAll();
  const past = days.filter(d => d <= discToday);
  const avg = past.length ? Math.round(past.reduce((s, d) => s + discPct(d), 0) / past.length) : 0;
  const faults = days.reduce((s, d) => s + V_.filter(x => discGet("d-" + d, x.id)).length, 0);
  let h = `<h1>${f ? esc(V_[vi].t) : "Моя неделя"}</h1><div class="d-wk"><button type="button" data-week="-7" aria-label="Прошлая неделя">‹</button><b>${discFmt(discWk, { day: "numeric", month: "short" })} – ${discFmt(days[6], { day: "numeric", month: "short" })}</b><button type="button" data-week="7" aria-label="Следующая неделя" ${discAdd(discWk, 7) > discToday ? "disabled" : ""}>›</button></div>
  <div class="d-chips" style="margin-bottom:10px">${[["h", "Привычки"], ["v", "Добродетели"]].map(([k, n]) => `<button type="button" data-mode="${k}" style="${discMode === k ? "background:var(--d-acc);color:var(--d-on);font-weight:700" : ""}">${n}</button>`).join("")}</div>
  <p style="font-size:13px;color:var(--d-soft);margin:0 0 8px">${f ? "Точка означает нарушение. Чем чище строка, тем лучше." : "Точка означает, что сделано."}</p>
  <table><thead><tr><th></th>${days.map(d => `<th>${discFmt(d, { weekday: "short" })}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr><th scope="row"${f && r.id === V_[vi].id ? ' style="font-weight:700;color:var(--d-acc)"' : ""}>${esc(r.t)}</th>${days.map(d => {
    const on = discGet("d-" + d, r.id);
    return `<td class="${f ? "f" : ""}"><button type="button" data-cell="${esc(r.id)}" data-d="${d}" aria-label="${esc(r.t)}, ${discFmt(d, { day: "numeric", month: "long" })}" aria-pressed="${!!on}" ${d > discToday ? "disabled" : ""}>${on ? "●" : ""}</button></td>`;
  }).join("")}</tr>`).join("")}</tbody></table>
  <div class="d-stats"><div><b>${avg}%</b>среднее за неделю</div><div><b>${discStreak()}</b>дней подряд от ${discGoalPct()}%</div><div><b>${faults}</b>точек нарушений</div></div>
  <h2>Последние 5 недель<small>темнее значит лучше</small></h2><div class="d-heat">`;
  const s = discAdd(discMonday(discToday), -28);
  for (let i = 0; i < 35; i++) {
    const d = discAdd(s, i);
    h += `<i style="--a:${d > discToday ? 0 : discPct(d)}%" title="${discFmt(d, { day: "numeric", month: "long" })}: ${d > discToday ? "впереди" : discPct(d) + "%"}"></i>`;
  }
  el.innerHTML = h + "</div>";
}

function discRenderSetup() {
  const el = document.getElementById("discSetup");
  if (!el) return;
  const V_ = discVirtues();
  const savedTheme = (() => { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } })();
  const dBtn = (k, id, first) => `<button type="button" data-up="${esc(id)}" data-k="${esc(k)}" aria-label="Выше" ${first ? "disabled style='opacity:.3'" : ""}>↑</button><button type="button" data-del="${esc(id)}" data-k="${esc(k)}" aria-label="Удалить">✕</button>`;
  const dInp = (k, x, f, label, cls = "") => `<input class="d-field ${cls}" id="de-${esc(k)}-${esc(x.id)}-${f}" data-list="${esc(k)}" data-id="${esc(x.id)}" data-f="${f}" value="${esc(x[f] ?? "")}" aria-label="${label}" placeholder="${label}">`;
  const dEditor = (k, desc) => `<div class="d-box">${discList(k).map((x, i) => `<div class="d-edit">${desc ? `<div class="d-two">${dInp(k, x, "t", "Название")}${dInp(k, x, "d", "Описание", "d-sub")}</div>` : dInp(k, x, "t", "Название")}${dBtn(k, x.id, !i)}</div>`).join("")}<button type="button" class="d-add" data-add="${esc(k)}">+ Добавить</button></div>`;
  el.innerHTML = `<h1>Настроить всё</h1>
  <h2>Вид</h2><div class="d-box">
  <label class="d-opt">Заголовок<input type="text" id="dc-title" data-cfg="title" value="${esc(discGet("config", "title", "Сегодня"))}"></label>
  <label class="d-opt">Цвет отметок<input type="color" id="dc-accent" data-cfg="accent" value="${esc(discGet("config", "accent", "#1f5268"))}"></label>
  <label class="d-opt">День засчитан от, %<input type="number" id="dc-goal" min="1" max="100" data-cfg="goalPct" value="${discGoalPct()}"></label>
  <div class="d-opt">Тема<span class="d-chips">${[["auto", "Авто"], ["light", "Светлая"], ["dark", "Тёмная"]].map(([k, n]) => `<button type="button" data-dtheme="${k}" style="${savedTheme === k ? "background:var(--d-acc);color:var(--d-on)" : ""}">${n}</button>`).join("")}</span></div></div>
  <h2>Разделы экрана<small>галочка: показывать</small></h2><div class="d-box">${discSections().map((x, i) => `<div class="d-edit"><input type="checkbox" id="don-${esc(x.id)}" data-on="${esc(x.id)}" ${x.on ? "checked" : ""} aria-label="Показывать">${dInp("sections", x, "t", "Название раздела")}<button type="button" data-up="${esc(x.id)}" data-k="sections" aria-label="Выше" ${i ? "" : "disabled style='opacity:.3'"}>↑</button></div>`).join("")}</div>
  <h2>Мои правила</h2><div class="d-box"><textarea class="d-field" rows="5" id="dcreed" data-cfg="creed" style="padding:12px 14px" aria-label="Мои правила">${esc(discGet("config", "creed", DISC_CREED))}</textarea></div>
  <h2>Группы привычек</h2>${discGroups().map((g, i) => `<div class="d-box d-grp"><div class="d-edit head">${dInp("groups", g, "t", "Название группы")}${dBtn("groups", g.id, !i)}</div>${discItems(g.id).map((x, j) => `<div class="d-edit">${dInp(g.id, x, "t", "Пункт")}${dBtn(g.id, x.id, !j)}</div>`).join("")}<button type="button" class="d-add" data-add="${esc(g.id)}">+ Добавить пункт</button></div>`).join("")}<button type="button" class="d-wide" data-add="groups">+ Новая группа</button>
  <h2>Главные дела<small>подсказки в полях</small></h2>${dEditor("prios")}
  <h2>Добродетели</h2>${dEditor("virtues", true)}
  ${V_.length ? `<h2>Добродетель этой недели</h2><div class="d-chips">${V_.map((x, i) => `<button type="button" data-virtue="${i}" style="${discVIndex(discToday) === i ? "background:var(--d-acc);color:var(--d-on);font-weight:700" : ""}">${esc(x.t)}</button>`).join("")}</div>` : ""}
  <h2>Вопросы итога дня</h2>${dEditor("questions")}
  <h2>Резервная копия</h2><div class="d-box"><textarea class="d-field" rows="3" id="dbackup" style="padding:12px 14px;font-size:13px" aria-label="Текст копии" placeholder="Вставьте сюда копию, чтобы восстановить"></textarea><button type="button" class="d-add" data-backup="copy">Скопировать мои данные</button><button type="button" class="d-add" data-backup="load">Восстановить из текста</button></div>`;
}

function discRender() {
  discLook();
  const map = { today: "discToday", week: "discWeek", setup: "discSetup" };
  for (const k of ["today", "week", "setup"]) {
    const sec = document.getElementById(map[k]);
    if (sec) sec.hidden = k !== discTab;
  }
  document.querySelectorAll("#discSubtabs button[data-dtab]").forEach(b => {
    if (b.dataset.dtab === discTab) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  ({ today: discRenderToday, week: discRenderWeek, setup: discRenderSetup })[discTab]();
  const stEl = document.getElementById("discStatus");
  if (stEl) stEl.textContent = discStatusText;
  updateBnavBadges();
}

function discBackup(kind, b) {
  const area = document.getElementById("dbackup");
  if (!area) return;
  if (kind === "copy") {
    area.value = JSON.stringify(discStore);
    area.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(area.value).then(() => { b.textContent = "Скопировано"; }, () => { b.textContent = "Выделено: скопируйте вручную"; });
    } else {
      b.textContent = "Выделено: скопируйте вручную";
    }
    return;
  }
  try {
    const data = JSON.parse(area.value);
    const docs = Object.entries(data).filter(([k, v]) => DISC_DOC_RE.test(k) && v && typeof v === "object");
    if (!docs.length) throw 0;
    for (const [doc, fields] of docs) {
      for (const k in fields) {
        if (fields[k] && "v" in fields[k]) discSet(doc, k, fields[k].v);
      }
    }
    discRender();
    discSetStatus("Копия восстановлена");
  } catch (e) {
    discSetStatus("Это не похоже на копию. Вставьте текст целиком.");
  }
}

function discCheckRollover() {
  const n = discIso(new Date());
  if (n !== discToday) {
    if (discSel === discToday) discSel = n;
    discToday = n;
    discWk = discMonday(n);
    if (isAdmin) discRender();
  }
}

function renderDiscTopChrome() {
  const el = document.getElementById("discTopChrome");
  if (!el || !isAdmin) return;
  const curTheme = document.documentElement.getAttribute("data-theme");
  const isDark = curTheme === "dark" || (!curTheme && window.matchMedia("(prefers-color-scheme:dark)").matches);
  const syncTxt = discSyncStatus === "syncing" ? "⏳" : discSyncStatus === "err" ? "⚠️" : "☁️";
  const syncTitle = discSyncStatus === "syncing" ? "Синхронизация…" : discSyncStatus === "err" ? "Локально" : "В облаке";
  el.innerHTML = `<div class="topbar">
    <div class="title-wrap">
      <h1>📖 Дисциплина</h1>
      <span class="adm-ico" title="Доступно только администратору" aria-label="Доступно только администратору">${ADM_ICO_SVG}</span>
      <span class="sync-pill" title="${syncTitle}">${syncTxt}</span>
    </div>
    <div class="topbar-r">
      <button class="s ico" onclick="discPullCloud(false)" title="Обновить из облака">🔄</button>
      <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
    </div>
  </div>`;
}

function discBindEvents() {
  const wrap = document.getElementById("discRoot");
  if (!wrap || wrap.dataset.bound) return;
  wrap.dataset.bound = "1";

  wrap.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.dtab) {
      discTab = d.dtab;
      discRender();
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    if (d.day) discSel = d.day;
    else if (d.toggle) discSet("d-" + discSel, d.toggle, !discGet("d-" + discSel, d.toggle));
    else if (d.cell) discSet("d-" + d.d, d.cell, !discGet("d-" + d.d, d.cell));
    else if (d.week) discWk = discAdd(discWk, +d.week);
    else if (d.mode) discMode = d.mode;
    else if (d.virtue) discSet("config", "start", discAdd(discMonday(discToday), -7 * (+d.virtue)));
    else if (d.dtheme) {
      const k = d.dtheme;
      discSet("config", "theme", k);
      if (k === "auto") {
        document.documentElement.removeAttribute("data-theme");
        try { localStorage.removeItem(THEME_KEY); } catch (ex) {}
      } else {
        document.documentElement.setAttribute("data-theme", k);
        try { localStorage.setItem(THEME_KEY, k); } catch (ex) {}
      }
      refreshAllThemes();
    } else if (d.backup) {
      discBackup(d.backup, b);
      return;
    } else if (d.add) {
      const k = d.add;
      const id = (k === "groups" ? "g" : k === "virtues" ? "v" : k === "prios" ? "p" : k === "questions" ? "q" : k) + "_" + Date.now().toString(36);
      discSet("config", k, [...discList(k), { id, t: "", d: "" }]);
      discRender();
      const inp = document.getElementById(`de-${k}-${id}-t`);
      if (inp) inp.focus();
      return;
    } else if (d.del) {
      if (!b.dataset.sure) {
        b.dataset.sure = "1";
        b.textContent = "Да?";
        b.style.color = "var(--d-fault)";
        setTimeout(() => { delete b.dataset.sure; b.textContent = "✕"; b.style.color = ""; }, 2500);
        return;
      }
      discSet("config", d.k, discList(d.k).filter(i => i.id !== d.del));
    } else if (d.up) {
      const l = [...discList(d.k)], i = l.findIndex(x => x.id === d.up);
      if (i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]];
      discSet("config", d.k, l);
    } else {
      return;
    }
    discRender();
  });

  wrap.addEventListener("input", e => {
    const t = e.target, d = t.dataset;
    if (d.text) discSet("d-" + discSel, d.text, t.value);
    else if (d.cfg) discSet("config", d.cfg, t.value);
    else if (d.list) discSet("config", d.list, discList(d.list).map(i => i.id === d.id ? { ...i, [d.f]: t.value } : i));
    else if (d.on) discSet("config", "sections", discSections().map(i => i.id === d.on ? { ...i, on: t.checked } : i));
    if (d.cfg === "accent") discLook();
  });
}

function renderDiscipline() {
  const wrap = document.getElementById("viewDiscipline");
  if (!wrap) return;
  discMounted = true;

  if (authLoading || !user || !isAdmin) {
    wrap.innerHTML = renderRestrictedHtml("Дневник дисциплины · Brainstorm", "Дневник дисциплины доступен только администратору. Войдите в аккаунт на главной странице Brainstorm.");
    syncDocTitle();
    return;
  }

  if (!document.getElementById("discRoot")) {
    wrap.innerHTML = `
      <div id="discTopChrome"></div>
      <div class="disc-root" id="discRoot">
        <div class="d-subtabs" id="discSubtabs" role="tablist" aria-label="Разделы дневника">
          <button type="button" data-dtab="today" aria-current="page">Сегодня</button>
          <button type="button" data-dtab="week">Неделя</button>
          <button type="button" data-dtab="setup">Моё</button>
        </div>
        <section id="discToday"></section>
        <section id="discWeek" hidden></section>
        <section id="discSetup" hidden></section>
        <p id="discStatus" class="d-status" role="status"></p>
      </div>
    `;
    discBindEvents();
  }
  renderDiscTopChrome();
  discRender();
  updateBnavBadges();
  syncDocTitle();
}

// ==========================================
// PERSISTENT BOTTOM BAR & SPA NAVIGATION
// ==========================================
function syncBnavVisibility() {
  const bnav = document.getElementById("bnav");
  if (!bnav) return;
  const hideOnHomeSubj = activeMainView === "home" && currentSubject !== null;
  bnav.hidden = !isAdmin || hideOnHomeSubj;
  document.querySelectorAll("#bnav button[data-view]").forEach(btn => {
    if (btn.dataset.view === activeMainView) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
}

function updateBnavBadges(nowMs) {
  if (!isAdmin) return;
  const now = nowMs || Date.now();
  const tb = document.getElementById("bnavTimerBadge");
  if (tb) {
    const st = atGetState();
    const onTimer = activeMainView === "timer";
    if (!st.mode_active) {
      tb.innerHTML = "";
      tb.style.background = "";
      tb.style.color = "";
    } else {
      const dur = Math.max(0, now - (Date.parse(st.current_started_at) || now));
      if (st.current_kind === "study") {
        const nextHtml = `<span class="live-dot"></span>${atFmtBnav(dur)}`;
        if (tb.innerHTML !== nextHtml) tb.innerHTML = nextHtml;
        tb.style.background = onTimer ? "" : "var(--okbg)";
        tb.style.color = onTimer ? "" : "var(--ok)";
      } else if (st.current_kind === "sleep") {
        const nextTxt = "😴 " + atFmtBnav(dur);
        if (tb.dataset.lastTxt !== nextTxt) { tb.dataset.lastTxt = nextTxt; tb.textContent = nextTxt; }
        tb.style.background = onTimer ? "" : "var(--slpbg)";
        tb.style.color = onTimer ? "" : "var(--slp)";
      } else {
        const over = atCalcTodayAwayMs(now) > (st.daily_away_budget_minutes || 180) * 60000;
        const nextTxt = (st.current_emoji || "☕") + " " + atFmtBnav(dur);
        if (tb.dataset.lastTxt !== nextTxt) { tb.dataset.lastTxt = nextTxt; tb.textContent = nextTxt; }
        tb.style.background = onTimer ? "" : (over ? "var(--badbg)" : "var(--midbg)");
        tb.style.color = onTimer ? "" : (over ? "var(--bad)" : "var(--mid)");
      }
      if (st.current_kind === "study") tb.dataset.lastTxt = "";
    }
  }
  const db = document.getElementById("bnavDiscBadge");
  if (db) {
    const pctTxt = discPct(discToday) + "%";
    if (db.textContent !== pctTxt) db.textContent = pctTxt;
  }
}

function syncDocTitle() {
  if (activeMainView === "discipline") {
    document.title = "Дневник дисциплины · Brainstorm";
    return;
  }
  if (activeMainView === "timer") {
    const st = atGetState();
    if (!isAdmin || !st || !st.mode_active) {
      document.title = "Анти-таймер · Brainstorm";
      return;
    }
    const curDur = Math.max(0, Date.now() - (Date.parse(st.current_started_at) || Date.now()));
    const clk = atFmtClock(curDur);
    if (st.current_kind === "study") {
      const sm = AT_SUBJ_META[st.current_subject];
      document.title = "🟢 " + clk + " · " + (sm ? sm.name : "Учёба") + " — Анти-таймер";
    } else if (st.current_kind === "sleep") {
      document.title = "😴 " + clk + " · Сон — Анти-таймер";
    } else {
      document.title = (st.current_emoji || "☕") + " " + clk + " · " + (st.current_label || "Вне учёбы") + " — Анти-таймер";
    }
    return;
  }
  document.title = "Brainstorm";
}

function ensureViewMounted(view) {
  if (view === "home" && !homeMounted) renderHome();
  else if (view === "timer" && !timerMounted) renderTimer();
  else if (view === "discipline" && !discMounted) renderDiscipline();
}

function switchMainView(nextView, opts) {
  if (nextView !== "home" && nextView !== "timer" && nextView !== "discipline") nextView = "home";
  const fromPop = !!(opts && opts.fromPop);

  if (nextView === activeMainView && !(opts && opts.force)) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  viewScrollY[activeMainView] = window.scrollY || window.pageYOffset || 0;
  activeMainView = nextView;

  ensureViewMounted(nextView);

  const vh = document.getElementById("viewHome");
  const vt = document.getElementById("viewTimer");
  const vd = document.getElementById("viewDiscipline");
  if (vh) vh.hidden = (nextView !== "home");
  if (vt) vt.hidden = (nextView !== "timer");
  if (vd) vd.hidden = (nextView !== "discipline");

  syncBnavVisibility();
  updateBnavBadges();
  syncDocTitle();

  if (nextView === "timer" && isAdmin && !atDidInitialScroll) {
    atDidInitialScroll = true;
    atScrollCalRight();
  }

  window.scrollTo(0, viewScrollY[nextView] || 0);

  if (!fromPop && (location.protocol === "http:" || location.protocol === "https:")) {
    const targetUrl = nextView === "timer"
      ? "./anti-timer.html"
      : nextView === "discipline"
        ? "./discipline.html"
        : "./index.html";
    try {
      const p = (location.pathname || "").toLowerCase();
      const matches =
        (nextView === "home" && (/\/(index\.html)?$/.test(p))) ||
        (nextView === "timer" && p.endsWith("anti-timer.html")) ||
        (nextView === "discipline" && p.endsWith("discipline.html"));
      if (!matches || location.hash) {
        history.pushState({ bsView: nextView }, "", targetUrl);
      }
    } catch (e) {}
  }
}

window.addEventListener("popstate", (e) => {
  const target = (e.state && e.state.bsView) ? e.state.bsView : detectViewFromLocation();
  switchMainView(target, { fromPop: true, force: true });
});

function refreshAllThemes() {
  if (homeMounted) renderHome();
  if (timerMounted) {
    if (isAdmin && document.getElementById("atTopChrome")) renderTimerTopChrome();
    else renderTimer();
  }
  if (discMounted) {
    if (isAdmin && document.getElementById("discRoot")) {
      renderDiscTopChrome();
      if (discTab === "setup") discRender();
    } else {
      renderDiscipline();
    }
  }
}

function renderAllAdminViews() {
  syncBnavVisibility();
  updateBnavBadges();
  if (timerMounted || activeMainView === "timer") renderTimer();
  if (discMounted || activeMainView === "discipline") renderDiscipline();
}

function prewarmInactiveViews() {
  if (!isAdmin) return;
  setTimeout(() => {
    if (!homeMounted) renderHome();
    if (!timerMounted) renderTimer();
    if (!discMounted) renderDiscipline();
  }, 16);
}

function startAdminSuite() {
  if (!isAdmin) return;
  atLoadCache();
  discLoadLocal();
  startExamLive();
  if (!atTickTimer) atTickTimer = setInterval(atTick, 1000);
  if (!atHbTimer) atHbTimer = setInterval(() => { if (!document.hidden) atHeartbeat(); }, 30000);
  updateBnavBadges();
}

function stopAdminSuite() {
  atState = null;
  atEntries = [];
  discReady = false;
  if (atTickTimer) { clearInterval(atTickTimer); atTickTimer = null; }
  if (atHbTimer) { clearInterval(atHbTimer); atHbTimer = null; }
}

function render() {
  renderHome();
}

function toggleRevMine() { if (!isAdmin) return; showRevMine = !showRevMine; loadLocalSrsCache(); render(); if (showRevMine && user) pullMyExamPlan(); }
function setHmSubj(s) { hmSubj = s; hmSelId = ""; render(); }
function setHmFilter(f) { hmFilter = f; hmSelId = ""; render(); }
function selectHmBlock(id) { hmSelId = (hmSelId === id ? "" : id); render(); }
function fmtHmLeft(ms) {
  if (ms <= 0) return "пора повторить";
  const m = Math.round(ms / 60e3);
  if (m < 60) return "через " + m + " мин";
  const hr = Math.round(m / 60);
  if (hr < 36) return "через " + hr + " ч";
  return "через " + Math.round(hr / 24) + " дн";
}
function collectHomeMineBlocks() {
  const now = Date.now(), out = [];
  for (const subj of ["mikra", "patan"]) {
    const map = myExamSrs[subj] || {};
    Object.entries(map).forEach(([id, rec]) => {
      if (!rec || typeof rec.ti !== "number") return;
      const lvl = Math.min(5, Math.max(0, rec.lvl || 0));
      const due = (rec.next || 0) <= now;
      out.push({ uid: subj + ":" + id, subj, ti: rec.ti, qi: rec.qi, si: rec.si, lvl, due, next: rec.next || 0 });
    });
  }
  out.sort((a, b) => (b.due - a.due) || (a.next - b.next));
  return out;
}
function renderRevMineBox() {
  if (!isAdmin) return "";
  const all = collectHomeMineBlocks();
  const dueM = all.filter(x => x.subj === "mikra" && x.due).length;
  const dueP = all.filter(x => x.subj === "patan" && x.due).length;
  const dueAll = dueM + dueP;
  const badge = dueAll > 0
    ? `<span style="margin-left:6px;padding:1px 7px;border-radius:99px;background:#d97706;color:#fff;font-size:11.5px;font-weight:700">${dueAll} к повтору</span>`
    : (all.length ? `<span style="margin-left:6px;font-size:12px;color:var(--ok);font-weight:700">✔ ${all.length} в шахте</span>` : "");
  let inner = "";
  if (showRevMine) {
    const scoped = hmSubj === "all" ? all : all.filter(x => x.subj === hmSubj);
    const cnt = [0,0,0,0,0,0];
    let dueCnt = 0, score = 0;
    scoped.forEach(b => { cnt[b.lvl]++; if (b.due) dueCnt++; score += b.lvl; });
    const pct = scoped.length ? Math.round(score / (scoped.length * 5) * 100) : 0;
    const shown = scoped.filter(b => hmFilter === "all" ? true : (hmFilter === "due" ? b.due : b.lvl === +hmFilter));

    const subjTabs = [["all","Все ("+all.length+")"],["mikra","🦠 Микра"],["patan","🔬 Патан"]].map(([k, lbl]) =>
      `<button class="hm-pill ${hmSubj===k?"on":""}" onclick="setHmSubj('${k}')">${lbl}</button>`
    ).join("");
    const invPills = [
      `<button class="hm-pill ${hmFilter==="all"?"on":""}" onclick="setHmFilter('all')">Все (${scoped.length})</button>`,
      dueCnt ? `<button class="hm-pill ${hmFilter==="due"?"on":""}" style="border-color:#f59e0b" onclick="setHmFilter('due')">⏰ К повтору (${dueCnt})</button>` : "",
      ...HM_ORE_NAMES.map((n, i) => cnt[i] ? `<button class="hm-pill ${hmFilter===String(i)?"on":""}" onclick="setHmFilter('${i}')">${HM_ORE_ICO[i]} ${n} (${cnt[i]})</button>` : "")
    ].join("");

    let popHtml = "";
    if (hmSelId) {
      const b = all.find(x => x.uid === hmSelId);
      if (b) {
        const page = b.subj === "mikra" ? "./mikra-konspekt.html" : "./patan-konspekt.html";
        const sLbl = b.subj === "mikra" ? "🦠 Микра" : "🔬 Патан";
        popHtml = `<div class="hm-pop">
          <div>
            <div><b>${HM_ORE_ICO[b.lvl]} ${HM_ORE_NAMES[b.lvl]}</b> · ${sLbl} · Билет ${b.ti + 1}, Вопрос ${b.qi + 1} (подпункт ${b.si + 1})</div>
            <div class="mu" style="font-size:11.5px;margin-top:2px">Повтор: <b>${fmtHmLeft(b.next - Date.now())}</b></div>
          </div>
          <div style="display:flex;gap:6px">
            <button class="s" style="width:auto;margin:0;min-height:34px;padding:5px 11px;font-size:12px;border-radius:10px;background:var(--card)" onclick="location.href='${page}?t=${b.ti}&q=${b.qi}'">Открыть таблицу</button>
            <button style="width:auto;margin:0;min-height:34px;padding:5px 11px;font-size:12px;border-radius:10px" onclick="location.href='${page}?rev=1'">🔁 Повторить</button>
          </div>
        </div>`;
      }
    }

    const gridHtml = shown.length
      ? `<div class="hm-grid">${shown.map(b => `<div class="ore ore-${b.lvl}${b.due?" due":""}${hmSelId===b.uid?" sel":""}" onclick="selectHmBlock('${b.uid}')" title="${b.subj==="mikra"?"Микра":"Патан"} · Билет ${b.ti+1} Вопр. ${b.qi+1} · ${HM_ORE_NAMES[b.lvl]}"></div>`).join("")}</div>`
      : `<div class="mu" style="text-align:center;padding:16px 8px">Пока нет изученных подпунктов — пройди 🎯 проверку или отметь вопрос выученным, и здесь появятся руды!</div>`;

    inner = `<div class="arch-box">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        <button style="flex:1;min-width:140px;margin:0;padding:9px 10px;font-size:13px" onclick="location.href='./mikra-konspekt.html?rev=1'">🔁 Микра ${dueM ? "(" + dueM + " к сроку)" : "(повтор)"}</button>
        <button style="flex:1;min-width:140px;margin:0;padding:9px 10px;font-size:13px" onclick="location.href='./patan-konspekt.html?rev=1'">🔁 Патан ${dueP ? "(" + dueP + " к сроку)" : "(повтор)"}</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <b style="font-size:13.5px">⛏ Шахта знаний · прокачка ${pct}%</b>
        <div style="display:flex;gap:5px;flex-wrap:wrap">${subjTabs}</div>
      </div>
      <div class="hm-bar"><i style="width:${pct}%"></i></div>
      <div class="hm-inv">${invPills}</div>
      ${gridHtml}
      ${popHtml}
    </div>`;
  }
  return `<button class="s" style="margin-top:12px;background:${dueAll?"var(--midbg)":"var(--soft)"};color:${dueAll?"var(--mid)":"var(--ac)"};font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap" onclick="toggleRevMine()" title="Только для админа">
    <span>🔁 Повторение · ⛏ Шахта ${badge} ${showRevMine ? "▲" : "▼"}</span>${admIco("Только для админа")}
  </button>${inner}`;
}

function renderExamLeadBox() {
  if (!sb) return "";
  let inner = "";
  if (showExamLead) {
    const tabs = [["all","Все"],["patan","Патан"],["mikra","Микра"]].map(([k, lbl]) =>
      `<button class="tab-pill ${examLeadTab===k?"on":""}" onclick="setExamLeadTab('${k}')">${lbl}</button>`
    ).join("");
    let body = "", liveCount = 0;
    if (examLeadBusy && !examLeadRows.length) body = `<div class="mu" style="margin-top:8px">Загрузка...</div>`;
    else if (examLeadErr && !examLeadRows.length) body = `<div class="err">${esc(examLeadErr)}</div>`;
    else {
      const agg = {}, todayStr = localDateKey();
      examLeadRows.forEach(r => {
        const em = (r.user_email || "").toLowerCase();
        if (em === "oakihanov@gmail.com" || em === "ioakihanov@gmail.com") return;
        if (examLeadTab !== "all" && r.subject !== examLeadTab) return;
        const k = r.user_id;
        if (!agg[k]) agg[k] = { id: r.user_id, email: r.user_email || r.user_id.slice(0, 8), q: 0, s: 0, m: 0, sec: 0, secToday: 0, upd: r.updated_at, live: false, liveSubj: "", liveSessSec: 0, liveHb: 0 };
        agg[k].q += r.studied_questions || 0;
        agg[k].s += r.studied_sections || 0;
        agg[k].m += r.mastered_sections || 0;
        agg[k].sec += r.study_seconds || 0;
        if (r.study_today_date === todayStr) agg[k].secToday += r.study_seconds_today || 0;
        if (r.is_studying) {
          const hb = Date.parse(r.last_heartbeat_at) || Date.now();
          const st = Date.parse(r.timer_started_at) || hb;
          const sessSec = Math.max(0, Math.floor((hb - st) / 1000));
          if (!agg[k].live || hb >= agg[k].liveHb) {
            agg[k].live = true;
            agg[k].liveHb = hb;
            agg[k].liveSubj = r.subject;
            agg[k].liveSessSec = sessSec;
          }
        }
        if (r.updated_at && (!agg[k].upd || r.updated_at > agg[k].upd)) agg[k].upd = r.updated_at;
      });
      const list = Object.values(agg).sort((a, b) => b.q - a.q || b.sec - a.sec);
      liveCount = list.filter(u => u.live).length;
      if (!list.length) body = `<div class="mu" style="margin-top:8px">Пока нет данных по экзаменам.</div>`;
      else {
        const med = ["🥇", "🥈", "🥉"];
        const dtNow = examLeadFetchedAt ? Math.max(0, Math.floor((Date.now() - examLeadFetchedAt) / 1000)) : 0;
        const fmtClk = s => {
          const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sc = s % 60, p = n => String(n).padStart(2, "0");
          return h ? (h + ":" + p(m) + ":" + p(sc)) : (p(m) + ":" + p(sc));
        };
        const fmtTm = (s, live) => {
          if (live) {
            const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sc = s % 60, p = n => String(n).padStart(2, "0");
            return h ? (h + "ч " + p(m) + "м " + p(sc) + "с") : (m + "м " + p(sc) + "с");
          }
          return s >= 3600 ? (Math.floor(s / 3600) + "ч " + Math.floor((s % 3600) / 60) + "м") : (s >= 60 ? (Math.floor(s / 60) + "м") : (s > 0 ? (s + "с") : "—"));
        };
        const fmtIdle = iso => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000)); if (s < 60) return s + "с"; const m = Math.floor(s / 60); if (m < 60) return m + "м"; const hr = Math.floor(m / 60), rm = m % 60; if (hr < 24) return rm ? (hr + "ч " + rm + "м") : (hr + "ч"); const d = Math.floor(hr / 24), rh = hr % 24; return rh ? (d + "д " + rh + "ч") : (d + "д"); };
        const rows = list.map((u, i) => {
          const isMe = user && u.id === user.id;
          const liveAdd = u.live ? dtNow : 0;
          const tm = fmtTm(u.sec + liveAdd, u.live), tmT = fmtTm(u.secToday + liveAdd, u.live);
          const liveDot = u.live ? '<span class="live-dot" style="margin:0;flex:none" title="Засекает время прямо сейчас"></span>' : "";
          const liveSub = u.live
            ? `<div class="live-tag" style="font-variant-numeric:tabular-nums">⏱&nbsp;<span data-lbase="${u.liveSessSec}" data-lfmt="clock">${fmtClk(u.liveSessSec + liveAdd)}</span>&nbsp;·&nbsp;${u.liveSubj === "mikra" ? "Микра" : "Патан"}</div>`
            : "";
          const dt = u.live ? '<span style="color:#22c55e;font-weight:700">сейчас</span>' : (u.upd ? ('<span title="Последняя активность: '+new Date(u.upd).toLocaleString("ru-RU")+'">💤 '+fmtIdle(u.upd)+'</span>') : "—");
          const lAttrT = u.live ? ` data-lbase="${u.secToday}" data-lfmt="dur"` : "";
          const lAttrA = u.live ? ` data-lbase="${u.sec}" data-lfmt="dur"` : "";
          return `<tr style="border-bottom:1px solid var(--bd);${isMe?"font-weight:700":""}">
            <td style="padding:6px 4px">${med[i] || ("#" + (i + 1))}</td>
            <td style="padding:6px 4px;word-break:break-word"><div style="display:flex;align-items:center;gap:6px">${liveDot}<span>${esc(fmtLeadName(u.email))}${isMe ? " (ты)" : ""}</span></div>${liveSub}</td>
            <td style="padding:6px 4px;text-align:right;font-weight:700">${u.q}</td>
            <td style="padding:6px 4px;text-align:right;white-space:nowrap;color:${u.live?"#22c55e":"var(--ac)"};font-weight:600;font-variant-numeric:tabular-nums"${lAttrT}>${tmT}</td>
            <td style="padding:6px 4px;text-align:right;white-space:nowrap;color:var(--ok);font-weight:600;font-variant-numeric:tabular-nums"${lAttrA}>${tm}</td>
            <td style="padding:6px 4px;text-align:right;color:var(--mu);font-size:12px">${dt}</td>
          </tr>`;
        }).join("");
        body = `<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead><tr style="border-bottom:1px solid var(--bd);color:var(--mu);font-size:11px;text-transform:uppercase">
            <th style="padding:5px 4px;text-align:left">#</th>
            <th style="padding:5px 4px;text-align:left">Пользователь</th>
            <th style="padding:5px 4px;text-align:right">Выучено</th>
            <th style="padding:5px 4px;text-align:right">Сегодня</th>
            <th style="padding:5px 4px;text-align:right">Всего</th>
            <th style="padding:5px 4px;text-align:right">Пауза</th>
          </tr></thead><tbody>${rows}</tbody></table></div>`;
      }
    }
    const activeHdr = liveCount > 0
      ? `<span style="font-size:11.5px;color:#22c55e;font-weight:700;display:inline-flex;align-items:center;gap:5px"><span class="live-dot" style="margin:0"></span>Учат сейчас: ${liveCount}</span>`
      : "";
    inner = `<div class="arch-box">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <div style="display:flex;gap:6px">${tabs}</div>
        <div style="display:flex;align-items:center;gap:8px">${activeHdr}<button class="tab-pill" onclick="loadExamLead()" ${examLeadBusy ? "disabled" : ""}>${examLeadBusy ? "⏳ Обновляем…" : "🔄 Обновить"}</button></div>
      </div>
      ${body}
    </div>`;
  }
  return `<button class="s" style="margin-top:12px;color:var(--ac);font-weight:700" onclick="toggleExamLead()">
    🏆 Рейтинг по экзаменам ${showExamLead ? "▲" : "▼"}
  </button>${inner}`;
}
let showAuthForm = false;
let authBusy = false;
let authMsg = "";
let authErr = "";
let syncStatus = "";
let syncTimer = null;

function loadPageSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(PAGE_SETTINGS_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch (e) {
    return {};
  }
}

function savePageSettingsLocal() {
  try {
    localStorage.setItem(PAGE_SETTINGS_KEY, JSON.stringify(pageSettings));
  } catch (e) {}
}

async function fetchPageSettings() {
  if (!sb) return;
  try {
    const { data, error } = await sb.from("page_settings").select("page_key, archived");
    if (!error && Array.isArray(data)) {
      const next = {};
      for (const row of data) next[row.page_key] = !!row.archived;
      pageSettings = next;
      savePageSettingsLocal();
      render();
    }
  } catch (e) {}
}

async function checkAdmin() {
  if (!sb || !user) {
    isAdmin = false;
    try { localStorage.removeItem(ADMIN_CACHE_KEY); } catch (e) {}
    return;
  }
  try {
    const { data, error } = await sb
      .from("admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!error) {
      isAdmin = !!(data && data.user_id);
      try {
        if (isAdmin) localStorage.setItem(ADMIN_CACHE_KEY, user.id);
        else localStorage.removeItem(ADMIN_CACHE_KEY);
      } catch (e) {}
    }
  } catch (e) {}
}

async function toggleArchivePage(pageKey, archived) {
  if (!sb || !isAdmin) return;
  const prev = !!pageSettings[pageKey];
  pageSettings[pageKey] = !!archived;
  savePageSettingsLocal();
  render();
  try {
    const { error } = await sb.from("page_settings").upsert({
      page_key: pageKey,
      archived: !!archived,
      updated_at: new Date().toISOString()
    });
    if (error) {
      pageSettings[pageKey] = prev;
      savePageSettingsLocal();
      render();
    }
  } catch (e) {
    pageSettings[pageKey] = prev;
    savePageSettingsLocal();
    render();
  }
}

function toggleArchiveView() {
  showArchive = !showArchive;
  render();
}

function sub() {
  return currentSubject ? SUBJECTS[currentSubject] : null;
}

function srsKey(subId, qId) {
  return SUBJECTS[subId].prefix + qId;
}

function loadSRS() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch (e) {
    return {};
  }
}

function saveSRS(immediate = false) {
  localStorage.setItem(KEY, JSON.stringify(srs));
  if (!sb || !user) return;
  syncStatus = "saving";
  updateSyncBadge();
  clearTimeout(syncTimer);
  if (immediate) pushCloud();
  else syncTimer = setTimeout(pushCloud, 500);
}

async function pushCloud() {
  if (!sb || !user) return;
  try {
    const { error } = await sb.from("user_progress").upsert({
      user_id: user.id,
      srs: srs,
      updated_at: new Date().toISOString()
    });
    syncStatus = error ? "err" : "ok";
  } catch (e) {
    syncStatus = "err";
  }
  updateSyncBadge();
}

async function pullCloud() {
  if (!sb || !user) return;
  syncLocalExamProgressToCloud();
  syncStatus = "saving";
  updateSyncBadge();
  try {
    const { data, error } = await sb
      .from("user_progress")
      .select("srs")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) {
      syncStatus = "err";
    } else if (data && data.srs && typeof data.srs === "object") {
      const cloud = data.srs;
      const merged = Object.assign({}, cloud);
      let localHadExtra = false;
      for (const k of Object.keys(srs)) {
        if (!merged[k] || (srs[k].d > merged[k].d)) {
          merged[k] = srs[k];
          localHadExtra = true;
        }
      }
      srs = merged;
      localStorage.setItem(KEY, JSON.stringify(srs));
      syncStatus = "ok";
      if (localHadExtra) pushCloud();
    } else {
      syncStatus = "ok";
      if (Object.keys(srs).length > 0) await pushCloud();
    }
  } catch (e) {
    syncStatus = "err";
  }
  render();
}

function updateSyncBadge() {
  const el = document.getElementById("syncBadge");
  if (!el) return;
  if (syncStatus === "saving") el.textContent = "⏳ Синхронизация...";
  else if (syncStatus === "ok") el.textContent = "☁️ В облаке";
  else if (syncStatus === "err") el.textContent = "⚠️ Ошибка сети (сохранено локально)";
  else el.textContent = "";
}

async function initAuth() {
  if (!sb) {
    authLoading = false;
    renderAllAdminViews();
    return;
  }
  try {
    const { data } = await sb.auth.getSession();
    if (data && data.session && data.session.user) {
      user = data.session.user;
      const prevAdm = isAdmin;
      const admP = checkAdmin().then(async () => {
        authLoading = false;
        if (isAdmin) {
          startAdminSuite();
          if (isAdmin !== prevAdm) {
            renderHome();
          }
          renderAllAdminViews();
          prewarmInactiveViews();
          await Promise.all([atPullCloud(true), discPullCloud(true)]);
          if (atState && atState.mode_active && atState.current_kind === "study") atHeartbeat();
        } else {
          showRevMine = false;
          hmSelId = "";
          stopAdminSuite();
          if (isAdmin !== prevAdm) renderHome();
          renderAllAdminViews();
        }
      });
      await Promise.all([admP, pullCloud(), pullMyExamPlan()]);
    } else {
      authLoading = false;
      if (user || isAdmin) {
        user = null;
        isAdmin = false;
        showRevMine = false;
        hmSelId = "";
        try { localStorage.removeItem(ADMIN_CACHE_KEY); } catch (e) {}
        stopAdminSuite();
        renderHome();
      }
      renderAllAdminViews();
    }

    sb.auth.onAuthStateChange(async (_event, sess) => {
      const nextUser = sess && sess.user ? sess.user : null;
      const changed = (nextUser ? nextUser.id : null) !== (user ? user.id : null);
      user = nextUser;
      if (changed && user) {
        showAuthForm = false;
        const admP = checkAdmin().then(async () => {
          if (isAdmin) {
            startAdminSuite();
            renderHome();
            renderAllAdminViews();
            prewarmInactiveViews();
            await Promise.all([atPullCloud(true), discPullCloud(true)]);
          } else {
            showRevMine = false;
            hmSelId = "";
            stopAdminSuite();
            renderHome();
            renderAllAdminViews();
          }
        });
        await Promise.all([admP, pullCloud(), pullMyExamPlan()]);
      } else if (changed && !user) {
        isAdmin = false;
        showRevMine = false;
        hmSelId = "";
        try { localStorage.removeItem(ADMIN_CACHE_KEY); } catch (e) {}
        stopAdminSuite();
        syncStatus = "";
        renderHome();
        renderAllAdminViews();
      }
    });

    document.addEventListener("visibilitychange", async () => {
      if (document.hidden) {
        if (isAdmin) atHeartbeat();
        return;
      }
      loadLocalPlanCache();
      if (user) pullMyExamPlan();
      if (isAdmin) {
        discCheckRollover();
        atPullCloud(true);
        discPullCloud(true);
        atHeartbeat();
      }
      if (homeMounted) renderHome();
      if (sb && !user) {
        const { data: d2 } = await sb.auth.getSession();
        if (d2 && d2.session && d2.session.user) {
          user = d2.session.user;
          await checkAdmin();
          if (isAdmin) {
            startAdminSuite();
            atPullCloud(true);
            discPullCloud(true);
          }
          await pullCloud();
          renderHome();
          renderAllAdminViews();
        }
      }
    });

    window.addEventListener("pageshow", () => {
      loadLocalPlanCache();
      if (isAdmin) {
        atLoadCache();
        discLoadLocal();
        updateBnavBadges();
        atPullCloud(true);
        discPullCloud(true);
      }
      if (homeMounted) renderHome();
      if (user) pullMyExamPlan();
    });
  } catch (e) {
    authLoading = false;
    renderAllAdminViews();
  }
}

async function doAuth(type) {
  if (!sb || authBusy) return;
  const emailEl = document.getElementById("authEmail");
  const passEl = document.getElementById("authPass");
  const nickEl = document.getElementById("authNick");
  const email = (emailEl ? emailEl.value : "").trim();
  const password = passEl ? passEl.value : "";
  const nickname = (nickEl ? nickEl.value : "").trim();
  if (!email || password.length < 6) {
    authErr = "Введите email и пароль (минимум 6 символов)";
    authMsg = "";
    render();
    return;
  }
  if (type === "signup" && nickname.length < 2) {
    authErr = "Введите ник для рейтинга (от 2 символов)";
    authMsg = "";
    render();
    return;
  }
  authBusy = true;
  authErr = "";
  authMsg = "";
  render();
  try {
    const res = type === "signup"
      ? await sb.auth.signUp({ email, password, options: { data: { nickname } } })
      : await sb.auth.signInWithPassword({ email, password });
    if (res.error) {
      authErr = res.error.message;
    } else if (type === "signup" && (!res.data || !res.data.session)) {
      authMsg = "Аккаунт создан! Проверьте почту для подтверждения или войдите.";
    } else {
      user = res.data.user;
      showAuthForm = false;
      await checkAdmin();
      if (isAdmin) startAdminSuite();
      await pullCloud();
      renderAllAdminViews();
    }
  } catch (e) {
    authErr = "Ошибка соединения с сервером";
  }
  authBusy = false;
  render();
}
async function changeNick() {
  if (!sb || !user) return;
  const cur = (user.user_metadata && user.user_metadata.nickname) || fmtLeadName(user.email);
  const next = prompt("Ник для рейтинга:", cur);
  if (!next || next.trim().length < 2) return;
  const { data, error } = await sb.auth.updateUser({ data: { nickname: next.trim().slice(0, 24) } });
  if (!error && data && data.user) {
    user = data.user;
    if (showExamLead) await loadExamLead();
    else render();
  }
}

async function doLogout() {
  if (!sb) return;
  await sb.auth.signOut();
  user = null;
  isAdmin = false;
  showRevMine = false;
  hmSelId = "";
  try { localStorage.removeItem(ADMIN_CACHE_KEY); } catch (e) {}
  stopAdminSuite();
  syncStatus = "";
  render();
  renderAllAdminViews();
}

function toggleAuthForm() {
  showAuthForm = !showAuthForm;
  authErr = "";
  authMsg = "";
  render();
}

function getDueIds(subId, start = 0, end = null) {
  const s = SUBJECTS[subId];
  const lim = end === null ? s.q.length : end;
  const now = Date.now();
  const due = [];
  for (let i = start; i < lim; i++) {
    const rec = srs[srsKey(subId, i)];
    if (rec && rec.d <= now) due.push(i);
  }
  return due;
}

function isKnown(subId, qId) {
  const rec = srs[srsKey(subId, qId)];
  return rec && rec.s >= 1;
}

function countKnown(subId, start = 0, end = null) {
  const s = SUBJECTS[subId];
  const lim = end === null ? s.q.length : end;
  let c = 0;
  for (let i = start; i < lim; i++) if (isKnown(subId, i)) c++;
  return c;
}

function initTheme() {
  const t = localStorage.getItem(THEME_KEY);
  if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t);
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute("data-theme");
  const isDark = cur === "dark" || (!cur && window.matchMedia("(prefers-color-scheme:dark)").matches);
  const next = isDark ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  refreshAllThemes();
}

function selectSubject(subId) {
  currentSubject = subId;
  session = null;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function setMode(m) {
  mode = m;
  render();
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

function makeOptOrder(subId, qId) {
  const n = SUBJECTS[subId].q[qId].o.length;
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(i);
  return shuffle(arr);
}

function startBlock(blockId) {
  const s = sub();
  const b = s.blocks[blockId];
  let ids = [];
  for (let i = b.start; i < b.end; i++) ids.push(i);
  if (mode === "solve") ids = shuffle(ids);
  session = {
    subId: s.id,
    mode: mode,
    title: b.title + " (" + b.range + ")",
    queue: ids,
    idx: 0,
    optOrder: ids.length ? makeOptOrder(s.id, ids[0]) : [],
    selected: new Set(),
    checked: false,
    lastOk: false,
    lastHint: "",
    rightCount: 0,
    wrongCount: 0
  };
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function startSmartRepeat() {
  const s = sub();
  const ids = shuffle(getDueIds(s.id));
  if (!ids.length) return;
  session = {
    subId: s.id,
    mode: mode,
    title: "Умное повторение",
    queue: ids,
    idx: 0,
    optOrder: makeOptOrder(s.id, ids[0]),
    selected: new Set(),
    checked: false,
    lastOk: false,
    lastHint: "",
    rightCount: 0,
    wrongCount: 0
  };
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function startRandom20() {
  const s = sub();
  const allIds = [];
  for (let i = 0; i < s.q.length; i++) allIds.push(i);
  const ids = shuffle(allIds).slice(0, 20);
  session = {
    subId: s.id,
    mode: mode,
    title: "20 случайных вопросов",
    queue: ids,
    idx: 0,
    optOrder: makeOptOrder(s.id, ids[0]),
    selected: new Set(),
    checked: false,
    lastOk: false,
    lastHint: "",
    rightCount: 0,
    wrongCount: 0
  };
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function pickOption(optIdx) {
  if (!session || session.checked) return;
  const q = SUBJECTS[session.subId].q[session.queue[session.idx]];
  if (q.a.length === 1) {
    session.selected = new Set([optIdx]);
    checkAnswer();
  } else {
    if (session.selected.has(optIdx)) session.selected.delete(optIdx);
    else session.selected.add(optIdx);
    render();
  }
}

function checkAnswer() {
  if (!session || session.checked || session.selected.size === 0) return;
  const qId = session.queue[session.idx];
  const q = SUBJECTS[session.subId].q[qId];
  const key = srsKey(session.subId, qId);
  const ansSet = new Set(q.a);
  let ok = session.selected.size === ansSet.size;
  if (ok) {
    for (const v of session.selected) {
      if (!ansSet.has(v)) { ok = false; break; }
    }
  }
  const now = Date.now();
  const prev = srs[key] || { s: 0, d: 0, l: 0 };

  session.checked = true;
  session.lastOk = ok;

  if (ok) {
    session.rightCount++;
    const nextStreak = Math.min(prev.s + 1, INTERVALS.length);
    const interval = INTERVALS[nextStreak - 1];
    srs[key] = { s: nextStreak, d: now + interval, l: prev.l };
    session.lastHint = "Следующее повторение через " + INTERVAL_LABELS[nextStreak - 1];
  } else {
    session.wrongCount++;
    srs[key] = { s: 0, d: now, l: prev.l + 1 };
    const insertAt = Math.min(session.idx + 4, session.queue.length);
    session.queue.splice(insertAt, 0, qId);
    session.lastHint = "Вернётся через " + (insertAt - session.idx - 1) + " вопр. + добавлено в умное повторение";
  }

  saveSRS();

  if (ok && q.a.length === 1) {
    nextQuestion();
    return;
  }

  render();
}

function nextQuestion() {
  if (!session) return;
  session.idx++;
  session.optOrder = session.idx < session.queue.length
    ? makeOptOrder(session.subId, session.queue[session.idx])
    : [];
  session.selected = new Set();
  session.checked = false;
  session.lastOk = false;
  session.lastHint = "";
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function exitSession() {
  session = null;
  if (user && syncStatus === "saving") saveSRS(true);
  render();
}

function resetSubjectProgress() {
  const s = sub();
  if (!s) return;
  if (!confirm("Сбросить прогресс по предмету «" + s.name + "»?")) return;
  for (let i = 0; i < s.q.length; i++) delete srs[srsKey(s.id, i)];
  saveSRS(true);
  render();
}

function renderHome() {
  homeMounted = true;
  const app = document.getElementById("viewHome");
  if (!app) return;
  syncBnavVisibility();
  if (!currentSubject) {
    renderLanding(app);
    return;
  }
  if (!session) {
    renderSubjectHome(app);
    return;
  }
  if (session.mode === "study") {
    renderStudy(app);
    return;
  }
  if (session.idx >= session.queue.length) {
    renderSummary(app);
    return;
  }
  renderQuestion(app);
}

function renderAuthCard() {
  if (!sb) return "";
  if (user) {
    const dispNick = (user.user_metadata && user.user_metadata.nickname) || fmtLeadName(user.email);
    return `<div class="c" style="padding:14px 18px">
      <div class="auth-bar">
        <div>
          <div style="font-weight:700">${esc(dispNick)} <button class="s" style="width:auto;min-height:24px;margin:0 0 0 4px;padding:1px 7px;font-size:11px;border-radius:8px" onclick="changeNick()" title="Изменить ник">✎</button>${isAdmin ? `<span class="badge-adm">${ADM_ICO_SVG}Админ</span>` : ""}</div>
          <div class="mu" style="font-size:12px">${esc(user.email)}</div>
          <div class="mu" id="syncBadge" style="font-size:12px"></div>
        </div>
        <button class="s" onclick="doLogout()">Выйти</button>
      </div>
    </div>`;
  }
  if (!showAuthForm) return "";
  return `<div class="c">
    <div class="hdr" style="margin-bottom:6px">
      <b>Вход / Регистрация</b>
      <button class="s ico" style="width:36px;height:36px;min-height:36px;font-size:15px;border-radius:11px" onclick="toggleAuthForm()">✕</button>
    </div>
    <div class="mu">Чтобы прогресс сохранялся между телефоном и компьютером</div>
    <input id="authNick" type="text" maxlength="24" placeholder="Ник для рейтинга (для регистрации)" autocomplete="nickname">
    <input id="authEmail" type="email" autocomplete="username" placeholder="Email" autocomplete="email">
    <input id="authPass" type="password" autocomplete="current-password" placeholder="Пароль (от 6 символов)" autocomplete="current-password">
    ${authErr ? `<div class="err">${esc(authErr)}</div>` : ""}
    ${authMsg ? `<div class="okmsg">${esc(authMsg)}</div>` : ""}
    <div class="row">
      <button onclick="doAuth('login')" ${authBusy ? "disabled" : ""}>Войти</button>
      <button class="s" onclick="doAuth('signup')" ${authBusy ? "disabled" : ""}>Регистрация</button>
    </div>
  </div>`;
}

function getLandingItems() {
  const items = ["patan", "micro"].map(id => {
    const s = SUBJECTS[id];
    const known = countKnown(id);
    const total = s.q.length;
    const pct = Math.round((known / total) * 100);
    const due = getDueIds(id).length;
    const subTxt = `${total} вопросов · Знаю ${pct}%` + (due > 0 ? ` · к повторению: ${due}` : "");
    return {
      key: id,
      title: `${s.icon} ${s.name}`,
      subtitle: subTxt,
      pill: `${known} / ${total}`,
      pillDone: known === total,
      action: `selectSubject('${id}')`
    };
  });
  items.push(
    {
      key: "patan-bilety",
      title: "🎫 Билеты по патанатомии",
      subtitle: "40 билетов · 120 вопросов · интерактивная карта",
      pill: "40 бил.",
      pillDone: false,
      action: "location.href='./patan-bilety.html'"
    },
    {
      key: "patan-konspekt",
      title: "🔬 Патан",
      subtitle: "40 билетов · 120 вопросов · таблицы на весь экран",
      pill: "Таблицы",
      pillDone: false,
      action: "location.href='./patan-konspekt.html'"
    },
    {
      key: "mikra-konspekt",
      title: "🦠 Микра",
      subtitle: "45 билетов · 135 вопросов · таблицы на весь экран",
      pill: "Таблицы",
      pillDone: false,
      action: "location.href='./mikra-konspekt.html'"
    },
    {
      key: "mikra-praktika",
      title: "🧪 Практика микра",
      subtitle: "26 практических заданий с фото · 58 медико-биологических препаратов",
      pill: "Практика",
      pillDone: false,
      action: "location.href='./mikra-praktika.html'"
    },
    {
      key: "roadmap-v4",
      title: "🌳 Древо патанатомии",
      subtitle: "Общая и частная патологическая анатомия · единая карта",
      pill: "Древо",
      pillDone: false,
      action: "location.href='./roadmap-v4.html'"
    },
    {
      key: "patan-tree-50",
      title: "🌿 Древо зачёта (51–100)",
      subtitle: "6 блоков · 50 вопросов · почки, половые, эндокринка",
      pill: "50 вопр.",
      pillDone: false,
      action: "location.href='./patan-tree-50.html'"
    },
    {
      key: "patan-test-v18",
      title: "🧠 Патанатомия — зачёт",
      subtitle: "100 вопросов · тренажёр с уровнями и мнемоникой",
      pill: "100 вопр.",
      pillDone: false,
      action: "location.href='./patan-test-v18.html'"
    }
  );
  return items;
}

function renderLandingItem(item) {
  const archived = !!pageSettings[item.key];
  const chk = isAdmin
    ? `<label class="arch-chk adm-pin" title="${archived ? "Убрать из архива" : "Отправить в архив"} · только админ">
        <input type="checkbox" ${archived ? "checked" : ""} onchange="toggleArchivePage('${item.key}', this.checked)">
        <span>${archived ? "В архиве" : "В архив"}</span>
      </label>`
    : "";
  return `<div class="subj-row">
    <button class="subj" onclick="${item.action}">
      <div>
        <b>${esc(item.title)}</b>
        <small>${esc(item.subtitle)}</small>
      </div>
      <span class="pill ${item.pillDone ? "done" : ""}">${esc(item.pill)}</span>
    </button>
    ${chk}
  </div>`;
}

function renderLanding(app) {
  const cur = document.documentElement.getAttribute("data-theme");
  const isDark = cur === "dark" || (!cur && window.matchMedia("(prefers-color-scheme:dark)").matches);

  const allItems = getLandingItems();
  const activeItems = allItems.filter(it => !pageSettings[it.key]);
  const archivedItems = allItems.filter(it => !!pageSettings[it.key]);

  const activeHtml = activeItems.length > 0
    ? activeItems.map(renderLandingItem).join("")
    : `<div class="mu" style="margin-top:12px">Все страницы перенесены в архив</div>`;

  const archAdmOnly = archivedItems.length === 0 && isAdmin;
  const archiveSection = (archivedItems.length > 0 || isAdmin)
    ? `<button class="s" style="margin-top:14px;display:flex;align-items:center;justify-content:center;gap:6px" onclick="toggleArchiveView()"${archAdmOnly ? ` title="Видно только админу, пока архив пуст"` : ""}>
        <span>📦 Архив (${archivedItems.length}) ${showArchive ? "▲" : "▼"}</span>${archAdmOnly ? admIco("Видно только админу, пока архив пуст") : ""}
      </button>
      ${showArchive ? `<div class="arch-box">
        <div class="mu" style="margin-bottom:4px">Архивные разделы доступны всем пользователям</div>
        ${archivedItems.length > 0 ? archivedItems.map(renderLandingItem).join("") : `<div class="mu" style="margin-top:8px">В архиве пока пусто</div>`}
      </div>` : ""}`
    : "";

  app.innerHTML = `
    ${renderAuthCard()}
    <div class="c">
      <div class="hdr">
        <div style="display:flex;align-items:center;gap:12px">
          <img src="./logo.png?v=20261223b" alt="Brainstorm" style="width:42px;height:42px;border-radius:14px;object-fit:cover;flex:none">
          <h1 style="margin:0">Brainstorm</h1>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex:none">
          ${renderDailyPlanBtn()}
          ${isAdmin ? `<button class="s ico adm-pin" onclick="location.href='./pc.html'" title="Управление ПК · только админ" aria-label="Управление ПК (только админ)" style="background:var(--badbg);color:var(--bad)"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/></svg></button>` : ""}
          ${(!user && sb) ? `<button class="hdr-pill" style="background:var(--ac);color:var(--on);padding:0 16px" onclick="toggleAuthForm()">Войти</button>` : ""}
          <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
        </div>
      </div>
      ${showDailyPlan ? renderDailyPlanBox() : ""}
      ${activeHtml}
      ${isAdmin ? renderRevMineBox() : ""}
      ${renderExamLeadBox()}
      ${archiveSection}
    </div>
    
  `;
  updateSyncBadge();
}

function renderSubjectHome(app) {
  const s = sub();
  const totalKnown = countKnown(s.id);
  const dueIds = getDueIds(s.id);
  const pct = Math.round((totalKnown / s.q.length) * 100);
  const cur = document.documentElement.getAttribute("data-theme");
  const isDark = cur === "dark" || (!cur && window.matchMedia("(prefers-color-scheme:dark)").matches);

  const blocksHtml = s.blocks.map(b => {
    const total = b.end - b.start;
    const done = countKnown(s.id, b.start, b.end);
    const dueCount = getDueIds(s.id, b.start, b.end).length;
    const subTxt = dueCount > 0 ? b.range + " · к повторению: " + dueCount : b.range;
    return `<button class="blk" onclick="startBlock(${b.id})">
      <div><b>${esc(b.title)}</b><small>${esc(subTxt)}</small></div>
      <span class="pill ${done === total ? "done" : ""}">${done} / ${total}</span>
    </button>`;
  }).join("");

  app.innerHTML = `
    <button class="s back-btn" onclick="selectSubject(null)">← Предметы</button>
    <div class="c">
      <div class="hdr">
        <div>
          <h1>${s.icon} ${esc(s.name)}</h1>
          <div class="mu">Всего вопросов: ${s.q.length} · Знаю: ${totalKnown} (${pct}%)</div>
        </div>
        <button class="s ico" onclick="toggleTheme()" title="Сменить тему">${isDark ? "☀️" : "🌙"}</button>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${dueIds.length > 0 ? `<button class="warn" onclick="startSmartRepeat()">Умное повторение (${dueIds.length})</button>` : ""}
    </div>
    <div class="c">
      <div class="seg">
        <button class="${mode === "solve" ? "on" : ""}" onclick="setMode('solve')">Решать</button>
        <button class="${mode === "study" ? "on" : ""}" onclick="setMode('study')">Учить</button>
      </div>
      <div class="mu" style="margin-bottom:4px">${mode === "solve" ? "Вопросы и варианты в случайном порядке · ошибки возвращаются через 3 вопроса" : "Правильные ответы сразу подсвечены зелёным"}</div>
      <button onclick="startRandom20()" style="margin-top:8px">🎲 20 случайных из всех (${s.q.length})</button>
      ${blocksHtml}
      <button class="s" style="margin-top:16px" onclick="resetSubjectProgress()">Сбросить прогресс предмета</button>
    </div>
  `;
}

function renderStudy(app) {
  const s = SUBJECTS[session.subId];
  const cardsHtml = session.queue.map(qId => {
    const q = s.q[qId];
    const ansSet = new Set(q.a);
    const optsHtml = q.o.map((opt, i) => {
      const isRight = ansSet.has(i);
      return `<div class="study-opt ${isRight ? "right" : ""}">
        <span class="n">${i + 1}</span>
        <span>${esc(opt)}</span>
      </div>`;
    }).join("");
    return `<div class="c">
      <div>
        <span class="tag">Вопрос №${qId + 1}</span>
        ${q.a.length > 1 ? `<span class="tag m">Несколько ответов</span>` : ""}
      </div>
      <div class="q">${esc(q.t)}</div>
      ${optsHtml}
    </div>`;
  }).join("");

  app.innerHTML = `
    <div class="top">
      <button class="s ico" onclick="exitSession()" title="В меню">✕</button>
      <div style="flex:1;font-weight:600">${esc(session.title)} · Учить</div>
      <div class="mu">${session.queue.length} шт.</div>
    </div>
    <div>${cardsHtml}</div>
    <div class="dock"><div class="dk"><button class="s" onclick="exitSession()">Вернуться к блокам</button></div></div>
  `;
}

function renderQuestion(app) {
  const s = SUBJECTS[session.subId];
  const qId = session.queue[session.idx];
  const q = s.q[qId];
  const total = session.queue.length;
  const pct = Math.round(((session.idx + (session.checked ? 1 : 0)) / total) * 100);
  const isMulti = q.a.length > 1;
  const ansSet = new Set(q.a);
  const rec = srs[srsKey(session.subId, qId)];

  const order = (session.optOrder && session.optOrder.length === q.o.length)
    ? session.optOrder
    : q.o.map((_, i) => i);

  const optsHtml = order.map((origIdx, dispIdx) => {
    const opt = q.o[origIdx];
    let cls = "opt";
    if (session.checked) {
      if (ansSet.has(origIdx)) cls += " right";
      else if (session.selected.has(origIdx)) cls += " wrong";
    } else if (session.selected.has(origIdx)) {
      cls += " sel";
    }
    return `<button class="${cls}" onclick="pickOption(${origIdx})" ${session.checked ? "disabled" : ""}>
      <span class="n">${dispIdx + 1}</span>
      <span>${esc(opt)}</span>
    </button>`;
  }).join("");

  let feedbackHtml = "";
  if (session.checked) {
    if (session.lastOk) {
      feedbackHtml = `<div class="res ok">Верно!<small>${esc(session.lastHint)}</small></div>`;
    } else {
      const rightNums = order
        .map((origIdx, dispIdx) => ansSet.has(origIdx) ? dispIdx + 1 : null)
        .filter(x => x !== null)
        .join(", ");
      feedbackHtml = `<div class="res bad">Неверно (правильный ответ: ${rightNums})<small>${esc(session.lastHint)}</small></div>`;
    }
  }

  let dockHtml = "";
  if (!session.checked) {
    if (isMulti) {
      dockHtml = `<button onclick="checkAnswer()" ${session.selected.size === 0 ? "disabled" : ""}>Проверить</button>`;
    } else {
      dockHtml = `<button class="s" disabled>Выберите вариант ответа</button>`;
    }
  } else {
    dockHtml = `<button class="${session.lastOk ? "ok" : ""}" onclick="nextQuestion()">${session.idx + 1 < total ? "Далее" : "Завершить"}</button>`;
  }

  app.innerHTML = `
    <div class="top">
      <button class="s ico" onclick="exitSession()" title="В меню">✕</button>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="mu">${session.idx + 1} / ${total}</div>
    </div>
    <div class="c">
      <div>
        <span class="tag">Вопрос №${qId + 1}</span>
        ${rec && rec.s === 0 && !session.checked ? `<span class="tag r">Повторение</span>` : ""}
      </div>
      <div class="q">${esc(q.t)}</div>
      ${optsHtml}
      ${feedbackHtml}
    </div>
    <div class="dock"><div class="dk">${dockHtml}</div></div>
  `;
}

function renderSummary(app) {
  const totalAns = session.rightCount + session.wrongCount;
  const pct = totalAns ? Math.round((session.rightCount / totalAns) * 100) : 0;
  const dueCount = getDueIds(session.subId).length;
  app.innerHTML = `
    <div class="c">
      <h1 style="text-align:center">${esc(session.title)}</h1>
      <div class="big">${pct}%</div>
      <div class="mu" style="text-align:center">Верно: ${session.rightCount} · Ошибок: ${session.wrongCount}</div>
      ${session.title === "20 случайных вопросов" ? `<button style="margin-top:14px" onclick="startRandom20()">🎲 Ещё 20 случайных</button>` : ""}
      ${dueCount > 0 ? `<button class="warn" style="margin-top:10px" onclick="startSmartRepeat()">Умное повторение (${dueCount})</button>` : ""}
      <button class="s" onclick="exitSession()">Вернуться к блокам</button>
    </div>
  `;
}

// ==========================================
// INSTANT SYNCHRONOUS BOOT
// ==========================================
initTheme();
if (isAdmin) {
  startAdminSuite();
}
try {
  if (location.protocol === "http:" || location.protocol === "https:") {
    history.replaceState({ bsView: activeMainView }, "", location.pathname + location.search);
  }
} catch (e) {}
switchMainView(activeMainView, { fromPop: true, force: true });
prewarmInactiveViews();
fetchPageSettings();
initAuth();
setTimeout(() => { if (sb && !document.hidden) loadExamLead(true); }, 350);
