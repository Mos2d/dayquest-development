import type {
  AiSuggestedTask,
  BadgeDefinition,
  Habit,
  Task,
  TaskPriority,
} from '../types/dayquest';

/**
 * Computes user level and XP progress within the current level.
 * Smooth curve: Level 1 = 0..199, Level 2 = 200..449, each level +50 harder.
 */
export function computeLevelInfo(totalXp: number): {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;
  let needed = 200;

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = 200 + (level - 1) * 50;
  }

  return {
    level,
    xpIntoLevel: remaining,
    xpForNextLevel: needed,
    progressPercent: Math.min(100, Math.round((remaining / needed) * 100)),
  };
}

/**
 * Rule-based instant XP suggestion from duration, priority, and category.
 * Respects privacy/religious dignity: returns 0 suggestion for devotional tasks by default
 * (users may still adjust manually).
 */
export function suggestTaskXp(params: {
  estimatedMinutes: number;
  priority: TaskPriority;
  categoryId?: string;
  isPrivateReligious?: boolean;
  targetAmount?: number;
}): { xp: number; reason: string } {
  const { estimatedMinutes, priority, isPrivateReligious, targetAmount } = params;
  if (isPrivateReligious) {
    return {
      xp: 0,
      reason: 'Personal devotional activities default to 0 XP so faith goals stay separate from points.',
    };
  }

  const mins = Math.max(0, Number.isFinite(estimatedMinutes) ? estimatedMinutes : 15);
  let base = 10;
  if (mins <= 5) base = 5;
  else if (mins <= 15) base = 10;
  else if (mins <= 45) base = 25;
  else if (mins <= 90) base = 50;
  else base = 100;

  const priorityBonus = priority === 'urgent' ? 15 : priority === 'high' ? 10 : priority === 'medium' ? 0 : -5;
  const multiBonus = targetAmount && targetAmount >= 10 && base < 50 ? 10 : 0;

  // Snap to clean scale values
  const raw = Math.max(5, Math.min(100, base + priorityBonus + multiBonus));
  const scale = [0, 5, 10, 25, 50, 100];
  let nearest = scale[1];
  let bestDiff = Infinity;
  for (const s of scale.slice(1)) {
    const diff = Math.abs(raw - s);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = s;
    }
  }

  const label =
    nearest === 5 ? 'very easy' :
    nearest === 10 ? 'easy' :
    nearest === 25 ? 'moderate' :
    nearest === 50 ? 'difficult' : 'major';

  return {
    xp: nearest,
    reason: `Suggested ${nearest} XP (${label}) based on ~${mins} min duration and ${priority} priority.`,
  };
}

/**
 * Computes idempotent XP delta when updating progress on a task.
 * Prevents double-counting when toggling completion or resetting progress.
 */
export function computeTaskXpDelta(params: {
  xpValue: number;
  xpAwarded: number;
  progressRatio: number; // 0 to 1
  allowPartialXp: boolean;
}): { delta: number; nextAwarded: number } {
  const value = Math.max(0, Math.round(params.xpValue));
  const alreadyAwarded = Math.max(0, Math.min(value, Math.round(params.xpAwarded)));
  const clampedRatio = Math.max(0, Math.min(1, params.progressRatio));

  const targetAward = params.allowPartialXp
    ? Math.round(value * clampedRatio)
    : clampedRatio >= 1
      ? value
      : 0;

  // Only award newly earned portion — never re-award or claw back silently on toggle
  if (targetAward <= alreadyAwarded) {
    return { delta: 0, nextAwarded: alreadyAwarded };
  }
  return {
    delta: targetAward - alreadyAwarded,
    nextAwarded: targetAward,
  };
}

/**
 * Converts HH:MM to minutes since midnight, or null if invalid.
 */
