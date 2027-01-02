import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRulesBasedPlan,
  calculateHabitStreak,
  computeLevelInfo,
  computeTaskXpDelta,
  detectScheduleConflicts,
  generateIcsCalendar,
  shouldApplyMissedPenalty,
  suggestTaskXp,
} from './logic';
import type { Habit, Task } from '../types/dayquest';

test('computeLevelInfo advances levels smoothly', () => {
  assert.equal(computeLevelInfo(0).level, 1);
  assert.equal(computeLevelInfo(199).level, 1);
  assert.equal(computeLevelInfo(200).level, 2);
  assert.equal(computeLevelInfo(450).level, 3);
  assert.equal(computeLevelInfo(-20).level, 1);
});

test('suggestTaskXp scales with effort and respects devotional opt-out', () => {
  const quick = suggestTaskXp({ estimatedMinutes: 5, priority: 'low' });
  assert.equal(quick.xp, 5);
  const deep = suggestTaskXp({ estimatedMinutes: 90, priority: 'high' });
  assert.ok(deep.xp >= 50);
  const religious = suggestTaskXp({ estimatedMinutes: 40, priority: 'high', isPrivateReligious: true });
  assert.equal(religious.xp, 0);
});

test('computeTaskXpDelta prevents double-counting and awards only newly earned portion', () => {
  const step1 = computeTaskXpDelta({ xpValue: 50, xpAwarded: 0, progressRatio: 0.5, allowPartialXp: true });
  assert.deepEqual(step1, { delta: 25, nextAwarded: 25 });

  // Repeating same progress awards 0
  const repeat = computeTaskXpDelta({ xpValue: 50, xpAwarded: 25, progressRatio: 0.5, allowPartialXp: true });
  assert.deepEqual(repeat, { delta: 0, nextAwarded: 25 });

  // Toggling back down never triggers negative double reward cycle
  const backDown = computeTaskXpDelta({ xpValue: 50, xpAwarded: 50, progressRatio: 0, allowPartialXp: true });
  assert.deepEqual(backDown, { delta: 0, nextAwarded: 50 });

  // Partial disabled awards only at 100%
  const noPartialMid = computeTaskXpDelta({ xpValue: 40, xpAwarded: 0, progressRatio: 0.75, allowPartialXp: false });
  assert.deepEqual(noPartialMid, { delta: 0, nextAwarded: 0 });
  const noPartialFull = computeTaskXpDelta({ xpValue: 40, xpAwarded: 0, progressRatio: 1, allowPartialXp: false });
  assert.deepEqual(noPartialFull, { delta: 40, nextAwarded: 40 });
});

test('detectScheduleConflicts catches overlapping events accurately', () => {
  const makeTask = (id: string, start: string, end: string): Task => ({
    id,
    ownerId: 'u1',
    title: `Task ${id}`,
    categoryId: 'study',
    priority: 'medium',
    status: 'todo',
    dueDate: '2026-12-30',
    startTime: start,
    endTime: end,
    estimatedMinutes: 60,
    xpValue: 25,
    xpAwarded: 0,
    subtasks: [],
    recurrence: 'none',
    visibility: 'private',
    isInbox: false,
    createdAt: '',
    updatedAt: '',
  });
  const conflicts = detectScheduleConflicts([
    makeTask('A', '09:00', '10:30'),
    makeTask('B', '10:00', '11:00'),
    makeTask('C', '11:00', '12:00'),
  ]);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overlapWindow, '10:00–10:30');
});

