// 纯函数业务引擎：支持 42 天（6 周）逐日零动脑计划，同时供浏览器端与 Node 单测复用

import {
  SIX_WEEK_PHASES,
  DAILY_MEAL_TEMPLATES,
  PERIOD_MEAL_OVERRIDE,
  DAILY_WORKOUT_TEMPLATES,
  DAILY_ENCOURAGEMENTS,
} from '../data/plan-data.js';

export const TOTAL_PLAN_DAYS = 42;

export const PROFILE_DEFAULTS = Object.freeze({
  heightCm: 162,
  startWeightJin: 100,
  targetWeightJin: 95,
  age: 23,
  waterCupsTarget: 8,
  mlPerCup: 225,
});

export const DAY_MODES = Object.freeze({
  normal: {
    id: 'normal',
    label: '日常轻盈日',
    badge: '温和燃脂 · 吃饱不饿',
    calories: 1380,
    proteinG: 82,
    carbsG: 156,
    fatG: 44,
    deficitRange: '280–340 大卡',
    waterMl: 1800,
  },
  workout: {
    id: 'workout',
    label: '运动塑形日',
    badge: '线条紧致 · 气色满分',
    calories: 1440,
    proteinG: 87,
    carbsG: 164,
    fatG: 45,
    deficitRange: '340–400 大卡',
    waterMl: 2000,
  },
  period: {
    id: 'period',
    label: '生理期宠爱日',
    badge: '护暖回血 · 拒绝焦虑',
    calories: 1560,
    proteinG: 83,
    carbsG: 185,
    fatG: 50,
    deficitRange: '维持能量 · 保护代谢',
    waterMl: 1800,
  },
});

