import {
  TOTAL_PLAN_DAYS,
  PROFILE_DEFAULTS,
  DAILY_CHECKLIST_ITEMS,
  calculateHealthMetrics,
  resolveCurrentPlanDay,
  build42DaySchedule,
  resolveDayView,
  upsertWeightLog,
  analyzeWeightTrend,
  computeDayCheckin,
  computePlanOverview,
  buildShareReportText,
} from './core/plan-engine.js';

import {
  HERO_NOTE,
  SIX_WEEK_PHASES,
  ANTI_STARVATION_COMPARISON,
  TAKEOUT_SWAPS,
  PERIOD_CYCLE_PHASES,
} from './data/plan-data.js';

const STORAGE_KEY = 'gentle_95_plan_42d_v2';
const LEGACY_STORAGE_KEY = 'gentle_95_plan_state_v1';

function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const todayStr = getLocalDateStr();

function loadState() {
  const defaultState = {
    startDateStr: todayStr,
    selectedDayNum: 1,
    dayRecordsByNum: {},
    weightLogs: [],
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const startDateStr = parsed.startDateStr || todayStr;
      const autoTodayNum = resolveCurrentPlanDay(startDateStr, todayStr);
      return {
        startDateStr,
        selectedDayNum:
          Number(parsed.selectedDayNum) >= 1 && Number(parsed.selectedDayNum) <= TOTAL_PLAN_DAYS
            ? Number(parsed.selectedDayNum)
            : autoTodayNum,
        dayRecordsByNum:
          parsed.dayRecordsByNum && typeof parsed.dayRecordsByNum === 'object' ? parsed.dayRecordsByNum : {},
        weightLogs: Array.isArray(parsed.weightLogs) ? parsed.weightLogs : [],
      };
    }

    // 兼容旧版体重记录平滑迁移
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (Array.isArray(legacy.weightLogs)) {
        defaultState.weightLogs = legacy.weightLogs;
      }
    }
  } catch {
    // 隐私模式或存储受限时安全降级
  }
  return defaultState;
}

