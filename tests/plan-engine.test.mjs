import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOTAL_PLAN_DAYS,
  calculateHealthMetrics,
  resolveCurrentPlanDay,
  build42DaySchedule,
  resolveDayView,
  validateWeightInput,
  upsertWeightLog,
  analyzeWeightTrend,
  computeDayCheckin,
  computePlanOverview,
  buildShareReportText,
} from '../src/core/plan-engine.js';

import {
  SIX_WEEK_PHASES,
  DAILY_MEAL_TEMPLATES,
  PERIOD_MEAL_OVERRIDE,
  DAILY_WORKOUT_TEMPLATES,
  TAKEOUT_SWAPS,
  ANTI_STARVATION_COMPARISON,
  PERIOD_CYCLE_PHASES,
} from '../src/data/plan-data.js';

test('calculateHealthMetrics: 162cm / 100斤女性基础代谢与 BMI 计算准确且异常安全兜底', () => {
  const m = calculateHealthMetrics({ heightCm: 162, weightJin: 100, age: 23 });
  assert.equal(m.weightKg, 50);
  assert.equal(m.bmi, 19.05);
  assert.equal(m.bmr, 1237);
  assert.ok(m.safeMinCalories >= 1250);

  const fallback = calculateHealthMetrics({ heightCm: -10, weightJin: 'abc', age: 0 });
  assert.equal(fallback.heightCm, 162);
  assert.equal(fallback.weightJin, 100);
  assert.ok(Number.isFinite(fallback.bmr));
});

test('build42DaySchedule & resolveCurrentPlanDay: 精确生成 42 天且边界日期夹逼安全', () => {
  const schedule = build42DaySchedule('2026-12-06');
  assert.equal(schedule.length, TOTAL_PLAN_DAYS);
  assert.equal(schedule[0].dayNum, 1);
  assert.equal(schedule[0].weekNum, 1);
  assert.equal(schedule[0].dateStr, '2026-12-06');
  assert.equal(schedule[41].dayNum, 42);
  assert.equal(schedule[41].weekNum, 6);
  assert.equal(schedule[41].dateStr, '2027-01-16');

  // 日期偏移与越界夹逼
  assert.equal(resolveCurrentPlanDay('2026-12-06', '2026-12-01'), 1);
  assert.equal(resolveCurrentPlanDay('2026-12-06', '2026-12-06'), 1);
  assert.equal(resolveCurrentPlanDay('2026-12-06', '2026-12-10'), 5);
  assert.equal(resolveCurrentPlanDay('2026-12-06', '2027-03-01'), 42);
});

test('resolveDayView: 开启生理期开关自动切换温热餐（1560 大卡）与舒缓拉伸', () => {
  const schedule = build42DaySchedule('2026-12-06');
  const day1Normal = resolveDayView(schedule[0], false);
  assert.equal(day1Normal.isPeriod, false);
  assert.equal(day1Normal.activeMeals.totalKcal, DAILY_MEAL_TEMPLATES[0].totalKcal);

  const day1Period = resolveDayView(schedule[0], true);
  assert.equal(day1Period.isPeriod, true);
  assert.equal(day1Period.mode.id, 'period');
  assert.equal(day1Period.activeMeals.totalKcal, PERIOD_MEAL_OVERRIDE.totalKcal);
  assert.ok(day1Period.activeMeals.macros.f >= 48);
  assert.match(day1Period.activeWorkoutTitle, /生理期舒缓/);
  assert.match(day1Period.activeWorkoutSteps[0], /生理期/);
});

