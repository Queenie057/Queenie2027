/* =========================================================
 * 慢行手记 · 应用逻辑
 * 纯前端静态站点：数据保存在 localStorage，支持导出/导入
 * ========================================================= */
(function () {
  "use strict";

  const STORAGE_KEY = "personal_site_data_v1";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = (obj) => JSON.parse(JSON.stringify(obj));

  function pad(n) { return String(n).padStart(2, "0"); }
  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function monthStr(dateStr) { return (dateStr || "").slice(0, 7); }
  function formatDateCN(dateStr) {
    const p = (dateStr || "").split("-");
    if (p.length < 3) return dateStr || "";
    return p[0] + " 年 " + Number(p[1]) + " 月 " + Number(p[2]) + " 日";
  }
  function yearProgress() {
    const now = new Date();
    const y = now.getFullYear();
    const start = new Date(y, 0, 0);
    const day = Math.floor((now - start) / 86400000) + 1;
    const total = ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365;
    return { year: y, day, total, pct: Math.round((day / total) * 1000) / 10 };
  }

  function normalize(d) {
    const base = clone(window.SEED_DATA);
    const out = Object.assign(base, d || {});
    out.profile = Object.assign(base.profile, (d && d.profile) || {});
    out.vision = Object.assign(base.vision, (d && d.vision) || {});
    out.growth = Object.assign(base.growth, (d && d.growth) || {});
    out.journal = Array.isArray(out.journal) ? out.journal : [];
    out.vision.longTerm = Array.isArray(out.vision.longTerm) ? out.vision.longTerm : [];
    out.vision.annualGoals = Array.isArray(out.vision.annualGoals) ? out.vision.annualGoals : [];
    out.growth.milestones = Array.isArray(out.growth.milestones) ? out.growth.milestones : [];
    out.growth.reviews = Array.isArray(out.growth.reviews) ? out.growth.reviews : [];
    out.growth.habits = Array.isArray(out.growth.habits) ? out.growth.habits : [];
    out.health = Object.assign(base.health, (d && d.health) || {});
    out.health.profile = Object.assign(base.health.profile, (d && d.health && d.health.profile) || {});
    out.health.records = Array.isArray(out.health.records) ? out.health.records : [];
    out.tasks = Array.isArray(out.tasks) ? out.tasks : [];
    return out;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* 忽略损坏的本地缓存 */ }
    return normalize(null);
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch (e) { toast("本地存储不可用，请及时导出备份"); }
  }

  let data = load();
  let view = "overview";
  let jFilter = { tag: "", q: "" };
  let vFilter = "";
  let healthWindow = 30;
  let taskDate = todayStr();
  let toastTimer = null;

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  /* ---------- 通用弹窗 ---------- */
  function openModal(title, bodyHtml, onConfirm, confirmLabel) {
    const root = $("#modalRoot");
    root.hidden = false;
    root.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
        '<h3 class="modal-title">' + esc(title) + '</h3>' +
        '<form id="modalForm">' + bodyHtml +
          '<div class="modal-foot">' +
            '<button type="button" class="btn" id="modalCancel">取消</button>' +
            '<button type="submit" class="btn btn-primary">' + esc(confirmLabel || "保存") + '</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    $("#modalCancel").addEventListener("click", closeModal);
    $("#modalForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (onConfirm($("#modalForm")) !== false) closeModal();
    });
    const first = root.querySelector("input, textarea, select");
    if (first) setTimeout(() => first.focus(), 30);
  }
  function closeModal() {
    const root = $("#modalRoot");
    root.hidden = true;
    root.innerHTML = "";
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modalRoot").hidden) closeModal(); });
  $("#modalRoot").addEventListener("click", (e) => { if (e.target === $("#modalRoot") && !$("#modalRoot").hidden) closeModal(); });

  /* ---------- 图标与顶部导航 ---------- */
  const ICONS = {
    annual: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
    vision: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    health: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M3.5 12h4l2-3 3 6 2-3h6"/>',
    tasks: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 8 1.5 1.5L12 7M8 14l1.5 1.5L12 13M15 8h2M15 14h2"/>',
    journal: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/><path d="M9 7h6M9 11h4"/>'
  };
  const NAV_ITEMS = [
    { key: "annual", label: "我的年度计划" },
    { key: "vision", label: "我的愿景" },
    { key: "health", label: "健康打卡" },
    { key: "tasks", label: "每日计划" },
    { key: "journal", label: "每日日志" }
  ];
  function svgIcon(key) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[key] || ICONS.journal) + '</svg>';
  }
  function pageHead(key, eyebrow, title, desc) {
    return '<div class="page-head">' +
      '<div class="page-icon">' + svgIcon(key) + '</div>' +
      '<div class="eyebrow">' + esc(eyebrow) + '</div>' +
      '<h1 class="page-title">' + esc(title) + '</h1>' +
      '<p class="page-desc">' + esc(desc) + '</p>' +
    '</div>';
  }
  function renderTabs() {
    $("#nav").innerHTML = NAV_ITEMS.map((n) =>
      '<a class="tab' + (view === n.key ? " active" : "") + '" href="#' + n.key + '" data-view="' + n.key + '">' +
        '<span class="tab-icon">' + svgIcon(n.key) + '</span><span>' + esc(n.label) + '</span></a>'
    ).join("");
  }

  /* ---------- 顶栏与进度 ---------- */
  function renderChrome() {
    const p = data.profile;
    $("#brandTitle").textContent = p.name || "个人手记";
    $("#brandSince").textContent = "SINCE " + (p.since || yearProgress().year);
    $("#brandTagline").textContent = p.tagline || "";
    $("#brandMotto").textContent = p.motto || "";
    $("#footerText").textContent = (p.name || "个人手记") + " · 数据仅保存在本机浏览器，记得定期导出备份";
    document.title = (p.name || "个人手记") + " · 个人记录与愿景";

    const y = yearProgress();
    $("#sideYear").textContent = y.year;
    $("#sideYearPct").textContent = y.pct + "%";
    $("#sideYearBar").style.width = y.pct + "%";
    $("#sideYearNote").textContent = "第 " + y.day + " 天 / " + y.total + " 天";
  }

  function statCard(num, label, side) {
    return '<div class="stat"><div class="stat-num">' + esc(num) + '</div><div class="stat-label">' + esc(label) + '</div><div class="stat-side">' + esc(side) + '</div></div>';
  }
  function num(v) {
    if (v === "" || v == null) return null;
    const n = Number(v);
    return isNaN(n) ? null : n;
  }
  function sortedHealth() {
    return data.health.records.slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  }
  function latestHealthValue(field, beforeDate) {
    const recs = sortedHealth();
    for (let i = recs.length - 1; i >= 0; i--) {
      if (beforeDate && recs[i].date >= beforeDate) continue;
      const n = num(recs[i][field]);
      if (n != null) return { value: n, date: recs[i].date };
    }
    return null;
  }
  function bmiOf(weight, heightCm) {
    const w = num(weight), h = num(heightCm);
    if (w == null || h == null || h <= 0) return null;
    return (w / Math.pow(h / 100, 2)).toFixed(1);
  }
  function deltaText(cur, prev, unit, digits) {
    if (cur == null || prev == null) return "";
    const d = Math.round((cur - prev) * Math.pow(10, digits || 1)) / Math.pow(10, digits || 1);
    if (d === 0) return "与上次持平";
    return (d > 0 ? "较上次 +" : "较上次 ") + d + (unit || "");
  }
  function todayHealthSnapshot() {
    const today = todayStr();
    const recs = sortedHealth();
    const todayRec = recs.find((r) => r.date === today) || null;
    const prevWeight = todayRec && num(todayRec.weight) != null
      ? latestHealthValue("weight", today) : null;
    const t = data.tasks.filter((x) => x.date === today);
    return { today, todayRec, prevWeight, tasksTotal: t.length, tasksDone: t.filter((x) => x.done).length };
  }
  function metricTile(label, value, sub, cls) {
    return '<div class="metric-tile"><div class="m-label">' + esc(label) + '</div><div class="m-value">' + esc(value) + '</div>' +
      '<div class="m-sub ' + (cls || "") + '">' + esc(sub || "") + '</div></div>';
  }
  function bindQuickCapture() {
    $("#quickSave").addEventListener("click", () => {
      const el = $("#quickText");
      const text = el.value.trim();
      if (!text) { toast("先写点什么吧"); return; }
      const firstLine = text.split("\n")[0].trim();
      data.journal.unshift({
        id: uid(), date: todayStr(),
        title: firstLine.length > 26 ? firstLine.slice(0, 26) + "…" : firstLine,
        body: text, mood: "平静", tags: ["随手记"]
      });
      save(); render(); toast("已记下这一刻");
    });
  }
  /* ---------- 健康打卡 ---------- */
  function dateOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function healthRecOf(date) {
    return data.health.records.find((r) => r.date === date) || null;
  }
  function viewHealth() {
    const p = data.health.profile;
    const recs = sortedHealth();
    const last = recs.length ? recs[recs.length - 1] : null;
    const weight = last ? num(last.weight) : null;
    const prevW = last ? latestHealthValue("weight", last.date) : null;
    const bmi = bmiOf(weight, p.height);
    const waistNow = last ? num(last.waist) : null;
    const waistFirst = latestHealthValue("waist", "0000-00-00");
    const week = recs.filter((r) => r.date >= dateOffset(-6));
    const sleeps = week.map((r) => num(r.sleep)).filter((v) => v != null);
    const avgSleep = sleeps.length ? (sleeps.reduce((a, b) => a + b, 0) / sleeps.length).toFixed(1) : null;
    const exTotal = week.reduce((s, r) => s + (num(r.exerciseMin) || 0), 0);
    const exDays = week.filter((r) => (num(r.exerciseMin) || 0) > 0).length;
    const pills = [
      ["性别/年龄", p.gender && p.age ? p.gender + " / " + p.age + " 岁" : ""],
      ["身高", p.height ? p.height + " cm" : ""],
      ["初始体重", p.initialWeight ? p.initialWeight + " kg" : ""],
      ["目标", p.goal],
      ["异常指标", p.indicators]
    ].filter((x) => x[1]);

    return (
      pageHead("health", "Health Tracking", "健康打卡", "记录体重、睡眠、三围与运动。所有数值由你自己填写，不预设默认值；看趋势，不看单日起伏。") +

      '<div class="metric-strip" style="margin-top:0;margin-bottom:20px">' +
        metricTile("最近体重", weight != null ? weight + " kg" : "待记录",
          weight != null && prevW ? deltaText(weight, prevW.value, "kg", 1) : (bmi ? "BMI " + bmi : "填写身高可算 BMI"),
          weight != null && prevW ? (weight > prevW.value ? "up" : "down") : "") +
        metricTile("近 7 日平均睡眠", avgSleep != null ? avgSleep + " 小时" : "待记录",
          sleeps.length ? "已记录 " + sleeps.length + " 天" : "尚无睡眠数据") +
        metricTile("最近腰围", waistNow != null ? waistNow + " cm" : "待记录",
          waistNow != null && waistFirst ? "较首次 " + (Math.round((waistNow - waistFirst.value) * 10) / 10) + " cm" : "腰围是重要参考") +
        metricTile("近 7 日运动", exTotal + " 分钟", exDays + " 天有运动记录") +
      '</div>' +

      '<div class="health-top">' +
        '<section class="card">' +
          '<div class="section-head" style="margin:0 0 14px"><h2 style="font-size:17px">每日健康记录</h2>' +
            '<span class="sub">同一天保存会覆盖更新</span></div>' +
          '<div id="healthFormWrap"></div>' +
        '</section>' +
        '<section class="card">' +
          '<div class="section-head" style="margin:0 0 12px"><h2 style="font-size:17px">个人初始档案</h2>' +
            '<button class="btn btn-sm" id="editHealthProfile">编辑</button></div>' +
          (pills.length
            ? pills.map((x) => '<span class="profile-pill">' + esc(x[0]) + '：<b>' + esc(x[1]) + '</b></span>').join("")
            : '<p class="muted" style="font-size:12.5px;margin:0">档案为空。建议补全性别、年龄、身高、初始体重与主要目标，之后才能计算 BMI 与合理的变化区间。</p>') +
          (p.note ? '<div class="review-block"><b>备注</b>' + esc(p.note) + '</div>' : '') +
          '<div class="note-box" style="margin-top:14px">体重、睡眠、三围与指标数据仅保存在本机浏览器，可导出 JSON 备份；就医或咨询营养师时带上这份记录更有参考价值。</div>' +
        '</section>' +
      '</div>' +

      '<div class="section-head"><h2>趋势图</h2>' +
        '<div style="display:flex;gap:6px;align-items:center">' +
          '<button class="chip' + (healthWindow === 14 ? " active" : "") + '" data-hwin="14">近 14 天</button>' +
          '<button class="chip' + (healthWindow === 30 ? " active" : "") + '" data-hwin="30">近 30 天</button>' +
          '<button class="chip' + (healthWindow === 90 ? " active" : "") + '" data-hwin="90">近 90 天</button>' +
        '</div>' +
      '</div>' +
      '<div class="chart-card">' +
        '<div class="chart-head"><h3>体重趋势</h3><span class="sub">只看趋势，不看单日数字</span></div>' +
        '<div id="weightChart"></div>' +
        '<div class="note-box">单日体重涨跌多半来自水分、盐分、排便与进食时间，不一定是脂肪变化。建议看 7 日均值与整体走向；如持续异常或有不适，请咨询医生或注册营养师。</div>' +
      '</div>' +
      '<div class="chart-card">' +
        '<div class="chart-head"><h3>睡眠时长</h3><span class="sub">虚线为 7 小时参考线</span></div>' +
        '<div id="sleepChart"></div>' +
      '</div>' +

      '<div class="section-head"><h2>历史记录</h2><span class="sub">共 ' + recs.length + ' 天</span></div>' +
      '<div class="card table-scroll" id="healthTable"></div>'
    );
  }
  function renderHealthForm(date) {
    const r = healthRecOf(date);
    const val = (k) => r && r[k] != null ? esc(r[k]) : "";
    const sel = (k, opts) => '<option value="">未填写</option>' + opts.map((o) =>
      '<option' + (r && r[k] === o ? " selected" : "") + '>' + o + '</option>').join("");
    $("#healthFormWrap").innerHTML =
      '<form id="healthForm">' +
        '<div class="form-grid">' +
          '<div class="field"><label>日期</label><input class="input" type="date" id="healthDate" name="date" value="' + esc(date) + '"></div>' +
          '<div class="field"><label>体重（kg）</label><input class="input" type="number" step="0.1" name="weight" value="' + val("weight") + '" placeholder="如 62.5"></div>' +
          '<div class="field"><label>睡眠时长（小时）</label><input class="input" type="number" step="0.5" name="sleep" value="' + val("sleep") + '" placeholder="如 7.5"></div>' +
          '<div class="field"><label>睡眠质量</label><select class="select" name="sleepQuality">' + sel("sleepQuality", ["很好", "一般", "较差", "失眠"]) + '</select></div>' +
          '<div class="field"><label>饮水（ml）</label><input class="input" type="number" step="50" name="water" value="' + val("water") + '" placeholder="如 2000"></div>' +
          '<div class="field"><label>排便</label><select class="select" name="bowel">' + sel("bowel", ["正常", "偏少", "偏多", "不畅"]) + '</select></div>' +
        '</div>' +
        '<div style="font-size:12px;color:var(--ink-3);margin:4px 0 8px">三围（cm，可只填其中一项）</div>' +
        '<div class="form-grid">' +
          '<div class="field"><label>胸围</label><input class="input" type="number" step="0.5" name="bust" value="' + val("bust") + '"></div>' +
          '<div class="field"><label>腰围</label><input class="input" type="number" step="0.5" name="waist" value="' + val("waist") + '"></div>' +
          '<div class="field"><label>臀围</label><input class="input" type="number" step="0.5" name="hip" value="' + val("hip") + '"></div>' +
        '</div>' +
        '<div style="font-size:12px;color:var(--ink-3);margin:4px 0 8px">运动情况</div>' +
        '<div class="form-grid">' +
          '<div class="field"><label>运动类型</label><select class="select" name="exerciseType">' + sel("exerciseType", ["快走", "跑步", "力量训练", "骑行", "游泳", "瑜伽/拉伸", "球类", "其他"]) + '</select></div>' +
          '<div class="field"><label>时长（分钟）</label><input class="input" type="number" step="5" name="exerciseMin" value="' + val("exerciseMin") + '"></div>' +
          '<div class="field"><label>强度</label><select class="select" name="exerciseLevel">' + sel("exerciseLevel", ["低", "中", "高"]) + '</select></div>' +
        '</div>' +
        '<div class="field"><label>备注（饮食感受、身体状态等）</label><textarea class="textarea" name="note" style="min-height:64px" placeholder="可选">' + (r ? esc(r.note || "") : "") + '</textarea></div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<span class="faint" style="font-size:11px">' + (r ? "该日期已有记录，保存将更新" : "留空的项不会被填写") + '</span>' +
          '<div style="display:flex;gap:8px">' +
            (r ? '<button type="button" class="btn btn-sm btn-danger" id="healthDel">删除该日</button>' : '') +
            '<button type="submit" class="btn btn-primary btn-sm">' + (r ? "更新记录" : "保存记录") + '</button>' +
          '</div>' +
        '</div>' +
      '</form>';
    $("#healthDate").addEventListener("change", (e) => renderHealthForm(e.target.value || todayStr()));
    $("#healthForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const d = String(f.get("date") || todayStr());
      const keys = ["weight", "sleep", "water", "bust", "waist", "hip", "exerciseMin"];
      const item = { id: (r && r.id) || uid(), date: d };
      keys.forEach((k) => { item[k] = String(f.get(k) || "").trim(); });
      ["sleepQuality", "bowel", "exerciseType", "exerciseLevel", "note"].forEach((k) => {
        item[k] = String(f.get(k) || "").trim();
      });
      const idx = data.health.records.findIndex((x) => x.date === d);
      if (idx >= 0) data.health.records[idx] = item;
      else data.health.records.push(item);
      save(); render(); toast("健康记录已保存");
    });
    if (r) {
      $("#healthDel").addEventListener("click", () => {
        if (!confirm("确定删除 " + d + " 的健康记录吗？")) return;
        data.health.records = data.health.records.filter((x) => x.date !== d);
        save(); render(); toast("已删除");
      });
    }
  }
  function renderHealthCharts() {
    const minDate = dateOffset(-(healthWindow - 1));
    const recs = sortedHealth().filter((r) => r.date >= minDate);
    $("#weightChart").innerHTML = svgWeightChart(recs);
    $("#sleepChart").innerHTML = svgSleepChart(recs);
    const recent = sortedHealth().reverse();
    $("#healthTable").innerHTML = recent.length
      ? '<table class="data-table"><thead><tr><th>日期</th><th>体重</th><th>睡眠</th><th>胸/腰/臀</th><th>运动</th><th>饮水</th><th>操作</th></tr></thead><tbody>' +
        recent.map((r) =>
          '<tr><td class="mono">' + esc(r.date) + '</td>' +
          '<td>' + (r.weight ? esc(r.weight) + ' kg' : '—') + '</td>' +
          '<td>' + (r.sleep ? esc(r.sleep) + ' h' : '—') + (r.sleepQuality ? ' <span class="faint">(' + esc(r.sleepQuality) + ')</span>' : '') + '</td>' +
          '<td>' + ([r.bust, r.waist, r.hip].filter(Boolean).map(esc).join(" / ") || "—") + '</td>' +
          '<td>' + (r.exerciseType || r.exerciseMin ? esc(r.exerciseType || "运动") + (r.exerciseMin ? " " + esc(r.exerciseMin) + " 分" : "") : '—') + '</td>' +
          '<td>' + (r.water ? esc(r.water) + ' ml' : '—') + '</td>' +
          '<td><button class="btn btn-sm btn-ghost" data-hrec="' + esc(r.date) + '">编辑</button></td></tr>'
        ).join("") + '</tbody></table>'
      : '<div class="empty">还没有健康记录，从上方填第一条吧</div>';
  }
  function svgWeightChart(recs) {
    const pts = recs.filter((r) => num(r.weight) != null).map((r) => ({ date: r.date, v: num(r.weight) }));
    if (pts.length < 2) return '<div class="empty" style="padding:24px">至少记录 2 天体重后，这里会显示趋势曲线</div>';
    const W = 680, H = 150, L = 42, R = 14, T = 14, B = 24;
    const vals = pts.map((p) => p.v);
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    const pad = Math.max(0.5, (max - min) * 0.25);
    min -= pad; max += pad;
    const x = (i) => L + (i / (pts.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
    const path = pts.map((p, i) => x(i) + "," + y(p.v).toFixed(1)).join(" ");
    const grid = [min, (min + max) / 2, max].map((v) =>
      '<line x1="' + L + '" y1="' + y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + y(v).toFixed(1) + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
      '<text x="2" y="' + (y(v) + 3).toFixed(1) + '">' + v.toFixed(1) + '</text>').join("");
    return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      grid +
      '<polyline points="' + path + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
      pts.map((p, i) => '<circle cx="' + x(i) + '" cy="' + y(p.v).toFixed(1) + '" r="3" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"><title>' + p.date + ' · ' + p.v + ' kg</title></circle>').join("") +
      '<text x="' + L + '" y="' + (H - 4) + '">' + pts[0].date.slice(5) + '</text>' +
      '<text x="' + (W - R - 44) + '" y="' + (H - 4) + '">' + pts[pts.length - 1].date.slice(5) + '</text>' +
      '</svg>';
  }
  function svgSleepChart(recs) {
    const pts = recs.filter((r) => num(r.sleep) != null).slice(-14).map((r) => ({ date: r.date, v: num(r.sleep) }));
    if (!pts.length) return '<div class="empty" style="padding:24px">记录睡眠时长后，这里会显示柱状图</div>';
    const W = 680, H = 150, L = 34, R = 14, T = 14, B = 24;
    const max = Math.max(9, Math.max.apply(null, pts.map((p) => p.v)) + 0.5);
    const step = (W - L - R) / pts.length;
    const bw = Math.max(8, Math.min(26, step * 0.55));
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const ref = y(7);
    return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<line x1="' + L + '" y1="' + ref.toFixed(1) + '" x2="' + (W - R) + '" y2="' + ref.toFixed(1) + '" stroke="var(--warm)" stroke-dasharray="4 4"/>' +
      '<text x="2" y="' + (ref + 3).toFixed(1) + '">7h</text>' +
      pts.map((p, i) => {
        const bx = L + i * step + (step - bw) / 2;
        const top = y(p.v);
        return '<rect x="' + bx.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, H - B - top).toFixed(1) + '" rx="3" fill="' + (p.v >= 7 ? "var(--accent)" : "var(--gold)") + '"><title>' + p.date + ' · ' + p.v + ' h</title></rect>';
      }).join("") +
      '<text x="' + L + '" y="' + (H - 4) + '">' + pts[0].date.slice(5) + '</text>' +
      '<text x="' + (W - R - 44) + '" y="' + (H - 4) + '">' + pts[pts.length - 1].date.slice(5) + '</text>' +
      '</svg>';
  }
  function bindHealth() {
    renderHealthForm(todayStr());
    renderHealthCharts();
    $("#editHealthProfile").addEventListener("click", openHealthProfileForm);
    $("#view").querySelectorAll("[data-hwin]").forEach((b) => {
      b.addEventListener("click", () => { healthWindow = Number(b.getAttribute("data-hwin")); render(); });
    });
  }
  function bindHealthDelegated(root) {
    root.addEventListener("click", (e) => {
      if (view !== "health") return;
      const btn = e.target.closest("[data-hrec]");
      if (btn) {
        const d = btn.getAttribute("data-hrec");
        renderHealthForm(d);
        $("#healthFormWrap").scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }
  function openHealthProfileForm() {
    const p = data.health.profile;
    const f = (name, label, value, placeholder, type) =>
      '<div class="field"><label>' + label + '</label><input class="input" type="' + (type || "text") + '" name="' + name + '" value="' + esc(value) + '" placeholder="' + esc(placeholder || "") + '"></div>';
    const body =
      '<div class="form-grid cols-2">' +
        f("gender", "性别", p.gender, "如：女 / 男") +
        f("age", "年龄", p.age, "如：30") +
        f("height", "身高（cm）", p.height, "如：165", "number") +
        f("initialWeight", "初始体重（kg）", p.initialWeight, "如：62.0", "number") +
        f("initialWaist", "初始腰围（cm）", p.initialWaist, "如：78", "number") +
        f("goal", "主要目标", p.goal, "如：减重 / 控尿酸 / 维持") +
      '</div>' +
      '<div class="field"><label>体检异常指标（有数值请写明，没有可留空）</label><textarea class="textarea" name="indicators" style="min-height:70px" placeholder="如：尿酸 430 μmol/L、LDL-C 3.6 mmol/L、ALT 偏高">' + esc(p.indicators || "") + '</textarea></div>' +
      '<div class="field"><label>备注（病史、用药、忌口等）</label><textarea class="textarea" name="note" style="min-height:64px">' + esc(p.note || "") + '</textarea></div>' +
      '<div class="note-box">所有信息仅保存在本机浏览器，不上传、不预设；可随时修改或导出备份。</div>';
    openModal("编辑个人初始档案", body, (form) => {
      const fd = new FormData(form);
      ["gender", "age", "height", "initialWeight", "initialWaist", "goal", "indicators", "note"].forEach((k) => {
        p[k] = String(fd.get(k) || "").trim();
      });
      save(); render(); toast("档案已更新");
    });
  }

  /* ---------- 每日任务 ---------- */
  function todayLinkStrip() {
    const s = todayHealthSnapshot();
    const r = s.todayRec;
    const hText = r
      ? "体重 " + (r.weight || "—") + " kg · 睡眠 " + (r.sleep || "—") + " h · 运动 " + (r.exerciseMin || "—") + " 分钟"
      : "今日尚未打卡";
    const jText = data.journal.some((e) => e.date === s.today) ? "已写" : "未写";
    return '<div class="note-box" style="margin-bottom:18px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
      '<span>今日健康：' + esc(hText) + ' · 每日日志：' + jText + '</span>' +
      '<span><a href="#health" style="text-decoration:underline">去健康打卡</a> · <a href="#journal" style="text-decoration:underline">去写日志</a></span>' +
    '</div>';
  }
  function viewTasks() {
    const dates = Array.from(new Set(data.tasks.map((t) => t.date))).sort().reverse();
    return (
      pageHead("tasks", "Daily Plan", "每日计划", "把今天要做的事拆成能打勾的小项。完成率只是参考，稳定推进比一次做完更重要。") +
      todayLinkStrip() +
      '<div class="task-date-bar">' +
        '<input class="input" type="date" id="taskDate" value="' + esc(taskDate) + '">' +
        '<button class="btn btn-sm" id="taskToday">今天</button>' +
        '<button class="btn btn-sm" id="taskYesterday">昨天</button>' +
        '<span class="faint" style="font-size:12px">切换日期查看或补记历史任务</span>' +
      '</div>' +
      '<div class="card task-progress-card" id="taskProgress"></div>' +
      '<div class="card">' +
        '<div class="task-add-row">' +
          '<input class="input" id="taskText" placeholder="添加一个今天要完成的小任务，回车即可…">' +
          '<select class="select" id="taskCat">' +
            ["健康", "学习", "工作", "生活", "其他"].map((c) => '<option>' + c + '</option>').join("") +
          '</select>' +
          '<button class="btn btn-primary" id="taskAdd">添加</button>' +
        '</div>' +
        '<div class="suggest-row">' +
          '<span class="s-label">快捷添加：</span>' +
          ["记录体重与睡眠", "运动 30 分钟", "写一条每日日志", "23:30 前准备睡觉"].map((s) =>
            '<button class="chip" data-suggest="' + esc(s) + '">+ ' + esc(s) + '</button>').join("") +
        '</div>' +
        '<div id="taskList"></div>' +
      '</div>' +
      (dates.length
        ? '<div class="section-head"><h2>有记录的日期</h2></div><div class="card"><div class="task-date-list">' +
          dates.slice(0, 20).map((d) => {
            const items = data.tasks.filter((t) => t.date === d);
            const done = items.filter((t) => t.done).length;
            return '<button class="chip' + (d === taskDate ? " active" : "") + '" data-taskday="' + esc(d) + '">' + esc(d.slice(5)) + ' · ' + done + '/' + items.length + '</button>';
          }).join("") + '</div></div>'
        : '')
    );
  }
  function renderTaskList() {
    const items = data.tasks.filter((t) => t.date === taskDate);
    const done = items.filter((t) => t.done).length;
    const pct = items.length ? Math.round((done / items.length) * 100) : 0;
    $("#taskProgress").innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">' +
        '<span style="font-family:var(--serif);font-size:16px">' + esc(taskDate) + ' 任务进度</span>' +
        '<span class="mono muted">' + done + ' / ' + items.length + ' · ' + pct + '%</span>' +
      '</div>' +
      '<div class="progress-track" style="margin:0"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
    $("#taskList").innerHTML = items.length
      ? items.map((t) =>
          '<div class="task-item' + (t.done ? " done" : "") + '">' +
            '<input type="checkbox" data-t-check="' + esc(t.id) + '"' + (t.done ? " checked" : "") + '>' +
            '<span class="t-text">' + esc(t.text) + '</span>' +
            '<span class="tag">' + esc(t.category || "其他") + '</span>' +
            '<button class="btn btn-sm btn-ghost" data-t-edit="' + esc(t.id) + '">编辑</button>' +
            '<button class="btn btn-sm btn-danger" data-t-del="' + esc(t.id) + '">删除</button>' +
          '</div>'
        ).join("")
      : '<div class="empty">这一天还没有任务。可以从上面快捷添加，或自己写一条。</div>';
  }
  function addTask(text, category) {
    const t = String(text || "").trim();
    if (!t) return;
    data.tasks.push({ id: uid(), date: taskDate, text: t, category: category || "其他", done: false });
    save(); renderTaskList(); toast("已添加任务");
  }
  function bindTasks() {
    $("#taskDate").addEventListener("change", (e) => { taskDate = e.target.value || todayStr(); render(); });
    $("#taskToday").addEventListener("click", () => { taskDate = todayStr(); render(); });
    $("#taskYesterday").addEventListener("click", () => { taskDate = dateOffset(-1); render(); });
    $("#taskAdd").addEventListener("click", () => {
      addTask($("#taskText").value, $("#taskCat").value);
      $("#taskText").value = "";
      $("#taskText").focus();
    });
    $("#taskText").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addTask($("#taskText").value, $("#taskCat").value);
        $("#taskText").value = "";
      }
    });
    $("#view").querySelectorAll("[data-suggest]").forEach((b) => {
      b.addEventListener("click", () => addTask(b.getAttribute("data-suggest"), "健康"));
    });
    $("#view").querySelectorAll("[data-taskday]").forEach((b) => {
      b.addEventListener("click", () => { taskDate = b.getAttribute("data-taskday"); render(); });
    });
    renderTaskList();
  }
  function bindTasksDelegated(root) {
    root.addEventListener("change", (e) => {
      if (view !== "tasks") return;
      const cb = e.target.closest("[data-t-check]");
      if (!cb) return;
      const t = data.tasks.find((x) => x.id === cb.getAttribute("data-t-check"));
      if (t) { t.done = cb.checked; save(); renderTaskList(); }
    });
    root.addEventListener("click", (e) => {
      if (view !== "tasks") return;
      const del = e.target.closest("[data-t-del]");
      const edit = e.target.closest("[data-t-edit]");
      if (del) {
        data.tasks = data.tasks.filter((x) => x.id !== del.getAttribute("data-t-del"));
        save(); render(); toast("已删除任务");
      }
      if (edit) {
        const t = data.tasks.find((x) => x.id === edit.getAttribute("data-t-edit"));
        if (!t) return;
        openModal("编辑任务",
          '<div class="field"><label>任务内容</label><input class="input" name="text" value="' + esc(t.text) + '"></div>' +
          '<div class="field"><label>分类</label><select class="select" name="category">' +
            ["健康", "学习", "工作", "生活", "其他"].map((c) => '<option' + (t.category === c ? " selected" : "") + '>' + c + '</option>').join("") +
          '</select></div>', (form) => {
            const fd = new FormData(form);
            t.text = String(fd.get("text") || "").trim();
            t.category = String(fd.get("category") || "其他");
            if (!t.text) return false;
            save(); render(); toast("已更新");
          });
      }
    });
  }

  /* ---------- 每日日志 ---------- */
  function allTags() {
    const set = new Set();
    data.journal.forEach((e) => (e.tags || []).forEach((t) => set.add(t)));
    return Array.from(set);
  }
  function viewJournal() {
    return (
      pageHead("journal", "Daily Journal", "每日日志", "不必工整，不必深刻。把经过的日子留下一点痕迹，日后回看就有了坐标。") +
      '<section class="quick-capture" style="margin-top:0;margin-bottom:24px">' +
        '<div class="qc-head"><h2>随手记一笔</h2><span class="hint">保存后可在下方编辑标题、心情与标签</span></div>' +
        '<div class="card">' +
          '<textarea class="textarea" id="quickText" placeholder="今天发生了什么？想到什么？不用写长，一句话也可以……"></textarea>' +
          '<div class="qc-foot"><span class="hint">默认日期为今天</span>' +
            '<button class="btn btn-primary btn-sm" id="quickSave">记下这一刻</button></div>' +
        '</div>' +
      '</section>' +
      '<div class="toolbar">' +
        '<div class="search-box"><input class="input" id="jSearch" placeholder="搜索标题、正文或标签…" value="' + esc(jFilter.q) + '"></div>' +
        '<button class="btn btn-primary" id="jAdd">写一条记录</button>' +
        '<button class="btn" id="jExportMd">导出 Markdown</button>' +
      '</div>' +
      '<div class="chip-row" id="jChips"></div>' +
      '<div id="journalList"></div>'
    );
  }
  function renderJournalList() {
    const tags = allTags();
    $("#jChips").innerHTML =
      '<button class="chip' + (jFilter.tag === "" ? " active" : "") + '" data-tag="">全部</button>' +
      tags.map((t) => '<button class="chip' + (jFilter.tag === t ? " active" : "") + '" data-tag="' + esc(t) + '">#' + esc(t) + '</button>').join("");

    const q = jFilter.q.trim().toLowerCase();
    const items = data.journal.filter((e) => {
      if (jFilter.tag && !(e.tags || []).includes(jFilter.tag)) return false;
      if (q) {
        const hay = ((e.title || "") + " " + (e.body || "") + " " + (e.tags || []).join(" ") + " " + (e.mood || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    if (!items.length) {
      $("#journalList").innerHTML = '<div class="empty">没有符合条件的记录</div>';
      return;
    }
    let html = "", curMonth = "";
    items.forEach((e) => {
      const m = monthStr(e.date);
      if (m !== curMonth) {
        curMonth = m;
        html += '<div class="month-label">' + esc(m ? m.replace("-", " 年 ") + " 月" : "未标注日期") + '</div>';
      }
      html +=
        '<article class="entry-card">' +
          '<div class="entry-top">' +
            '<div><div class="entry-date">' + esc(e.date) + (e.mood ? ' · <span class="tag tag-accent">' + esc(e.mood) + '</span>' : "") + '</div>' +
            '<h3 class="entry-title">' + esc(e.title || "无题") + '</h3></div>' +
          '</div>' +
          '<div class="entry-body">' + esc(e.body || "") + '</div>' +
          '<div class="entry-foot">' +
            '<div class="entry-tags">' + (e.tags || []).map((t) => '<span class="tag">#' + esc(t) + '</span>').join("") + '</div>' +
            '<div class="entry-ops">' +
              '<button class="btn btn-sm btn-ghost" data-edit="' + esc(e.id) + '">编辑</button>' +
              '<button class="btn btn-sm btn-danger" data-del="' + esc(e.id) + '">删除</button>' +
            '</div>' +
          '</div>' +
        '</article>';
    });
    $("#journalList").innerHTML = html;
  }
  function bindJournal() {
    bindQuickCapture();
    $("#jSearch").addEventListener("input", (e) => { jFilter.q = e.target.value; renderJournalList(); });
    $("#jChips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tag]");
      if (!btn) return;
      jFilter.tag = btn.getAttribute("data-tag");
      renderJournalList();
    });
    $("#journalList").addEventListener("click", (e) => {
      const edit = e.target.closest("[data-edit]");
      const del = e.target.closest("[data-del]");
      if (edit) openJournalForm(edit.getAttribute("data-edit"));
      if (del) {
        const id = del.getAttribute("data-del");
        if (confirm("确定删除这条记录吗？")) {
          data.journal = data.journal.filter((x) => x.id !== id);
          save(); render(); toast("已删除");
        }
      }
    });
    $("#jAdd").addEventListener("click", () => openJournalForm(null));
    $("#jExportMd").addEventListener("click", exportMarkdown);
  }
  function openJournalForm(id) {
    const e = id ? data.journal.find((x) => x.id === id) : null;
    const moods = ["平静", "开心", "充实", "松弛", "疲惫", "清醒", "满足", "低落"];
    const body =
      '<div class="row-2">' +
        '<div class="field"><label>日期</label><input class="input" type="date" name="date" value="' + esc(e ? e.date : todayStr()) + '"></div>' +
        '<div class="field"><label>心情</label><select class="select" name="mood">' +
          moods.map((m) => '<option' + (e && e.mood === m ? " selected" : "") + '>' + m + '</option>').join("") +
        '</select></div>' +
      '</div>' +
      '<div class="field"><label>标题</label><input class="input" name="title" placeholder="给今天起个小标题" value="' + esc(e ? e.title : "") + '"></div>' +
      '<div class="field"><label>正文</label><textarea class="textarea" name="body" placeholder="随便写点什么…">' + esc(e ? e.body : "") + '</textarea></div>' +
      '<div class="field"><label>标签（逗号分隔）</label><input class="input" name="tags" placeholder="如：生活, 阅读, 复盘" value="' + esc(e ? (e.tags || []).join(", ") : "") + '"></div>';
    openModal(e ? "编辑记录" : "写一条记录", body, (form) => {
      const f = new FormData(form);
      const tags = String(f.get("tags") || "").split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
      const item = {
        id: e ? e.id : uid(),
        date: String(f.get("date") || todayStr()),
        mood: String(f.get("mood") || ""),
        title: String(f.get("title") || "").trim(),
        body: String(f.get("body") || "").trim(),
        tags
      };
      if (!item.title && !item.body) { toast("标题和正文至少填一项"); return false; }
      if (!item.title) item.title = item.body.slice(0, 20);
      if (e) data.journal[data.journal.findIndex((x) => x.id === e.id)] = item;
      else data.journal.unshift(item);
      save(); render(); toast(e ? "已更新" : "已保存");
    });
  }

  /* ---------- 我的年度计划 ---------- */
  function viewAnnual() {
    const v = data.vision;
    const y = yearProgress();
    const goals = v.annualGoals;
    const avg = goals.length ? Math.round(goals.reduce((s, g) => s + (Number(g.progress) || 0), 0) / goals.length) : 0;
    const doneGoals = goals.filter((g) => (Number(g.progress) || 0) >= 100).length;
    const s = todayHealthSnapshot();
    const domains = Array.from(new Set((data.profile.domains || []).concat(goals.map((g) => g.domain))));
    return (
      pageHead("annual", "Annual Plan", "我的年度计划", "把年度主题拆成可推进的目标，进度自己拖、关键结果自己勾。") +
      '<div class="hero">' +
        '<div class="hero-date">' + esc(v.year) + ' 年度主题</div>' +
        '<h1>' + esc(v.theme || "尚未设定年度主题") + '</h1>' +
        '<p>' + esc(v.themeNote || "") + '</p>' +
        '<div class="year-strip">' +
          '<span class="y-label">' + y.year + ' 年进度</span>' +
          '<div class="progress-track"><div class="progress-fill" style="width:' + y.pct + '%"></div></div>' +
          '<span class="y-note">第 ' + y.day + ' / ' + y.total + ' 天 · ' + y.pct + '%</span>' +
        '</div>' +
      '</div>' +
      '<div class="stats" style="margin-top:18px">' +
        statCard(avg + "%", "年度目标均进度", goals.length + " 个目标在推进") +
        statCard(doneGoals, "已达成目标", "完成度 100%") +
        statCard(s.tasksDone + " / " + s.tasksTotal, "今日任务", "在「每日计划」中管理") +
        statCard(data.journal.length, "累计每日日志", "记录走过的日子") +
      '</div>' +
      '<div style="margin-top:14px"><button class="btn btn-sm" id="editTheme">编辑年度主题</button></div>' +
      '<div class="section-head"><h2>' + esc(v.year) + ' 年度目标</h2><button class="btn btn-primary btn-sm" id="addGoal">新增目标</button></div>' +
      '<div class="chip-row" id="vChips">' +
        '<button class="chip' + (vFilter === "" ? " active" : "") + '" data-domain="">全部领域</button>' +
        domains.map((d) => '<button class="chip' + (vFilter === d ? " active" : "") + '" data-domain="' + esc(d) + '">' + esc(d) + '</button>').join("") +
      '</div>' +
      '<div id="goalList"></div>'
    );
  }
  /* ---------- 我的愿景 ---------- */
  function viewVision() {
    const v = data.vision;
    return (
      pageHead("vision", "Vision & Growth", "我的愿景", "长期方向、成长里程碑与月度复盘，回看自己正在成为什么样的人。") +
      '<div class="section-head" style="margin-top:0"><h2>长期愿景</h2><button class="btn btn-sm" id="addHorizon">新增阶段</button></div>' +
      '<div class="horizon-grid">' +
        (v.longTerm.length ? v.longTerm.map((h, i) =>
          '<div class="horizon-card">' +
            '<div class="horizon-badge">' + esc(h.horizon) + '</div>' +
            '<h3>' + esc(h.title) + '</h3>' +
            '<p>' + esc(h.description) + '</p>' +
            '<div class="horizon-keys">' + (h.keywords || []).map((k) => '<span class="tag tag-gold">' + esc(k) + '</span>').join("") + '</div>' +
            '<div class="entry-ops" style="margin-top:12px">' +
              '<button class="btn btn-sm btn-ghost" data-h-edit="' + i + '">编辑</button>' +
              '<button class="btn btn-sm btn-danger" data-h-del="' + i + '">删除</button>' +
            '</div>' +
          '</div>'
        ).join("") : '<div class="empty">还没有长期愿景</div>') +
      '</div>' +
      growthSectionsHtml()
    );
  }
  function renderGoalList() {
    const goals = data.vision.annualGoals.filter((g) => !vFilter || g.domain === vFilter);
    if (!goals.length) {
      $("#goalList").innerHTML = '<div class="empty">该领域还没有目标</div>';
      return;
    }
    $("#goalList").innerHTML = goals.map((g) => {
      const krs = g.keyResults || [];
      const done = krs.filter((k) => k.done).length;
      return (
        '<article class="goal-card" data-goal="' + esc(g.id) + '">' +
          '<div class="goal-top">' +
            '<div><span class="tag tag-accent">' + esc(g.domain || "未分类") + '</span>' +
              '<h3 class="goal-title">' + esc(g.title) + '</h3>' +
              '<p class="goal-why">' + esc(g.why || "") + '</p>' +
            '</div>' +
            '<div class="entry-ops">' +
              '<button class="btn btn-sm btn-ghost" data-g-edit="' + esc(g.id) + '">编辑</button>' +
              '<button class="btn btn-sm btn-danger" data-g-del="' + esc(g.id) + '">删除</button>' +
            '</div>' +
          '</div>' +
          '<div class="goal-progress-row">' +
            '<input type="range" min="0" max="100" step="5" value="' + (Number(g.progress) || 0) + '" data-g-range="' + esc(g.id) + '">' +
            '<span class="goal-pct" data-g-pct="' + esc(g.id) + '">' + (Number(g.progress) || 0) + '%</span>' +
          '</div>' +
          '<ul class="kr-list">' +
            krs.map((k, i) =>
              '<li class="' + (k.done ? "done" : "") + '">' +
                '<input type="checkbox" data-g-kr="' + esc(g.id) + '" data-kr-i="' + i + '"' + (k.done ? " checked" : "") + '>' +
                '<span>' + esc(k.text) + '</span>' +
              '</li>'
            ).join("") +
          '</ul>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">' +
            '<button class="kr-add" data-kr-add="' + esc(g.id) + '">＋ 添加关键结果</button>' +
            '<span class="faint" style="font-size:11px">关键结果 ' + done + ' / ' + krs.length + '</span>' +
          '</div>' +
        '</article>'
      );
    }).join("");
  }
  function bindAnnual() {
    $("#editTheme").addEventListener("click", () => {
      const v = data.vision;
      const body =
        '<div class="field"><label>年度</label><input class="input" type="number" name="year" value="' + esc(v.year) + '"></div>' +
        '<div class="field"><label>年度主题</label><input class="input" name="theme" value="' + esc(v.theme || "") + '" placeholder="如：站稳 · 扎根 · 展开"></div>' +
        '<div class="field"><label>主题说明</label><textarea class="textarea" name="themeNote" style="min-height:80px">' + esc(v.themeNote || "") + '</textarea></div>';
      openModal("编辑年度主题", body, (form) => {
        const f = new FormData(form);
        v.year = Number(f.get("year")) || yearProgress().year;
        v.theme = String(f.get("theme") || "").trim();
        v.themeNote = String(f.get("themeNote") || "").trim();
        save(); render(); toast("已更新年度主题");
      });
    });
    $("#addGoal").addEventListener("click", () => openGoalForm(null));
    $("#vChips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-domain]");
      if (!btn) return;
      vFilter = btn.getAttribute("data-domain");
      render();
    });
    /* 年度目标的委托事件在 bindAnnualDelegated() 中统一注册，避免重复绑定 */
  }
  function bindVision() {
    $("#addHorizon").addEventListener("click", () => openHorizonForm(null));
    bindGrowth();
  }
  function bindVisionDelegated(root) {
    root.addEventListener("click", (e) => {
      if (view !== "vision") return;
      const hEdit = e.target.closest("[data-h-edit]");
      const hDel = e.target.closest("[data-h-del]");
      if (hEdit) openHorizonForm(Number(hEdit.getAttribute("data-h-edit")));
      if (hDel) {
        if (confirm("确定删除这个阶段愿景吗？")) {
          data.vision.longTerm.splice(Number(hDel.getAttribute("data-h-del")), 1);
          save(); render(); toast("已删除");
        }
      }
    });
  }
  function bindAnnualDelegated(root) {
    root.addEventListener("click", (e) => {
      if (view !== "annual") return;
      const gEdit = e.target.closest("[data-g-edit]");
      const gDel = e.target.closest("[data-g-del]");
      const krAdd = e.target.closest("[data-kr-add]");
      if (gEdit) openGoalForm(gEdit.getAttribute("data-g-edit"));
      if (gDel) {
        const id = gDel.getAttribute("data-g-del");
        if (confirm("确定删除这个年度目标吗？")) {
          data.vision.annualGoals = data.vision.annualGoals.filter((x) => x.id !== id);
          save(); render(); toast("已删除");
        }
      }
      if (krAdd) {
        const id = krAdd.getAttribute("data-kr-add");
        openModal("添加关键结果", '<div class="field"><label>具体可检验的结果</label><input class="input" name="text" placeholder="如：每月输出 2 篇笔记"></div>', (form) => {
          const text = String(new FormData(form).get("text") || "").trim();
          if (!text) return false;
          const g = data.vision.annualGoals.find((x) => x.id === id);
          if (g) { g.keyResults = g.keyResults || []; g.keyResults.push({ text, done: false }); save(); render(); toast("已添加"); }
        }, "添加");
      }
    });
    root.addEventListener("input", (e) => {
      if (view !== "annual") return;
      const range = e.target.closest("[data-g-range]");
      if (!range) return;
      const g = data.vision.annualGoals.find((x) => x.id === range.getAttribute("data-g-range"));
      if (g) {
        g.progress = Number(range.value);
        const label = $('[data-g-pct="' + g.id + '"]');
        if (label) label.textContent = g.progress + "%";
        save();
      }
    });
    root.addEventListener("change", (e) => {
      if (view !== "annual") return;
      const cb = e.target.closest("[data-g-kr]");
      if (!cb) return;
      const g = data.vision.annualGoals.find((x) => x.id === cb.getAttribute("data-g-kr"));
      if (g && g.keyResults[Number(cb.getAttribute("data-kr-i"))]) {
        g.keyResults[Number(cb.getAttribute("data-kr-i"))].done = cb.checked;
        save(); renderGoalList();
      }
    });
  }
  function openHorizonForm(idx) {
    const h = idx == null ? null : data.vision.longTerm[idx];
    const body =
      '<div class="field"><label>时间跨度</label><input class="input" name="horizon" value="' + esc(h ? h.horizon : "3 年") + '" placeholder="如：3 年 / 5 年 / 10 年"></div>' +
      '<div class="field"><label>愿景标题</label><input class="input" name="title" value="' + esc(h ? h.title : "") + '"></div>' +
      '<div class="field"><label>描述</label><textarea class="textarea" name="description">' + esc(h ? h.description : "") + '</textarea></div>' +
      '<div class="field"><label>关键词（逗号分隔）</label><input class="input" name="keywords" value="' + esc(h ? (h.keywords || []).join(", ") : "") + '"></div>';
    openModal(h ? "编辑阶段愿景" : "新增阶段愿景", body, (form) => {
      const f = new FormData(form);
      const item = {
        horizon: String(f.get("horizon") || "").trim(),
        title: String(f.get("title") || "").trim(),
        description: String(f.get("description") || "").trim(),
        keywords: String(f.get("keywords") || "").split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean)
      };
      if (!item.title) { toast("请填写愿景标题"); return false; }
      if (h) data.vision.longTerm[idx] = item;
      else data.vision.longTerm.push(item);
      save(); render(); toast("已保存");
    });
  }
  function openGoalForm(id) {
    const g = id ? data.vision.annualGoals.find((x) => x.id === id) : null;
    const domains = data.profile.domains || ["健康", "学习", "事业", "关系", "财务", "内心"];
    const body =
      '<div class="row-2">' +
        '<div class="field"><label>领域</label><select class="select" name="domain">' +
          domains.map((d) => '<option' + (g && g.domain === d ? " selected" : "") + '>' + esc(d) + '</option>').join("") +
        '</select></div>' +
        '<div class="field"><label>当前进度（%）</label><input class="input" type="number" min="0" max="100" step="5" name="progress" value="' + (g ? (Number(g.progress) || 0) : 0) + '"></div>' +
      '</div>' +
      '<div class="field"><label>目标</label><input class="input" name="title" value="' + esc(g ? g.title : "") + '" placeholder="想达成的具体改变"></div>' +
      '<div class="field"><label>为什么重要</label><input class="input" name="why" value="' + esc(g ? g.why : "") + '"></div>' +
      '<div class="field"><label>关键结果（每行一条）</label><textarea class="textarea" name="krs" placeholder="可检验的具体结果，一行一条">' + esc(g ? (g.keyResults || []).map((k) => k.text).join("\n") : "") + '</textarea></div>';
    openModal(g ? "编辑年度目标" : "新增年度目标", body, (form) => {
      const f = new FormData(form);
      const title = String(f.get("title") || "").trim();
      if (!title) { toast("请填写目标"); return false; }
      const krs = String(f.get("krs") || "").split("\n").map((s) => s.trim()).filter(Boolean)
        .map((text) => ({ text, done: g ? (g.keyResults || []).some((k) => k.text === text && k.done) : false }));
      const item = {
        id: g ? g.id : uid(),
        domain: String(f.get("domain") || ""),
        title,
        why: String(f.get("why") || "").trim(),
        progress: Math.max(0, Math.min(100, Number(f.get("progress")) || 0)),
        keyResults: krs
      };
      if (g) data.vision.annualGoals[data.vision.annualGoals.findIndex((x) => x.id === g.id)] = item;
      else data.vision.annualGoals.push(item);
      save(); render(); toast("已保存");
    });
  }

  /* ---------- 成长足迹（并入「我的愿景」页） ---------- */
  function growthSectionsHtml() {
    const g = data.growth;
    const milestones = g.milestones.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const reviews = g.reviews.slice().sort((a, b) => (b.month || "").localeCompare(a.month || ""));
    return (
      '<div class="section-head" style="margin-top:38px"><h2>里程碑时间线</h2><button class="btn btn-primary btn-sm" id="addMilestone">记录里程碑</button></div>' +
      '<div class="card">' +
        (milestones.length
          ? '<div class="timeline">' + milestones.map((m) =>
              '<div class="tl-item">' +
                '<div class="tl-date">' + esc(m.date) + '</div>' +
                '<h3 class="tl-title">' + esc(m.title) + ' <span class="tag tag-warm">' + esc(m.category || "成长") + '</span></h3>' +
                '<p class="tl-detail">' + esc(m.detail || "") + '</p>' +
                '<div class="entry-ops" style="margin-top:8px">' +
                  '<button class="btn btn-sm btn-ghost" data-m-edit="' + esc(m.id) + '">编辑</button>' +
                  '<button class="btn btn-sm btn-danger" data-m-del="' + esc(m.id) + '">删除</button>' +
                '</div>' +
              '</div>'
            ).join("") + '</div>'
          : '<div class="empty">还没有记录里程碑</div>') +
      '</div>' +
      '<div class="section-head"><h2>月度复盘</h2><button class="btn btn-sm" id="addReview">写一篇复盘</button></div>' +
      '<div class="review-grid">' +
        (reviews.length ? reviews.map((r) =>
          '<div class="review-card">' +
            '<div class="review-head"><span class="review-month">' + esc(r.month) + '</span><span class="tag tag-gold">关键词：' + esc(r.keyword || "—") + '</span></div>' +
            '<div class="review-block"><b>收获</b>' + esc(r.gains || "") + '</div>' +
            '<div class="review-block"><b>不足 / 觉察</b>' + esc(r.lessons || "") + '</div>' +
            '<div class="review-block"><b>下月调整</b>' + esc(r.next || "") + '</div>' +
            '<div class="entry-ops" style="margin-top:14px">' +
              '<button class="btn btn-sm btn-ghost" data-r-edit="' + esc(r.id) + '">编辑</button>' +
              '<button class="btn btn-sm btn-danger" data-r-del="' + esc(r.id) + '">删除</button>' +
            '</div>' +
          '</div>'
        ).join("") : '<div class="empty">还没有月度复盘</div>') +
      '</div>' +
      '<div class="section-head"><h2>习惯打卡</h2><button class="btn btn-sm" id="addHabit">新增习惯</button></div>' +
      '<div id="habitList"></div>'
    );
  }
  function renderHabits() {
    const days = [];
    const now = new Date();
    for (let i = 83; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push(d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()));
    }
    $("#habitList").innerHTML = data.growth.habits.map((h) => {
      const set = new Set(h.days || []);
      const count = days.filter((d) => set.has(d)).length;
      return (
        '<div class="habit-card">' +
          '<div class="habit-head">' +
            '<div><span class="habit-name">' + esc(h.name) + '</span> <span class="habit-note">' + esc(h.note || "") + '</span></div>' +
            '<div style="display:flex;align-items:center;gap:10px">' +
              '<span class="habit-streak">近 12 周 ' + count + ' 天</span>' +
              '<button class="btn btn-sm btn-danger" data-hb-del="' + esc(h.id) + '">删除</button>' +
            '</div>' +
          '</div>' +
          '<div class="heatmap">' + days.map((d) =>
            '<button type="button" class="heat-cell' + (set.has(d) ? " on" : "") + '" title="' + d + '" data-hb="' + esc(h.id) + '" data-day="' + d + '"></button>'
          ).join("") + '</div>' +
          '<div class="heatmap-hint">点击方格可打卡 / 取消，覆盖最近 12 周</div>' +
        '</div>'
      );
    }).join("") || '<div class="empty">还没有习惯，点击右上方新增</div>';
  }
  function bindGrowth() {
    $("#addMilestone").addEventListener("click", () => openMilestoneForm(null));
    $("#addReview").addEventListener("click", () => openReviewForm(null));
    $("#addHabit").addEventListener("click", () => {
      openModal("新增习惯", '<div class="field"><label>习惯名称</label><input class="input" name="name" placeholder="如：早睡 / 阅读"></div>' +
        '<div class="field"><label>备注</label><input class="input" name="note" placeholder="可选"></div>', (form) => {
        const f = new FormData(form);
        const name = String(f.get("name") || "").trim();
        if (!name) return false;
        data.growth.habits.push({ id: uid(), name, note: String(f.get("note") || "").trim(), days: [] });
        save(); render(); toast("已添加习惯");
      });
    });
  }
  function bindGrowthDelegated(root) {
    root.addEventListener("click", (e) => {
      if (view !== "vision") return;
      const mEdit = e.target.closest("[data-m-edit]");
      const mDel = e.target.closest("[data-m-del]");
      const rEdit = e.target.closest("[data-r-edit]");
      const rDel = e.target.closest("[data-r-del]");
      const hbDel = e.target.closest("[data-hb-del]");
      const cell = e.target.closest("[data-hb]");
      if (mEdit) openMilestoneForm(mEdit.getAttribute("data-m-edit"));
      if (mDel && confirm("确定删除这个里程碑吗？")) {
        data.growth.milestones = data.growth.milestones.filter((x) => x.id !== mDel.getAttribute("data-m-del"));
        save(); render(); toast("已删除");
      }
      if (rEdit) openReviewForm(rEdit.getAttribute("data-r-edit"));
      if (rDel && confirm("确定删除这篇复盘吗？")) {
        data.growth.reviews = data.growth.reviews.filter((x) => x.id !== rDel.getAttribute("data-r-del"));
        save(); render(); toast("已删除");
      }
      if (hbDel && confirm("确定删除这个习惯及其打卡记录吗？")) {
        data.growth.habits = data.growth.habits.filter((x) => x.id !== hbDel.getAttribute("data-hb-del"));
        save(); render(); toast("已删除");
      }
      if (cell) {
        const h = data.growth.habits.find((x) => x.id === cell.getAttribute("data-hb"));
        const d = cell.getAttribute("data-day");
        if (h) {
          h.days = h.days || [];
          const i = h.days.indexOf(d);
          if (i >= 0) h.days.splice(i, 1); else h.days.push(d);
          save(); renderHabits();
        }
      }
    });
  }
  function openMilestoneForm(id) {
    const m = id ? data.growth.milestones.find((x) => x.id === id) : null;
    const body =
      '<div class="row-2">' +
        '<div class="field"><label>时间</label><input class="input" name="date" value="' + esc(m ? m.date : todayStr().slice(0, 7)) + '" placeholder="2027-01"></div>' +
        '<div class="field"><label>类别</label><select class="select" name="category">' +
          ["习惯", "学习", "事业", "生活", "转折", "关系"].map((c) => '<option' + (m && m.category === c ? " selected" : "") + '>' + c + '</option>').join("") +
        '</select></div>' +
      '</div>' +
      '<div class="field"><label>里程碑标题</label><input class="input" name="title" value="' + esc(m ? m.title : "") + '"></div>' +
      '<div class="field"><label>具体经过与意义</label><textarea class="textarea" name="detail">' + esc(m ? m.detail : "") + '</textarea></div>';
    openModal(m ? "编辑里程碑" : "记录里程碑", body, (form) => {
      const f = new FormData(form);
      const title = String(f.get("title") || "").trim();
      if (!title) { toast("请填写标题"); return false; }
      const item = { id: m ? m.id : uid(), date: String(f.get("date") || ""), category: String(f.get("category") || ""), title, detail: String(f.get("detail") || "").trim() };
      if (m) data.growth.milestones[data.growth.milestones.findIndex((x) => x.id === m.id)] = item;
      else data.growth.milestones.push(item);
      save(); render(); toast("已保存");
    });
  }
  function openReviewForm(id) {
    const r = id ? data.growth.reviews.find((x) => x.id === id) : null;
    const body =
      '<div class="row-2">' +
        '<div class="field"><label>月份</label><input class="input" name="month" value="' + esc(r ? r.month : todayStr().slice(0, 7)) + '" placeholder="2027-01"></div>' +
        '<div class="field"><label>本月关键词</label><input class="input" name="keyword" value="' + esc(r ? r.keyword : "") + '"></div>' +
      '</div>' +
      '<div class="field"><label>收获</label><textarea class="textarea" name="gains" style="min-height:80px">' + esc(r ? r.gains : "") + '</textarea></div>' +
      '<div class="field"><label>不足 / 觉察</label><textarea class="textarea" name="lessons" style="min-height:80px">' + esc(r ? r.lessons : "") + '</textarea></div>' +
      '<div class="field"><label>下月调整</label><textarea class="textarea" name="next" style="min-height:80px">' + esc(r ? r.next : "") + '</textarea></div>';
    openModal(r ? "编辑月度复盘" : "写一篇月度复盘", body, (form) => {
      const f = new FormData(form);
      const item = {
        id: r ? r.id : uid(),
        month: String(f.get("month") || ""),
        keyword: String(f.get("keyword") || "").trim(),
        gains: String(f.get("gains") || "").trim(),
        lessons: String(f.get("lessons") || "").trim(),
        next: String(f.get("next") || "").trim()
      };
      if (r) data.growth.reviews[data.growth.reviews.findIndex((x) => x.id === r.id)] = item;
      else data.growth.reviews.push(item);
      save(); render(); toast("已保存");
    });
  }

  /* ---------- 数据管理弹窗 ---------- */
  function openDataModal() {
    const body =
      '<p class="muted" style="font-size:12.5px;margin:0 0 14px">所有内容（含体重、睡眠、三围等健康数据）仅保存在当前浏览器本地，不上传服务器。换设备或清理浏览器前请先导出备份。</p>' +
      '<div class="data-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" id="exportJson">导出 JSON 备份</button>' +
        '<button type="button" class="btn btn-sm" id="importJson">导入 JSON</button>' +
        '<button type="button" class="btn btn-sm" id="exportMd2">导出 Markdown</button>' +
        '<button type="button" class="btn btn-sm btn-danger" id="resetData">恢复示例数据</button>' +
      '</div>' +
      '<input type="file" id="importFile" accept=".json,application/json" hidden>' +
      '<div class="note-box" style="margin-top:16px">上线提示：把 <code>index.html / styles.css / app.js / data.js</code> 上传到 GitHub 仓库并开启 Pages，或接入 Cloudflare Pages，即可免费获得网址与 HTTPS；中国大陆服务器/对象存储需先完成 ICP 备案。要把本机已填内容发布出去，导出 JSON 后把内容替换进 <code>data.js</code> 的 <code>window.SEED_DATA</code>，再重新上传这四个文件。</div>';
    openModal("数据管理与发布", body, () => {}, "关闭");
    $("#exportJson").addEventListener("click", exportJSON);
    $("#exportMd2").addEventListener("click", exportMarkdown);
    $("#importJson").addEventListener("click", () => $("#importFile").click());
    $("#importFile").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== "object") throw new Error("格式不正确");
          data = normalize(parsed);
          save(); closeModal(); render(); toast("导入成功");
        } catch (err) { toast("导入失败：请确认是本站点导出的 JSON 文件"); }
        e.target.value = "";
      };
      reader.readAsText(file, "utf-8");
    });
    $("#resetData").addEventListener("click", () => {
      if (!confirm("将清空当前全部内容并恢复初始示例数据，确定继续？建议先导出备份。")) return;
      data = normalize(null);
      save(); closeModal(); render(); toast("已恢复示例数据");
    });
  }

  /* ---------- 导入导出 ---------- */
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportJSON() {
    download("个人手记-备份-" + todayStr() + ".json", JSON.stringify(data, null, 2), "application/json;charset=utf-8");
    toast("已导出 JSON 备份");
  }
  function exportMarkdown() {
    const lines = ["# " + (data.profile.name || "个人手记"), "", "> " + (data.profile.tagline || ""), ""];
    lines.push("## 愿景规划", "", "**" + data.vision.year + " 年度主题**：" + (data.vision.theme || ""), "");
    (data.vision.longTerm || []).forEach((h) => lines.push("- **" + h.horizon + " · " + h.title + "**：" + (h.description || "")));
    lines.push("", "### 年度目标", "");
    (data.vision.annualGoals || []).forEach((g) => {
      lines.push("- **[" + g.domain + "] " + g.title + "**（" + (g.progress || 0) + "%）" + (g.why ? " — " + g.why : ""));
      (g.keyResults || []).forEach((k) => lines.push("  - [" + (k.done ? "x" : " ") + "] " + k.text));
    });
    lines.push("", "## 每日任务", "");
    const taskDates = Array.from(new Set((data.tasks || []).map((t) => t.date))).sort().reverse();
    if (!taskDates.length) lines.push("（暂无记录）", "");
    taskDates.forEach((d) => {
      const items = data.tasks.filter((t) => t.date === d);
      lines.push("### " + d + "（" + items.filter((t) => t.done).length + "/" + items.length + "）", "");
      items.forEach((t) => lines.push("- [" + (t.done ? "x" : " ") + "] " + t.text + (t.category ? "（" + t.category + "）" : "")));
      lines.push("");
    });
    lines.push("## 健康打卡", "");
    const hp = (data.health && data.health.profile) || {};
    const prof = [["性别/年龄", hp.gender && hp.age ? hp.gender + " / " + hp.age : ""], ["身高", hp.height ? hp.height + " cm" : ""], ["初始体重", hp.initialWeight ? hp.initialWeight + " kg" : ""], ["目标", hp.goal], ["异常指标", hp.indicators]].filter((x) => x[1]);
    lines.push(prof.length ? prof.map((x) => x[0] + "：" + x[1]).join(" · ") : "（初始档案未填写）", "");
    const hRecs = sortedHealth();
    if (!hRecs.length) lines.push("（暂无健康记录）", "");
    hRecs.forEach((r) => {
      const dims = [r.bust, r.waist, r.hip].filter(Boolean).join("/") || "—";
      lines.push("- **" + r.date + "**：体重 " + (r.weight || "—") + " kg · 睡眠 " + (r.sleep || "—") + " h" +
        (r.sleepQuality ? "（" + r.sleepQuality + "）" : "") +
        " · 三围 " + dims +
        " · 运动 " + (r.exerciseType || "—") + " " + (r.exerciseMin || "—") + " 分钟" +
        " · 饮水 " + (r.water || "—") + " ml" + (r.note ? " · 备注：" + r.note : ""));
    });
    lines.push("", "## 每日日志", "");
    (data.journal || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).forEach((e) => {
      lines.push("### " + (e.date || "") + " · " + (e.title || "无题"), "");
      lines.push(e.body || "", "", "标签：" + (e.tags || []).map((t) => "#" + t).join(" "), "");
    });
    lines.push("## 成长记录", "", "### 里程碑", "");
    (data.growth.milestones || []).forEach((m) => lines.push("- **" + m.date + " · " + m.title + "**：" + (m.detail || "")));
    lines.push("", "### 月度复盘", "");
    (data.growth.reviews || []).forEach((r) => {
      lines.push("#### " + r.month + "（关键词：" + (r.keyword || "—") + "）", "", "- 收获：" + (r.gains || ""), "- 觉察：" + (r.lessons || ""), "- 下月调整：" + (r.next || ""), "");
    });
    download("个人手记-" + todayStr() + ".md", lines.join("\n"), "text/markdown;charset=utf-8");
    toast("已导出 Markdown");
  }

  /* ---------- 路由 ---------- */
  const TITLES = {
    annual: "我的年度计划", vision: "我的愿景", health: "健康打卡",
    tasks: "每日计划", journal: "每日日志"
  };
  function currentHashView() {
    const h = (location.hash || "#annual").replace("#", "");
    return TITLES[h] ? h : "annual";
  }
  function render() {
    renderChrome();
    renderTabs();
    const el = $("#view");
    if (view === "annual") { el.innerHTML = viewAnnual(); renderGoalList(); bindAnnual(); }
    else if (view === "vision") { el.innerHTML = viewVision(); renderHabits(); bindVision(); }
    else if (view === "health") { el.innerHTML = viewHealth(); bindHealth(); }
    else if (view === "tasks") { el.innerHTML = viewTasks(); bindTasks(); }
    else { el.innerHTML = viewJournal(); renderJournalList(); bindJournal(); }
    document.title = TITLES[view] + " · " + (data.profile.name || "个人手记");
  }
  function navigate() {
    view = currentHashView();
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", navigate);
  $("#dataBtn").addEventListener("click", openDataModal);
  bindAnnualDelegated($("#view"));
  bindVisionDelegated($("#view"));
  bindGrowthDelegated($("#view"));
  bindHealthDelegated($("#view"));
  bindTasksDelegated($("#view"));

  if (!location.hash) location.hash = "#annual";
  navigate();
})();