function saveState(nextState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // 静默降级
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const state = loadState();
let schedule = build42DaySchedule(state.startDateStr);
let currentTodayDayNum = resolveCurrentPlanDay(state.startDateStr, todayStr);
let selectedWeekNum = Math.ceil(state.selectedDayNum / 7);
let isAll42Expanded = false;
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function ensureDayRecord(dayNum) {
  const key = String(dayNum);
  if (!state.dayRecordsByNum[key]) {
    state.dayRecordsByNum[key] = { checkedIds: [], waterCups: 0, isPeriod: false };
  }
  return state.dayRecordsByNum[key];
}

function renderHero() {
  document.getElementById('heroGreeting').textContent = HERO_NOTE.greeting;
  document.getElementById('heroHeadline').textContent = HERO_NOTE.headline;
  document.getElementById('heroLetterText').textContent = HERO_NOTE.letter;
  document.getElementById('heroSignature').textContent = HERO_NOTE.signature;

  const metrics = calculateHealthMetrics({
    heightCm: PROFILE_DEFAULTS.heightCm,
    weightJin: PROFILE_DEFAULTS.startWeightJin,
    age: PROFILE_DEFAULTS.age,
  });

  const kpis = [
    { label: '身高 / 当前体重', value: `${metrics.heightCm}cm · 100斤`, sub: `BMI ${metrics.bmi}（本来就很匀称）` },
    { label: '计划周期与目标', value: '42 天 → 95 斤', sub: '6 周稳瘦 5 斤 · 紧致不反弹' },
    { label: '基础代谢保底线', value: `${metrics.bmr} 大卡`, sub: '绝不能吃低于它，保护头发与姨妈' },
    { label: '每日吃饱热量', value: '1380–1450', sub: '生理期自动切 1560 大卡温热餐' },
  ];

  document.getElementById('healthKpiGrid').innerHTML = kpis
    .map(
      (k) => `
      <div class="kpi-tile">
        <span class="kpi-label">${escapeHtml(k.label)}</span>
        <strong class="kpi-value">${escapeHtml(k.value)}</strong>
        <span class="kpi-sub">${escapeHtml(k.sub)}</span>
      </div>`
    )
    .join('');
}

function renderOverviewAndNav() {
  const overview = computePlanOverview(state.dayRecordsByNum, currentTodayDayNum);
  document.getElementById('headerCompletedNum').textContent = String(overview.completedDays);
  document.getElementById('overviewStatsText').textContent =
    `已通关 ${overview.completedDays} / ${TOTAL_PLAN_DAYS} 天（满星 ${overview.fullStarDays} 天）· 连续坚持 ${overview.streak} 天`;
  document.getElementById('overviewProgressFill').style.width = `${overview.completionPct}%`;
  document.getElementById('planStartDate').value = state.startDateStr;
  document.getElementById('jumpTodayBtn').textContent = `回到今天（Day ${currentTodayDayNum}）`;

  // 全部 42 天进度墙
  const wallEl = document.getElementById('all42Wall');
  wallEl.classList.toggle('hidden', !isAll42Expanded);
  document.getElementById('toggleAll42Btn').setAttribute('aria-expanded', String(isAll42Expanded));
  document.getElementById('toggleAll42Btn').textContent = isAll42Expanded
    ? '收起 42 天进度墙 ▴'
    : '展开全部 42 天进度墙 ▾';

  if (isAll42Expanded) {
    wallEl.innerHTML = schedule
      .map((day) => {
        const info = computeDayCheckin(state.dayRecordsByNum[String(day.dayNum)]);
        const classes = ['wall-cell'];
        if (info.isQualified) classes.push('is-done');
        if (info.isPeriod) classes.push('is-period');
        if (day.dayNum === state.selectedDayNum) classes.push('is-selected');
        const mark = info.isAllDone ? '✨' : info.isQualified ? '✓' : info.isPeriod ? '🍵' : day.dateStr.slice(5);
        return `
          <button type="button" class="${classes.join(' ')}" data-select-day="${day.dayNum}" title="Day ${day.dayNum} (${day.dateStr})">
            <strong>D${day.dayNum}</strong>
            <span>${escapeHtml(mark)}</span>
          </button>`;
      })
      .join('');
  }

  // 6 周标签
  document.getElementById('weekTabs').innerHTML = SIX_WEEK_PHASES.map((phase) => {
    const startD = (phase.week - 1) * 7 + 1;
    const endD = phase.week * 7;
    let weekDone = 0;
    for (let d = startD; d <= endD; d += 1) {
      if (computeDayCheckin(state.dayRecordsByNum[String(d)]).isQualified) weekDone += 1;
    }
    const isActive = phase.week === selectedWeekNum;
    return `
      <button type="button" class="week-tab ${isActive ? 'active' : ''}" role="tab" aria-selected="${isActive}" data-week="${phase.week}">
        <span class="week-tab-num">第 ${phase.week} 周</span>
        <span class="week-tab-sub">D${startD}–${endD} · ${weekDone}/7</span>
      </button>`;
  }).join('');

  // 当前周阶段横幅
  const activePhase = SIX_WEEK_PHASES[selectedWeekNum - 1] || SIX_WEEK_PHASES[0];
  document.getElementById('phaseBannerTitle').textContent = activePhase.title;
  document.getElementById('phaseBannerTarget').textContent = `阶段参考 ${activePhase.targetWeight}`;
  document.getElementById('phaseBannerFocus').textContent = activePhase.focus;

  // 当前周 7 天按钮
  const weekStartIdx = (selectedWeekNum - 1) * 7;
  const weekSlice = schedule.slice(weekStartIdx, weekStartIdx + 7);
  document.getElementById('weekDaysGrid').innerHTML = weekSlice
    .map((day) => {
      const info = computeDayCheckin(state.dayRecordsByNum[String(day.dayNum)]);
      const classes = ['day-pill-btn'];
      if (day.dayNum === currentTodayDayNum) classes.push('is-today');
      if (info.isQualified) classes.push('is-qualified');
      if (info.isPeriod) classes.push('is-period');
      if (day.dayNum === state.selectedDayNum) classes.push('active');

      const statusIcon = info.isAllDone
        ? '✨ 满星'
        : info.isQualified
          ? `✓ ${info.completedCount}/5`
          : info.isPeriod
            ? '🍵 经期'
            : day.workout.type === 'rest'
              ? '🌿 放松'
              : '🧘‍♀️ 轻动';

      return `
        <button type="button" class="${classes.join(' ')}" role="tab" aria-selected="${day.dayNum === state.selectedDayNum}" data-select-day="${day.dayNum}">
          <span class="day-pill-num">Day ${day.dayNum}</span>
          <span class="day-pill-date">${escapeHtml(day.dateStr.slice(5))} ${escapeHtml(day.weekdayLabel)}</span>
          <span class="day-pill-status">${escapeHtml(statusIcon)}</span>
        </button>`;
    })
    .join('');
}

function renderActiveDayCard() {
  const baseDay = schedule[state.selectedDayNum - 1] || schedule[0];
  const record = ensureDayRecord(baseDay.dayNum);
  const dayView = resolveDayView(baseDay, record.isPeriod);
  const checkinInfo = computeDayCheckin(record);
  const overview = computePlanOverview(state.dayRecordsByNum, currentTodayDayNum);

  const card = document.getElementById('dayActionCard');
  card.classList.toggle('is-period', dayView.isPeriod);

  document.getElementById('activeDayBadge').textContent = `Day ${dayView.dayNum} / ${TOTAL_PLAN_DAYS}`;
  document.getElementById('activeDayDateMeta').textContent =
    `第 ${dayView.weekNum} 周 · ${dayView.dateStr}（${dayView.weekdayLabel}）`;
  document.getElementById('activeModeBadge').textContent = `${dayView.mode.label} · ${dayView.mode.badge}`;
  document.getElementById('activeDayEncouragement').textContent = dayView.isPeriod
    ? '🍵 今天开启了生理期宠爱模式：食谱已切换成温热补铁餐、运动已换成舒缓拉伸，放宽心好好保暖吃饭哦！'
    : dayView.encouragement;
  document.getElementById('dayPeriodToggle').checked = dayView.isPeriod;

  const specialEl = document.getElementById('activeSpecialNote');
  if (dayView.specialNote) {
    specialEl.textContent = dayView.specialNote;
    specialEl.classList.remove('hidden');
  } else {
    specialEl.classList.add('hidden');
  }

  // 宏量条
  document.getElementById('dayTotalKcal').textContent = `${dayView.activeMeals.totalKcal} 大卡`;
  document.getElementById('dayProtein').textContent = `${dayView.activeMeals.macros.p} g`;
  document.getElementById('dayCarbs').textContent = `${dayView.activeMeals.macros.c} g`;
  document.getElementById('dayFat').textContent = `${dayView.activeMeals.macros.f} g`;

  // 第一步：具体 4 餐
  document.getElementById('dayMealTag').textContent = dayView.activeMeals.tag;
  document.getElementById('dayMealsGrid').innerHTML = dayView.activeMeals.meals
    .map(
      (m) => `
      <div class="meal-slot">
        <div class="meal-slot-top">
          <span class="meal-slot-name">${escapeHtml(m.slot)}</span>
          <span class="meal-slot-kcal">~${m.kcal} 大卡</span>
        </div>
        <p class="meal-slot-food">${escapeHtml(m.food)}</p>
        <p class="meal-slot-why">💡 ${escapeHtml(m.tip)}</p>
      </div>`
    )
    .join('');

  // 第二步：具体运动步骤
  document.getElementById('dayWorkoutMeta').textContent = dayView.isPeriod
    ? '10–15 分钟 · 温和舒缓'
    : `${dayView.workout.duration} · ${dayView.workout.kcal}`;
  document.getElementById('dayWorkoutTitle').textContent = dayView.activeWorkoutTitle;
  document.getElementById('dayWorkoutStepsList').innerHTML = dayView.activeWorkoutSteps
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join('');

  // 第三步：今日 5 项打卡
  document.getElementById('dayCheckinRatio').textContent = `${checkinInfo.completedCount} / ${checkinInfo.totalItems}`;
  document.getElementById('dayCheckinProgressFill').style.width = `${checkinInfo.pct}%`;
  document.getElementById('celebrateBanner').classList.toggle('hidden', !checkinInfo.isAllDone);

  const checkedSet = new Set(checkinInfo.checkedIds);
  document.getElementById('dailyChecklist').innerHTML = DAILY_CHECKLIST_ITEMS.map((item) => {
    const isChecked = checkedSet.has(item.id);
    return `
      <li>
        <button type="button" class="check-item ${isChecked ? 'checked' : ''}" data-check-id="${item.id}" aria-pressed="${isChecked}">
          <span class="check-box" aria-hidden="true">✓</span>
          <span class="check-icon" aria-hidden="true">${item.icon}</span>
          <span class="check-copy">
            <span class="check-title">${escapeHtml(item.title)}</span>
            <span class="check-sub">${escapeHtml(item.sub)}</span>
          </span>
        </button>
      </li>`;
  }).join('');

  // 8 杯水
  document.getElementById('waterMlText').textContent = String(checkinInfo.waterMl);
  let cupsHtml = '';
  for (let i = 1; i <= PROFILE_DEFAULTS.waterCupsTarget; i += 1) {
    const filled = i <= checkinInfo.waterCups;
    cupsHtml += `
      <button type="button" class="cup-btn ${filled ? 'filled' : ''}" data-cup="${i}" aria-pressed="${filled}" title="第 ${i} 杯水">
        <svg class="cup-svg" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M8 6h16l-2 20a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2L8 6z" fill="${filled ? '#8fd0e2' : 'none'}" stroke="${filled ? '#3b8296' : '#c7bbb0'}" stroke-width="2" stroke-linejoin="round"/>
          ${filled ? '<path d="M9.6 13c3.5 1.8 9.3-1.8 12.8 0" stroke="#ffffff" stroke-width="1.6" fill="none" stroke-linecap="round"/>' : ''}
        </svg>
        <span class="cup-label">第${i}杯</span>
      </button>`;
  }
  document.getElementById('waterCupsGrid').innerHTML = cupsHtml;

  // 一键汇报文案
  const trend = analyzeWeightTrend(state.weightLogs, PROFILE_DEFAULTS.startWeightJin, PROFILE_DEFAULTS.targetWeightJin);
  const latestWeightJin = state.weightLogs.length > 0 ? trend.latestWeightJin : null;
  document.getElementById('sharePreview').textContent = buildShareReportText({
    dayView,
    dayCheckin: checkinInfo,
    overview,
    latestWeightJin,
  });
  document.getElementById('copyReportBtn').textContent = `复制 Day ${dayView.dayNum} 打卡汇报发给他`;

  // 上一天/下一天按钮
  document.getElementById('prevDayBtn').disabled = dayView.dayNum <= 1;
  document.getElementById('nextDayBtn').disabled = dayView.dayNum >= TOTAL_PLAN_DAYS;
  document.getElementById('pagerStatus').textContent = `Day ${dayView.dayNum} / ${TOTAL_PLAN_DAYS}`;
}

function renderStaticSections() {
  document.getElementById('comparisonList').innerHTML = ANTI_STARVATION_COMPARISON.map(
    (row) => `
      <div class="comp-row">
        <div class="comp-aspect">${escapeHtml(row.aspect)}</div>
        <div class="comp-bad">
          <span class="comp-tag">❌ 硬饿节食（伤身体）</span>
          ${escapeHtml(row.starving)}
        </div>
        <div class="comp-good">
          <span class="comp-tag">✅ 好好吃饭轻盈瘦</span>
          ${escapeHtml(row.healthy)}
        </div>
      </div>`
  ).join('');

  document.getElementById('periodCycleGrid').innerHTML = PERIOD_CYCLE_PHASES.map(
    (item) => `
      <article class="cycle-card">
        <h3 class="cycle-phase">${escapeHtml(item.phase)}</h3>
        <div class="cycle-meta">
          <span class="cycle-chip">${escapeHtml(item.mood)}</span>
          <span class="cycle-chip kcal">${escapeHtml(item.calories)}</span>
        </div>
        <p class="cycle-advice">${escapeHtml(item.advice)}</p>
      </article>`
  ).join('');

  document.getElementById('takeoutSwapsGrid').innerHTML = TAKEOUT_SWAPS.map(
    (item) => `
      <article class="swap-card">
        <div class="swap-head">
          <span class="swap-cat">${escapeHtml(item.category)}</span>
          <span class="swap-badge">${escapeHtml(item.badge)}</span>
        </div>
        <p class="swap-line avoid">少选：${escapeHtml(item.avoid)}</p>
        <p class="swap-line choose">推荐：${escapeHtml(item.choose)}</p>
      </article>`
  ).join('');
}

function renderWeightChart(logs) {
  const wrap = document.getElementById('weightChartWrap');
  if (!logs || logs.length === 0) {
    wrap.innerHTML = `<div class="chart-empty">记下第一条早起体重后，这里会自动画出你 42 天从 100 斤走向 95 斤的温柔曲线 ✨</div>`;
    return;
  }

  const recent = logs.slice(-14);
  const width = 520;
  const height = 185;
  const padL = 42;
  const padR = 24;
  const padT = 24;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const weights = recent.map((l) => l.weightJin);
  const minVal = Math.min(94.5, ...weights) - 0.5;
  const maxVal = Math.max(100.5, ...weights) + 0.5;
  const range = Math.max(2, maxVal - minVal);

  const toY = (w) => padT + ((maxVal - w) / range) * plotH;
  const toX = (idx) => (recent.length === 1 ? padL + plotW / 2 : padL + (idx / (recent.length - 1)) * plotW);

  const targetY = toY(PROFILE_DEFAULTS.targetWeightJin);
  const points = recent.map((l, idx) => ({ x: toX(idx), y: toY(l.weightJin), item: l }));
  const polylinePts = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length >= 2
      ? `M ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} ` +
        points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
        ` L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  wrap.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="体重变化折线图">
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#4F7A65" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#4F7A65" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${width - padR}" y2="${targetY.toFixed(1)}" stroke="#DF8566" stroke-width="1.5" stroke-dasharray="5 5"/>
      <text x="${padL - 6}" y="${(targetY + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#B45B3E" font-weight="600">95斤</text>
      <text x="${padL - 6}" y="${(padT + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#968C84">${maxVal.toFixed(0)}斤</text>
      ${areaPath ? `<path d="${areaPath}" fill="url(#areaGrad)"/>` : ''}
      ${points.length >= 2 ? `<polyline points="${polylinePts}" fill="none" stroke="#4F7A65" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${points
        .map(
          (p) => `
          <g>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.8" fill="${p.item.isPeriod ? '#C76D7E' : '#4F7A65'}" stroke="#FFFFFF" stroke-width="2"/>
            <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2C2724">${p.item.weightJin}</text>
            <text x="${p.x.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10" fill="#8D8279">${escapeHtml(p.item.date.slice(5))}</text>
          </g>`
        )
        .join('')}
    </svg>`;
}

function renderWeightSection() {
  const trend = analyzeWeightTrend(state.weightLogs, PROFILE_DEFAULTS.startWeightJin, PROFILE_DEFAULTS.targetWeightJin);
  document.getElementById('latestWeightDisplay').textContent = `${trend.latestWeightJin.toFixed(1)} 斤`;
  document.getElementById('avgWeightDisplay').textContent = `${trend.recentAvgJin.toFixed(1)} 斤`;
  document.getElementById('progressPctDisplay').textContent = `${trend.progressPct}%`;

  const msgBox = document.getElementById('trendMessageBox');
  msgBox.textContent = trend.message;
  msgBox.className = `trend-message-box tone-${trend.tone}`;

  renderWeightChart(state.weightLogs);

  const historyList = document.getElementById('weightHistoryList');
  if (state.weightLogs.length === 0) {
    historyList.innerHTML = `<li class="history-item"><span class="history-note">暂无记录，可以在左边记下今天的起点体重～</span></li>`;
  } else {
    historyList.innerHTML = [...state.weightLogs]
      .reverse()
      .map(
        (item) => `
        <li class="history-item">
          <div class="history-left">
            <span class="history-main">${escapeHtml(item.date)} · ${item.weightJin.toFixed(1)} 斤 ${item.isPeriod ? '🍵 生理期' : ''}</span>
            ${item.note ? `<span class="history-note">${escapeHtml(item.note)}</span>` : ''}
          </div>
          <button type="button" class="history-del" data-del-date="${escapeHtml(item.date)}">删除</button>
        </li>`
      )
      .join('');
  }
  renderActiveDayCard();
}

function selectDay(dayNum) {
  const clamped = Math.max(1, Math.min(TOTAL_PLAN_DAYS, Number(dayNum) || 1));
  state.selectedDayNum = clamped;
  selectedWeekNum = Math.ceil(clamped / 7);
  saveState(state);
  renderOverviewAndNav();
  renderActiveDayCard();
}

function bindEvents() {
  // 修改计划开始日期
  document.getElementById('planStartDate').addEventListener('change', (e) => {
    const nextDate = e.target.value;
    if (!nextDate) return;
    state.startDateStr = nextDate;
    schedule = build42DaySchedule(state.startDateStr);
    currentTodayDayNum = resolveCurrentPlanDay(state.startDateStr, todayStr);
    state.selectedDayNum = currentTodayDayNum;
    selectedWeekNum = Math.ceil(currentTodayDayNum / 7);
    saveState(state);
    renderOverviewAndNav();
    renderActiveDayCard();
    showToast(`计划已从 ${nextDate} 开始，今天是 Day ${currentTodayDayNum}`);
  });

  // 回到今天
  document.getElementById('jumpTodayBtn').addEventListener('click', () => {
    selectDay(currentTodayDayNum);
    showToast(`已定位到今天（Day ${currentTodayDayNum}）`);
  });

  // 展开/收起 42 天墙
  document.getElementById('toggleAll42Btn').addEventListener('click', () => {
    isAll42Expanded = !isAll42Expanded;
    renderOverviewAndNav();
  });

  // 点击 42 天墙或当周 7 天切换具体某天
  const handleDayPick = (e) => {
    const btn = e.target.closest('[data-select-day]');
    if (!btn) return;
    selectDay(Number(btn.dataset.selectDay));
  };
  document.getElementById('all42Wall').addEventListener('click', handleDayPick);
  document.getElementById('weekDaysGrid').addEventListener('click', handleDayPick);

  // 点击周次 Tab
  document.getElementById('weekTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-week]');
    if (!tab) return;
    selectedWeekNum = Number(tab.dataset.week) || 1;
    const firstDayOfWeek = (selectedWeekNum - 1) * 7 + 1;
    if (state.selectedDayNum < firstDayOfWeek || state.selectedDayNum > firstDayOfWeek + 6) {
      state.selectedDayNum = firstDayOfWeek;
      saveState(state);
    }
    renderOverviewAndNav();
    renderActiveDayCard();
  });

  // 上一天 / 下一天
  document.getElementById('prevDayBtn').addEventListener('click', () => selectDay(state.selectedDayNum - 1));
  document.getElementById('nextDayBtn').addEventListener('click', () => selectDay(state.selectedDayNum + 1));

  // 当天生理期开关
  document.getElementById('dayPeriodToggle').addEventListener('change', (e) => {
    const rec = ensureDayRecord(state.selectedDayNum);
    rec.isPeriod = Boolean(e.target.checked);
    saveState(state);
    renderOverviewAndNav();
    renderActiveDayCard();
    showToast(rec.isPeriod ? '🍵 已切换为生理期温热餐与舒缓拉伸' : '已恢复当日标准计划');
  });

  // 当日 5 项打卡
  document.getElementById('dailyChecklist').addEventListener('click', (e) => {
    const btn = e.target.closest('.check-item');
    if (!btn) return;
    const id = btn.dataset.checkId;
    const rec = ensureDayRecord(state.selectedDayNum);
    const set = new Set(rec.checkedIds);
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
      if (id === 'water' && rec.waterCups < PROFILE_DEFAULTS.waterCupsTarget) {
        rec.waterCups = PROFILE_DEFAULTS.waterCupsTarget;
      }
    }
    rec.checkedIds = [...set];
    saveState(state);
    renderOverviewAndNav();
    renderActiveDayCard();
    if (computeDayCheckin(rec).isAllDone) {
      showToast(`🎉 Day ${state.selectedDayNum} 全满星通关！`);
    }
  });

  // 8 杯水联动
  document.getElementById('waterCupsGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.cup-btn');
    if (!btn) return;
    const cupIdx = Number(btn.dataset.cup);
    const rec = ensureDayRecord(state.selectedDayNum);
    rec.waterCups = rec.waterCups === cupIdx ? cupIdx - 1 : cupIdx;

    const set = new Set(rec.checkedIds);
    if (rec.waterCups >= PROFILE_DEFAULTS.waterCupsTarget) {
      set.add('water');
      showToast('💧 喝满 8 杯温水啦，已自动帮你勾选喝水打卡！');
    } else {
      set.delete('water');
    }
    rec.checkedIds = [...set];

    saveState(state);
    renderOverviewAndNav();
    renderActiveDayCard();
  });

  // 复制打卡汇报
  document.getElementById('copyReportBtn').addEventListener('click', async () => {
    const text = document.getElementById('sharePreview').textContent || '';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('💌 已复制今日通关汇报，快粘贴发给他吧！');
    } catch {
      showToast('长按上方文字即可复制发送哦～');
    }
  });

  // 体重录入与删除
  const weightDateInput = document.getElementById('weightDate');
  weightDateInput.value = todayStr;

  document.getElementById('weightForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('weightFormError');
    const result = upsertWeightLog(state.weightLogs, {
      date: weightDateInput.value || todayStr,
      weightJin: document.getElementById('weightValue').value,
      isPeriod: document.getElementById('weightPeriodFlag').checked,
      note: document.getElementById('weightNote').value,
    });
    if (!result.ok) {
      errEl.textContent = result.error;
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');
    state.weightLogs = result.logs;
    saveState(state);
    document.getElementById('weightValue').value = '';
    document.getElementById('weightNote').value = '';
    document.getElementById('weightPeriodFlag').checked = false;
    renderWeightSection();
    showToast(`已记录 ${result.entry.weightJin.toFixed(1)} 斤 ✨`);
  });

  document.getElementById('weightHistoryList').addEventListener('click', (e) => {
    const delBtn = e.target.closest('.history-del');
    if (!delBtn) return;
    const delDate = delBtn.dataset.delDate;
    state.weightLogs = state.weightLogs.filter((item) => item.date !== delDate);
    saveState(state);
    renderWeightSection();
    showToast('已删除该条记录');
  });
}

function init() {
  renderHero();
  renderStaticSections();
  renderOverviewAndNav();
  renderActiveDayCard();
  renderWeightSection();
  bindEvents();
}

init();