test('computeDayCheckin, computePlanOverview & buildShareReportText: 逐日通关与空体重回归防呆', () => {
  const schedule = build42DaySchedule('2026-12-06');
  const records = {
    '1': { checkedIds: ['bfLunch', 'dinnerClean', 'activity'], waterCups: 6, isPeriod: false },
    '2': { checkedIds: ['bfLunch', 'dinnerClean', 'activity', 'water', 'sleep', 'water', 'bad_id'], waterCups: 8, isPeriod: false },
    '3': { checkedIds: ['bfLunch'], waterCups: 2, isPeriod: true },
  };

  const d2 = computeDayCheckin(records['2']);
  assert.equal(d2.completedCount, 5);
  assert.equal(d2.isAllDone, true);
  assert.equal(d2.isQualified, true);
  assert.equal(d2.waterMl, 1800);

  const overviewAtDay2 = computePlanOverview(records, 2);
  assert.equal(overviewAtDay2.completedDays, 2);
  assert.equal(overviewAtDay2.fullStarDays, 1);
  assert.equal(overviewAtDay2.streak, 2);

  // Day 3 仅勾 1 项未满 3 项，仍保留截至前一天（Day 2）的连续 2 天记录
  const overviewAtDay3 = computePlanOverview(records, 3);
  assert.equal(overviewAtDay3.streak, 2);

  const day2View = resolveDayView(schedule[1], false);
  const reportWithWeight = buildShareReportText({
    dayView: day2View,
    dayCheckin: d2,
    overview: overviewAtDay2,
    latestWeightJin: 99.1,
  });
  assert.match(reportWithWeight, /Day 2 \/ 42/);
  assert.match(reportWithWeight, /5\/5/);
  assert.match(reportWithWeight, /99\.1 斤/);

  // 回归护栏：未录体重时绝不误输出 0.0 斤
  for (const emptyWeight of [null, undefined, '']) {
    const emptyReport = buildShareReportText({
      dayView: day2View,
      dayCheckin: d2,
      overview: overviewAtDay2,
      latestWeightJin: emptyWeight,
    });
    assert.doesNotMatch(emptyReport, /0\.0 斤/);
    assert.doesNotMatch(emptyReport, /最近记录体重/);
  }
});

test('validateWeightInput, upsertWeightLog & analyzeWeightTrend: 体重校验与防焦虑安抚', () => {
  assert.equal(validateWeightInput('').ok, false);
  assert.equal(validateWeightInput(-5).ok, false);
  assert.equal(validateWeightInput(98.46).value, 98.5);

  let res = upsertWeightLog([], { date: '2026-12-06', weightJin: '100.0' });
  res = upsertWeightLog(res.logs, { date: '2026-12-06', weightJin: '99.6' });
  assert.equal(res.logs.length, 1);
  assert.equal(res.logs[0].weightJin, 99.6);

  const bounce = analyzeWeightTrend(
    [
      { date: '2026-12-06', weightJin: 99.0, isPeriod: false },
      { date: '2026-12-07', weightJin: 99.7, isPeriod: false },
    ],
    100,
    95
  );
  assert.equal(bounce.tone, 'gentle');
  assert.match(bounce.message, /不是长脂肪/);

  const reached = analyzeWeightTrend([{ date: '2027-01-16', weightJin: 95.0, isPeriod: false }], 100, 95);
  assert.equal(reached.progressPct, 100);
  assert.equal(reached.tone, 'celebrate');
});

test('42 天数据营养底线校验：7 套食谱与生理期餐均高于基础代谢且脂肪 ≥ 40g', () => {
  assert.equal(SIX_WEEK_PHASES.length, 6);
  assert.equal(DAILY_MEAL_TEMPLATES.length, 7);
  assert.equal(DAILY_WORKOUT_TEMPLATES.length, 7);

  for (const tpl of [...DAILY_MEAL_TEMPLATES, PERIOD_MEAL_OVERRIDE]) {
    assert.ok(tpl.totalKcal >= 1350, `${tpl.tag} 热量过低`);
    assert.ok(tpl.macros.f >= 40, `${tpl.tag} 好脂肪低于 40g 护姨妈底线`);
    assert.equal(tpl.meals.length, 4);
  }
  assert.ok(TAKEOUT_SWAPS.length >= 5);
  assert.ok(ANTI_STARVATION_COMPARISON.length >= 4);
  assert.equal(PERIOD_CYCLE_PHASES.length, 3);
});