// 每天 5 项极简具象打卡（勾满 3 项即算完成当天，5 项满星）
export const DAILY_CHECKLIST_ITEMS = Object.freeze([
  { id: 'bfLunch', title: '早餐 + 午餐乖乖吃饱，没靠挨饿硬扛', sub: '吃够优质碳水和蛋白，看文献写论文不低血糖', icon: '🍱' },
  { id: 'dinnerClean', title: '晚餐按今日食谱吃清爽，没碰高糖夜宵', sub: '高蛋白暖胃少油盐，第二天早起不浮肿', icon: '🥗' },
  { id: 'activity', title: '完成今天指定的轻活动（或生理期安心休）', sub: '照着上面今日行动清单做完即可', icon: '🧘‍♀️' },
  { id: 'water', title: '喝够 8 杯温水（点满右侧小水杯自动勾选）', sub: '约 1800ml，帮代谢、排钠消水肿', icon: '💧' },
  { id: 'sleep', title: '23:30 前合上电脑放下手机准备睡觉', sub: '别为了赶进度熬大夜，好睡眠 = 免费燃脂', icon: '🌙' },
]);

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function parseIsoDate(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function addDaysIso(dateStr, offsetDays) {
  const d = parseIsoDate(dateStr);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/**
 * 计算今日处于 42 天计划中的第几天（1 ~ 42，自动安全夹逼）
 */
export function resolveCurrentPlanDay(startDateStr, todayStr) {
  const start = parseIsoDate(startDateStr);
  const today = parseIsoDate(todayStr);
  if (!start || !today) return 1;
  const diffDays = Math.floor((today.getTime() - start.getTime()) / 86400000);
  return Math.max(1, Math.min(TOTAL_PLAN_DAYS, diffDays + 1));
}

/**
 * 生成完整 42 天（6 周）逐日零动脑计划
 * 每天包含：精确日期、周次、阶段、具体 4 餐、具体运动步骤、暖心寄语
 */
export function build42DaySchedule(startDateStr) {
  const safeStart = parseIsoDate(startDateStr) ? String(startDateStr).slice(0, 10) : '2026-12-06';
  const days = [];

  for (let i = 0; i < TOTAL_PLAN_DAYS; i += 1) {
    const dayNum = i + 1;
    const weekNum = Math.floor(i / 7) + 1;
    const dayInWeek = (i % 7) + 1; // 1..7 对应一套 7 天循环
    const dateStr = addDaysIso(safeStart, i);
    const utcDate = parseIsoDate(dateStr);
    const weekdayLabel = utcDate ? WEEKDAY_NAMES[utcDate.getUTCDay()] : `第${dayInWeek}天`;

    const phase = SIX_WEEK_PHASES[weekNum - 1] || SIX_WEEK_PHASES[0];
    const mealTpl = DAILY_MEAL_TEMPLATES[i % DAILY_MEAL_TEMPLATES.length];
    const workoutTpl = DAILY_WORKOUT_TEMPLATES[i % DAILY_WORKOUT_TEMPLATES.length];
    const encouragement = DAILY_ENCOURAGEMENTS[i % DAILY_ENCOURAGEMENTS.length];

    // 第 5~6 周的冲刺与收官微调提示
    let specialNote = '';
    if (dayNum === 1) {
      specialNote = '🎈 起点日：早上空腹称一次体重记在下方记录本，开启 42 天温柔蜕变！';
    } else if (dayNum % 7 === 0 && dayNum < TOTAL_PLAN_DAYS) {
      specialNote = `📊 第 ${weekNum} 周收官日：早起空腹称一次重看周趋势，顺便奖励自己好好拉伸放松。`;
    } else if (weekNum === 5 && workoutTpl.type === 'rest') {
      specialNote = '✨ 第 5 周冲刺小贴士：今天晚餐主食减半口、多吃一大份绿叶菜，帮小基数稳步破平台。';
    } else if (dayNum === TOTAL_PLAN_DAYS) {
      specialNote = '🎉 Day 42 完美收官！恭喜坚持走完 6 周，记得拍照留念，吃饱也能瘦的感觉超棒吧！';
    }

    days.push({
      dayNum,
      weekNum,
      dayInWeek,
      dateStr,
      weekdayLabel,
      phaseTitle: phase.title,
      phaseTargetWeight: phase.targetWeight,
      phaseFocus: phase.focus,
      defaultModeId: workoutTpl.modeId,
      mealPlan: mealTpl,
      workout: workoutTpl,
      encouragement,
      specialNote,
    });
  }

  return days;
}

/**
 * 解析某一天在“是否开启生理期宠爱”后的最终呈现内容（食谱 + 运动 + 目标热量）
 */
export function resolveDayView(dayPlan, isPeriod = false) {
  if (!dayPlan) return null;
  const activeModeId = isPeriod ? 'period' : dayPlan.defaultModeId;
  const mode = getDayModeConfig(activeModeId);
  const meals = isPeriod ? PERIOD_MEAL_OVERRIDE : dayPlan.mealPlan;
  const workoutSteps = isPeriod ? dayPlan.workout.periodSteps : dayPlan.workout.steps;
  const workoutTitle = isPeriod ? `生理期舒缓替代 · ${dayPlan.workout.title.split('·')[0].trim()}` : dayPlan.workout.title;

  return {
    ...dayPlan,
    isPeriod: Boolean(isPeriod),
    mode,
    activeMeals: meals,
    activeWorkoutTitle: workoutTitle,
    activeWorkoutSteps: workoutSteps,
  };
}

/**
 * 计算 BMI、基础代谢 (Mifflin-St Jeor 女性公式) 与小基数安全指标
 */
export function calculateHealthMetrics({
  heightCm = PROFILE_DEFAULTS.heightCm,
  weightJin = PROFILE_DEFAULTS.startWeightJin,
  age = PROFILE_DEFAULTS.age,
} = {}) {
  const safeHeight = Number(heightCm) > 100 ? Number(heightCm) : PROFILE_DEFAULTS.heightCm;
  const safeWeightJin = Number(weightJin) > 40 ? Number(weightJin) : PROFILE_DEFAULTS.startWeightJin;
  const safeAge = Number(age) >= 14 && Number(age) <= 80 ? Number(age) : PROFILE_DEFAULTS.age;

  const weightKg = safeWeightJin / 2;
  const heightM = safeHeight / 100;
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(2));
  const bmr = Math.round(10 * weightKg + 6.25 * safeHeight - 5 * safeAge - 161);
  const sedentaryTdee = Math.round(bmr * 1.32);
  const activeTdee = Math.round(bmr * 1.46);

  return {
    heightCm: safeHeight,
    weightJin: Number(safeWeightJin.toFixed(1)),
    weightKg: Number(weightKg.toFixed(2)),
    bmi,
    bmr,
    sedentaryTdee,
    activeTdee,
    safeMinCalories: Math.max(1250, bmr + 60),
  };
}

export function getDayModeConfig(modeId) {
  return DAY_MODES[modeId] || DAY_MODES.normal;
}

export function validateWeightInput(rawValue) {
  const num = Number(String(rawValue ?? '').trim());
  if (!Number.isFinite(num)) {
    return { ok: false, error: '请输入有效的数字体重（单位：斤）' };
  }
  if (num < 70 || num > 180) {
    return { ok: false, error: '请输入 70 ~ 180 斤之间的合理数值哦' };
  }
  return { ok: true, value: Number(num.toFixed(1)) };
}

export function upsertWeightLog(logs, entry) {
  const safeLogs = Array.isArray(logs)
    ? logs.filter((item) => item && item.date && Number.isFinite(Number(item.weightJin)))
    : [];
  const check = validateWeightInput(entry?.weightJin);
  if (!check.ok || !entry?.date) {
    return { ok: false, error: check.error || '缺少有效日期', logs: safeLogs };
  }

  const normalized = {
    date: String(entry.date).slice(0, 10),
    weightJin: check.value,
    isPeriod: Boolean(entry.isPeriod),
    note: String(entry.note || '').trim().slice(0, 60),
  };

  const filtered = safeLogs.filter((item) => item.date !== normalized.date);
  filtered.push(normalized);
  filtered.sort((a, b) => a.date.localeCompare(b.date));

  return { ok: true, logs: filtered, entry: normalized };
}

export function analyzeWeightTrend(logs, startWeightJin = 100, targetWeightJin = 95) {
  const safeLogs = Array.isArray(logs) ? [...logs].sort((a, b) => a.date.localeCompare(b.date)) : [];
  if (safeLogs.length === 0) {
    return {
      latestWeightJin: startWeightJin,
      deltaFromStart: 0,
      deltaFromPrev: 0,
      progressPct: 0,
      recentAvgJin: startWeightJin,
      tone: 'calm',
      message: '还没有体重记录哦～建议每周日早上空腹记一次（或每周 2 次），看长期趋势，不用天天盯着秤焦虑。',
    };
  }

  const latest = safeLogs[safeLogs.length - 1];
  const prev = safeLogs.length >= 2 ? safeLogs[safeLogs.length - 2] : null;
  const deltaFromStart = Number((latest.weightJin - startWeightJin).toFixed(1));
  const deltaFromPrev = prev ? Number((latest.weightJin - prev.weightJin).toFixed(1)) : 0;

  const totalToLose = Math.max(0.1, startWeightJin - targetWeightJin);
  const lostSoFar = startWeightJin - latest.weightJin;
  const progressPct = Math.max(0, Math.min(100, Math.round((lostSoFar / totalToLose) * 100)));

  const recentSlice = safeLogs.slice(-7);
  const recentAvgJin = Number(
    (recentSlice.reduce((sum, item) => sum + Number(item.weightJin), 0) / recentSlice.length).toFixed(1)
  );

  let tone = 'good';
  let message = '节奏特别稳！小基数慢慢瘦、吃饱不反弹才是最厉害的。';

  if (latest.weightJin <= targetWeightJin) {
    tone = 'celebrate';
    message = '哇！已经达成 95 斤目标啦！接下来千万别继续往下硬饿，慢慢恢复日常饮食、保持紧致和好气色最美！';
  } else if (latest.isPeriod) {
    tone = 'gentle';
    message = '生理期前后涨 1–2 斤全是正常的激素储水，绝对不是长胖！这几天安心保暖吃饱，等经期结束水肿一排就会掉下来。';
  } else if (deltaFromPrev > 0.3) {
    tone = 'gentle';
    message = `比上次高了 ${deltaFromPrev} 斤？放轻松！昨晚吃咸了、喝水多、没睡好或排便节奏都会让体重日内浮动 1–2 斤，不是长脂肪，明天正常好好吃饭就好。`;
  } else if (deltaFromPrev <= -0.2) {
    tone = 'good';
    message = `比上次轻了 ${Math.abs(deltaFromPrev)} 斤！不挨饿也能稳稳掉秤，继续保持这个好状态～`;
  }

  return {
    latestWeightJin: latest.weightJin,
    deltaFromStart,
    deltaFromPrev,
    progressPct,
    recentAvgJin,
    tone,
    message,
  };
}

/**
 * 统计某一计划日（dayNum: 1..42）的打卡情况
 */
export function computeDayCheckin(dayRecord) {
  const rec = dayRecord && typeof dayRecord === 'object' ? dayRecord : {};
  const validIds = new Set(DAILY_CHECKLIST_ITEMS.map((i) => i.id));
  const uniqueChecked = [
    ...new Set((Array.isArray(rec.checkedIds) ? rec.checkedIds : []).filter((id) => validIds.has(id))),
  ];
  const totalItems = DAILY_CHECKLIST_ITEMS.length;
  const completedCount = uniqueChecked.length;
  const pct = Math.round((completedCount / totalItems) * 100);
  const waterCups = Math.max(0, Math.min(8, Number(rec.waterCups) || 0));

  return {
    checkedIds: uniqueChecked,
    completedCount,
    totalItems,
    pct,
    waterCups,
    waterMl: waterCups * PROFILE_DEFAULTS.mlPerCup,
    isPeriod: Boolean(rec.isPeriod),
    isQualified: completedCount >= 3,
    isAllDone: completedCount === totalItems,
  };
}

/**
 * 统计 42 天全局通关概览（总通关天数、满星天数、从当前天往回算的连续坚持天数）
 */
export function computePlanOverview(dayRecordsByNum, currentDayNum = 1) {
  const map = dayRecordsByNum && typeof dayRecordsByNum === 'object' ? dayRecordsByNum : {};
  let completedDays = 0;
  let fullStarDays = 0;

  for (let d = 1; d <= TOTAL_PLAN_DAYS; d += 1) {
    const info = computeDayCheckin(map[String(d)]);
    if (info.isQualified) completedDays += 1;
    if (info.isAllDone) fullStarDays += 1;
  }

  const safeCurrent = Math.max(1, Math.min(TOTAL_PLAN_DAYS, Number(currentDayNum) || 1));
  let streak = 0;
  const currentInfo = computeDayCheckin(map[String(safeCurrent)]);
  let cursor = currentInfo.isQualified ? safeCurrent : safeCurrent - 1;
  while (cursor >= 1) {
    if (computeDayCheckin(map[String(cursor)]).isQualified) {
      streak += 1;
      cursor -= 1;
    } else {
      break;
    }
  }

  return {
    totalDays: TOTAL_PLAN_DAYS,
    completedDays,
    fullStarDays,
    completionPct: Math.round((completedDays / TOTAL_PLAN_DAYS) * 100),
    streak,
  };
}

/**
 * 生成一键发微信的「Day N / 42」今日打卡小汇报
 */
export function buildShareReportText({ dayView, dayCheckin, overview, latestWeightJin }) {
  const statusLine = dayCheckin.isAllDone
    ? `今天 ${dayCheckin.completedCount}/${dayCheckin.totalItems} 全满星通关，超乖地好好吃饭啦！✨`
    : `今天已完成 ${dayCheckin.completedCount}/${dayCheckin.totalItems} 项小任务～`;

  const hasValidWeight =
    latestWeightJin !== null &&
    latestWeightJin !== undefined &&
    latestWeightJin !== '' &&
    Number.isFinite(Number(latestWeightJin)) &&
    Number(latestWeightJin) > 0;

  const weightPart = hasValidWeight
    ? `\n⚖️ 最近记录体重：${Number(latestWeightJin).toFixed(1)} 斤（目标 95 斤）`
    : '';
  const streakPart = overview.streak > 0 ? `｜已连续坚持 ${overview.streak} 天` : '';

  return [
    `🌿 42 天轻盈 95 计划 · Day ${dayView.dayNum} / ${TOTAL_PLAN_DAYS}（${dayView.dateStr} ${dayView.weekdayLabel}）`,
    `📌 今日模式：${dayView.mode.label}（${dayView.activeMeals.totalKcal} 大卡 · ${dayView.activeMeals.tag}）`,
    `🏃‍♀️ 今日活动：${dayView.activeWorkoutTitle}`,
    `✅ 今日打卡：${statusLine}${streakPart}`,
    `💧 今日喝水：${dayCheckin.waterCups} / 8 杯（约 ${dayCheckin.waterMl} ml）${weightPart}`,
    `🏁 总进度：已通关 ${overview.completedDays} / ${TOTAL_PLAN_DAYS} 天，慢慢变轻盈不挨饿～`,
  ].join('\n');
}