test('buildRulesBasedPlan avoids occupied time blocks', () => {
  const tasks: Task[] = [
    {
      id: 'fixed',
      ownerId: 'u1',
      title: 'Morning meeting',
      categoryId: 'work',
      priority: 'high',
      status: 'todo',
      dueDate: '2026-12-30',
      startTime: '09:00',
      endTime: '10:00',
      estimatedMinutes: 60,
      xpValue: 25,
      xpAwarded: 0,
      subtasks: [],
      recurrence: 'none',
      visibility: 'private',
      isInbox: false,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'open1',
      ownerId: 'u1',
      title: 'Study biology',
      categoryId: 'study',
      priority: 'urgent',
      status: 'todo',
      dueDate: '2026-12-30',
      estimatedMinutes: 45,
      xpValue: 50,
      xpAwarded: 0,
      subtasks: [],
      recurrence: 'none',
      visibility: 'private',
      isInbox: false,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const plan = buildRulesBasedPlan({
    tasks,
    todayDate: '2026-12-30',
    availabilityStart: '09:00',
    availabilityEnd: '15:00',
    breakMinutes: 10,
  });
  assert.equal(plan.suggestedTasks.length, 1);
  assert.equal(plan.suggestedTasks[0].startTime, '10:10');
});

const day = '2027-01-02';
const flexible = (id: string, patch: Partial<Task> = {}) => ({
  id, title: 'Same name', status: 'todo', priority: 'medium', dueDate: day,
  estimatedMinutes: 30, ...patch,
} as Task);
const windowForDay = { todayDate: day, availabilityStart: '08:00', availabilityEnd: '12:00', earliest: 540 };

test('weekly class reserves the same weekday without changing the original', () => {
  const lesson = flexible('class',{dueDate:'2026-12-26',recurrence:'weekly',startTime:'09:00',endTime:'10:00'});
  const plan = buildRulesBasedPlan({...windowForDay,tasks:[lesson,flexible('read')]});
  assert.equal(plan.suggestedTasks[0].startTime,'10:10');
  assert.equal(lesson.dueDate,'2026-12-26');
});

test('preserves private commitments, excludes locked/inbox/future work and never shrinks long tasks', () => {
  const tasks = [flexible('private', { startTime:'09:00', endTime:'10:00', isPrivateReligious:true }),
    flexible('locked',{locked:true}), flexible('future',{dueDate:'2027-01-03'}), flexible('inbox',{isInbox:true}),
    flexible('long',{estimatedMinutes:180, priority:'urgent'}), flexible('short')];
  const result = buildRulesBasedPlan({...windowForDay,tasks});
  assert.deepEqual(result.candidates.map(t=>t.id), ['long','short']);
  assert.deepEqual(result.suggestedTasks.map(t=>[t.id,t.startTime]), [['short','10:10']]);
  assert.equal(tasks[5].startTime, undefined);
});

test('earlier deadlines then priority; edits reserve gaps and skipping frees them', () => {
  const tasks = [flexible('urgent',{priority:'urgent'}), flexible('late',{dueDate:'2027-01-01'}), flexible('low',{priority:'low'})];
  const options = {...windowForDay,tasks};
  assert.deepEqual(buildRulesBasedPlan(options).suggestedTasks.map(t=>t.id),['late','urgent','low']);
  const result = buildRulesBasedPlan({...options,edits:{low:'09:00'},skipped:new Set(['urgent'])});
  assert.deepEqual(result.suggestedTasks.map(t=>[t.id,t.startTime]), [['low','09:00'],['late','09:40']]);
});

test('manual edits respect breaks, past time and availability', () => {
  const tasks = [flexible('a'),flexible('b',{startTime:'10:00',endTime:'11:00'})];
  for (const a of ['08:30','09:25','10:15','11:45','']) {
    assert.ok(buildRulesBasedPlan({...windowForDay,tasks,edits:{a}}).errors.a);
  }
  assert.ok(buildRulesBasedPlan({...windowForDay,tasks,availabilityEnd:'07:00'}).invalid);
});

test('calculateHabitStreak and penalty deduplication respect rest and pause rules', () => {
  const habit: Habit = {
    id: 'h1',
    ownerId: 'u1',
    title: 'Quran revision',
    categoryId: 'quran',
    scheduleType: 'daily',
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    weeklyTarget: 7,
    dailyTarget: 2,
    unit: 'pages',
    todayProgress: 0,
    completionDates: ['2026-12-29', '2026-12-28', '2026-12-27'],
    restDays: [],
    paused: false,
    graceDays: 0,
    required: true,
    missedPenaltyXp: 10,
    penalizedDates: ['2026-12-25'],
    xpReward: 0,
    createdAt: '',
  };
  assert.equal(calculateHabitStreak(habit, '2026-12-30'), 3);
  assert.equal(shouldApplyMissedPenalty(habit, '2026-12-25'), false); // Already penalized
  assert.equal(shouldApplyMissedPenalty(habit, '2026-12-26'), true);
  assert.equal(shouldApplyMissedPenalty({ ...habit, paused: true }, '2026-12-26'), false);
});

test('generateIcsCalendar emits valid VCALENDAR with VEVENT entries', () => {
  const ics = generateIcsCalendar([
    {
      id: 't1',
      ownerId: 'u1',
      title: 'Grocery Run',
      categoryId: 'groceries',
      priority: 'medium',
      status: 'todo',
      dueDate: '2026-12-30',
      startTime: '17:00',
      endTime: '17:45',
      estimatedMinutes: 45,
      xpValue: 10,
      xpAwarded: 0,
      subtasks: [],
      recurrence: 'none',
      visibility: 'private',
      isInbox: false,
      createdAt: '',
      updatedAt: '',
    },
  ]);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.includes('SUMMARY:Grocery Run'));
  assert.ok(ics.includes('END:VCALENDAR'));
});
import { sortAnytime } from './taskOrder';

test('Today includes legacy priorities once and never sorts scheduled blocks into anytime', () => {
  const tasks = [
    { id: 'a', title: 'Zoo', priority: 'urgent', isTopThree: true },
    { id: 'b', title: 'Art', priority: 'low' },
    { id: 'c', startTime: '10:00', isTopThree: true },
  ] as Task[];
  assert.deepEqual(sortAnytime(tasks, 'custom', ['c', 'b']), [tasks[1], tasks[0]]);
  assert.deepEqual(sortAnytime(tasks, 'priority', ['b']), tasks.slice(0, 2));
  assert.deepEqual(sortAnytime(tasks, 'title', []), [tasks[1], tasks[0]]);
  assert.equal(tasks[2].startTime, '10:00');
});