export function parseTimeToMinutes(time?: string): number | null {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [h, m] = time.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTimeDisplay(time?: string): string {
  const mins = parseTimeToMinutes(time);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export interface TimeConflict {
  taskAId: string;
  taskATitle: string;
  taskBId: string;
  taskBTitle: string;
  date: string;
  overlapWindow: string;
}

/**
 * Detects overlapping scheduled tasks on the same date.
 */
export function detectScheduleConflicts(tasks: Task[]): TimeConflict[] {
  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    if (t.status === 'done' || t.status === 'archived') continue;
    if (!t.dueDate || !t.startTime) continue;
    const list = byDate.get(t.dueDate) ?? [];
    list.push(t);
    byDate.set(t.dueDate, list);
  }

  const conflicts: TimeConflict[] = [];
  for (const [date, dayTasks] of byDate.entries()) {
    const timed = dayTasks
      .map((t) => {
        const start = parseTimeToMinutes(t.startTime);
        if (start === null) return null;
        const parsedEnd = parseTimeToMinutes(t.endTime);
        const end = parsedEnd !== null && parsedEnd > start ? parsedEnd : start + Math.max(15, t.estimatedMinutes || 30);
        return { task: t, start, end };
      })
      .filter((x): x is { task: Task; start: number; end: number } => x !== null)
      .sort((a, b) => a.start - b.start);

    for (let i = 0; i < timed.length; i++) {
      for (let j = i + 1; j < timed.length; j++) {
        if (timed[j].start < timed[i].end) {
          const overlapStart = Math.max(timed[i].start, timed[j].start);
          const overlapEnd = Math.min(timed[i].end, timed[j].end);
          conflicts.push({
            taskAId: timed[i].task.id,
            taskATitle: timed[i].task.title,
            taskBId: timed[j].task.id,
            taskBTitle: timed[j].task.title,
            date,
            overlapWindow: `${formatMinutesToTime(overlapStart)}–${formatMinutesToTime(overlapEnd)}`,
          });
        }
      }
    }
  }
  return conflicts;
}

/**
 * Rules-based fallback planner: assigns free non-overlapping time slots with breaks
 * for unscheduled tasks within the user's availability window.
 */
export function buildRulesBasedPlan(params: {
  tasks: Task[];
  todayDate: string;
  availabilityStart: string;
  availabilityEnd: string;
  breakMinutes?: number;
  earliest?: number;
  edits?: Record<string, string>;
  skipped?: Set<string>;
}) {
  const { tasks, todayDate, breakMinutes = 10, edits = {}, skipped } = params;
  const start = parseTimeToMinutes(params.availabilityStart);
  const end = parseTimeToMinutes(params.availabilityEnd);
  const from = Math.max(start ?? 0, params.earliest ?? 0);
  const active = tasks.filter(t => !t.isInbox && t.status !== 'done' && t.status !== 'archived');
  const date = new Date(todayDate + 'T12:00:00');
  const fixed = active.filter(t => {
    if (!t.startTime || !t.dueDate || t.dueDate > todayDate) return false;
    if (t.dueDate === todayDate || t.recurrence === 'daily') return true;
    const original = new Date(t.dueDate + 'T12:00:00');
    if (t.recurrence === 'weekly') return original.getDay() === date.getDay();
    if (t.recurrence === 'monthly') return original.getDate() === date.getDate();
    return t.recurrence === 'custom' && t.recurrenceDays?.includes(date.getDay());
  }).map(t => ({ ...t, dueDate: todayDate }));
  const conflicts = detectScheduleConflicts(fixed).map(c =>
    c.taskATitle + ' overlaps ' + c.taskBTitle + ' at ' + c.overlapWindow);
  const occupied = fixed.map(t => {
    const s = parseTimeToMinutes(t.startTime) ?? 0;
    const e = parseTimeToMinutes(t.endTime);
    return { s, e: e && e > s ? e : s + (t.estimatedMinutes || 30), title: t.title };
  });
  const rank: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const candidates = active.filter(t => !t.locked && !t.startTime && t.dueDate && t.dueDate <= todayDate)
    .sort((a,b) => a.dueDate.localeCompare(b.dueDate) || rank[a.priority] - rank[b.priority] || a.id.localeCompare(b.id));
  const suggestedTasks: (AiSuggestedTask & { id: string })[] = [];
  const errors: Record<string,string> = {};
  const invalid = start === null || end === null || start >= end;
  // Reserve manual choices first, then fill gaps. A long task must not block smaller ones.
  for (const t of [...candidates].sort((a,b) => Number(b.id in edits) - Number(a.id in edits))) {
    if (skipped?.has(t.id) || invalid) continue;
    const duration = Math.max(1, Math.ceil(t.estimatedMinutes || 30));
    const manual = Object.hasOwn(edits, t.id);
    let s = manual ? parseTimeToMinutes(edits[t.id]) : from;
    if (s === null || s < from) {
      errors[t.id] = 'Choose a start within your remaining hours.';
      continue;
    }
    for (const block of occupied.sort((a,b) => a.s - b.s)) {
      if (s + duration + breakMinutes <= block.s || s >= block.e + breakMinutes) continue;
      if (manual) {
        errors[t.id] = 'Conflicts with ' + block.title + ' or its break.';
        break;
      }
      s = block.e + breakMinutes;
    }
    if (errors[t.id]) continue;
    if (s + duration > end) {
      if (manual) errors[t.id] = 'Ends after your available hours.';
      continue;
    }
    occupied.push({ s, e: s + duration, title: t.title });
    suggestedTasks.push({ id: t.id, title: t.title, categoryId: t.categoryId, priority: t.priority,
      dueDate: todayDate, startTime: formatMinutesToTime(s), endTime: formatMinutesToTime(s + duration),
      estimatedMinutes: duration, xpValue: t.xpValue, xpReason: 'Existing task', subtasks: [] });
  }
  return { candidates, fixed, conflicts, errors, invalid, suggestedTasks,
    summary: suggestedTasks.length + ' of ' + candidates.length + ' tasks fit' };
}

/**
 * Computes current streak for a habit respecting paused status, rest days, and grace days.
 */
export function calculateHabitStreak(habit: Habit, referenceDate: string): number {
  const completedSet = new Set(habit.completionDates);
  const ref = new Date(`${referenceDate}T12:00:00Z`);
  if (Number.isNaN(ref.getTime())) return 0;

  let streak = 0;
  let missedInGrace = 0;
  const maxGrace = Math.max(0, habit.graceDays || 0);

  for (let offset = 0; offset < 365; offset++) {
    const d = new Date(ref.getTime() - offset * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();

    if (completedSet.has(iso)) {
      streak += 1;
      missedInGrace = 0;
      continue;
    }

    // Ignore today if not completed yet
    if (offset === 0) continue;

    // Rest days or non-scheduled custom days do not break streak
    if (habit.restDays.includes(dow)) continue;
    if (habit.scheduleType === 'custom_days' && !habit.daysOfWeek.includes(dow)) continue;

    if (missedInGrace < maxGrace) {
      missedInGrace += 1;
      continue;
    }
    break;
  }

  return streak;
}

/**
 * Evaluates whether a habit missed yesterday and owes a penalty (deduplicated).
 */
export function shouldApplyMissedPenalty(habit: Habit, missedDate: string): boolean {
  if (!habit.required || habit.paused || habit.missedPenaltyXp <= 0) return false;
  if (habit.completionDates.includes(missedDate)) return false;
  if (habit.penalizedDates.includes(missedDate)) return false;
  const d = new Date(`${missedDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const dow = d.getUTCDay();
  if (habit.restDays.includes(dow)) return false;
  if (habit.scheduleType === 'custom_days' && !habit.daysOfWeek.includes(dow)) return false;
  return true;
}

/**
 * Evaluates badge unlock progress across user stats.
 */
export function computeBadgeProgress(
  badge: BadgeDefinition,
  stats: {
    completedTasksCount: number;
    focusSessionsCount: number;
    totalFocusMinutes: number;
    maxHabitStreak: number;
    completedGoalsCount: number;
    completedMilestonesCount: number;
    totalXp: number;
    completedSharedTasksCount: number;
    completedChallengesCount: number;
  }
): { current: number; unlocked: boolean; percent: number } {
  let current = 0;
  switch (badge.id) {
    case 'first_step':
    case 'task_10':
    case 'task_50':
    case 'task_100':
    case 'task_500':
      current = stats.completedTasksCount;
      break;
    case 'focus_first':
    case 'focus_5':
      current = stats.focusSessionsCount;
      break;
    case 'focus_300m':
    case 'focus_1200m':
      current = stats.totalFocusMinutes;
      break;
    case 'streak_3':
    case 'streak_7':
    case 'streak_30':
      current = stats.maxHabitStreak;
      break;
    case 'goal_first':
      current = stats.completedGoalsCount;
      break;
    case 'milestone_5':
      current = stats.completedMilestonesCount;
      break;
    case 'xp_250':
    case 'xp_1000':
    case 'xp_5000':
      current = stats.totalXp;
      break;
    case 'family_helper':
      current = stats.completedSharedTasksCount;
      break;
    case 'family_challenge':
      current = stats.completedChallengesCount;
      break;
    default:
      current = 0;
  }
  return {
    current,
    unlocked: current >= badge.target,
    percent: Math.min(100, Math.round((current / Math.max(1, badge.target)) * 100)),
  };
}

/**
 * Generates free .ics calendar file text for scheduled tasks.
 */
export function generateIcsCalendar(tasks: Task[], calendarName = 'DayQuest'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DayQuest//Productivity App//EN',
    `X-WR-CALNAME:${calendarName}`,
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const t of tasks) {
    if (!t.dueDate || t.status === 'archived') continue;
    const datePart = t.dueDate.replace(/-/g, '');
    const startMin = parseTimeToMinutes(t.startTime);
    const uid = `${t.id.replace(/[^a-zA-Z0-9-]/g, '')}@dayquest.app`;
    const safeTitle = t.title.replace(/[\r\n,;]/g, ' ');
    const safeDesc = (t.notes || '').replace(/[\r\n,;]/g, ' ').slice(0, 300);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${stamp}`);
    if (startMin !== null) {
      const endMin = parseTimeToMinutes(t.endTime) ?? startMin + Math.max(15, t.estimatedMinutes || 30);
      const s = formatMinutesToTime(startMin).replace(':', '') + '00';
      const e = formatMinutesToTime(endMin).replace(':', '') + '00';
      lines.push(`DTSTART:${datePart}T${s}`);
      lines.push(`DTEND:${datePart}T${e}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${datePart}`);
    }
    lines.push(`SUMMARY:${safeTitle}`);
    if (safeDesc) lines.push(`DESCRIPTION:${safeDesc}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Generates a free Google Calendar "Add Event" URL (requires no OAuth or billing).
 */
export function buildGoogleCalendarUrl(task: Task): string {
  const base = 'https://calendar.google.com/calendar/render?action=TEMPLATE';
  const title = encodeURIComponent(task.title);
  const details = encodeURIComponent(task.notes || 'Scheduled in DayQuest');
  const datePart = (task.dueDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const startMin = parseTimeToMinutes(task.startTime);
  let dates = `${datePart}/${datePart}`;
  if (startMin !== null) {
    const endMin = parseTimeToMinutes(task.endTime) ?? startMin + Math.max(15, task.estimatedMinutes || 30);
    dates = `${datePart}T${formatMinutesToTime(startMin).replace(':', '')}00/${datePart}T${formatMinutesToTime(endMin).replace(':', '')}00`;
  }
  return `${base}&text=${title}&details=${details}&dates=${dates}`;
}
