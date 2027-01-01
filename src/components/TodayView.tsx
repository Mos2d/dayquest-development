import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Compass,
  Minus,
  Plus,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { calculateHabitStreak, computeLevelInfo, formatTimeDisplay } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import { readOrder, sortAnytime } from '../lib/taskOrder';
import type { Category, Habit, Task, UserProfile, XpTransaction } from '../types/dayquest';

interface Props {
  profile: UserProfile;
  tasks: Task[];
  habits: Habit[];
  categories: Category[];
  xpTransactions: XpTransaction[];
  onToggleTask: (id: string) => void;
  onUpdateProgress: (id: string, amount: number) => void;
  onEditTask: (task: Task) => void;
  onPostponeTask: (id: string) => void;
  onQuickAdd: () => void;
  onOpenFocus: (taskId?: string) => void;
  onOpenAi: (initialMode?: string) => void;
  onIncrementHabit: (habitId: string, delta?: number) => void;
}

export const TodayView: React.FC<Props> = ({
  profile,
  tasks,
  habits,
  categories,
  xpTransactions,
  onToggleTask,
  onUpdateProgress,
  onEditTask,
  onPostponeTask,
  onQuickAdd,
  onOpenFocus,
  onOpenAi,
  onIncrementHabit,
}) => {
  const [showCompleted, setShowCompleted] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [taskSort, setTaskSort] = useState<'custom' | 'priority' | 'title'>('custom');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const today = getTodayIso();

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }).format(new Date());
    } catch {
      return today;
    }
  }, [today]);

  const todayTasks = useMemo(
    () => tasks.filter((t) => t.dueDate === today && t.status !== 'archived'),
    [tasks, today]
  );

  const completedToday = todayTasks.filter((t) => t.status === 'done');
  const activeToday = todayTasks.filter((t) => t.status !== 'done');
  const scheduledBlocks = activeToday
    .filter((t) => Boolean(t.startTime))
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  const orderKey = 'dayquest:order:' + profile.uid;
  const [saved, setSaved] = useState(() => readOrder(orderKey, today));
  const order = saved.date === today && saved.key === orderKey ? saved.ids : [];
  const unscheduledToday = sortAnytime(activeToday, taskSort, order);
  const upcomingDeadlines = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'done' && t.status !== 'archived' && t.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 4),
    [tasks, today]
  );

  const completionPct =
    todayTasks.length > 0 ? Math.round((completedToday.length / todayTasks.length) * 100) : 0;

  const xpEarnedToday = useMemo(
    () =>
      xpTransactions
        .filter((tx) => tx.amount > 0 && tx.createdAt.slice(0, 10) === today)
        .reduce((sum, tx) => sum + tx.amount, 0),
    [today, xpTransactions]
  );

  const levelInfo = computeLevelInfo(profile.totalXp);

  const [temporary, setTemporary] = useState(false);
  const reorderTask = (id: string, target: number) => {
    const ids = unscheduledToday.map(t => t.id);
    const from = ids.indexOf(id);
    if (taskSort !== 'custom' || from < 0 || target < 0 || target >= ids.length || from === target) return;
    ids.splice(from, 1);
    ids.splice(target, 0, id);
    const next = { key: orderKey, date: today, ids };
    setSaved(next);
    try {
      localStorage.setItem(orderKey, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  };

  const renderTaskRow = (task: Task, compact = false, reorderable = false) => {
    const done = task.status === 'done';
    const hasProgress = Boolean(task.targetAmount && task.targetAmount > 0);
    const pct = hasProgress ? Math.min(100, Math.round(((task.currentAmount || 0) / task.targetAmount!) * 100)) : 0;

    return (
      <div
        key={task.id}
        data-anytime={reorderable || undefined}
        onDragOver={(event) => reorderable && event.preventDefault()}
        onDrop={() => {
          if (!reorderable || !draggedTaskId || draggedTaskId === task.id) return;
          reorderTask(draggedTaskId, unscheduledToday.indexOf(task));
          setDraggedTaskId(null);
        }}
        onDragEnd={() => setDraggedTaskId(null)}
        className={`group flex flex-col gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] px-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700 ${
          compact ? 'py-3' : 'py-3.5'
        }`}
      >
        <div className="flex items-start gap-2">
          {reorderable && unscheduledToday.length > 1 && (
            <span draggable title="Drag to reorder" className="cursor-grab py-1 text-slate-400"
              onDragStart={event => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', task.id);
                setDraggedTaskId(task.id);
              }}>
              <GripVertical className="pointer-events-none size-5" />
            </span>
          )}
          <button
            type="button"
            aria-label={done ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
            onClick={() => onToggleTask(task.id)}
            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              done
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-300 dark:border-slate-600 hover:border-teal-600'
            }`}
          >
            {done && <Check className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onEditTask(task)}
            className="flex-1 min-w-0 text-left"
          >
            <p className={`text-sm font-medium wrap-anywhere leading-snug ${done ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>
              {task.title}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="capitalize">{task.priority}</span>
              {task.startTime && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-mono text-[11px]">
                    {formatTimeDisplay(task.startTime)}
                    {task.endTime ? `–${formatTimeDisplay(task.endTime)}` : ''}
                  </span>
                </span>
              )}
              {task.estimatedMinutes > 0 && !task.startTime && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{task.estimatedMinutes} min</span>
                </span>
              )}
              {task.xpValue > 0 && !task.isPrivateReligious && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-amber-700 dark:text-amber-400 font-medium">
                    {task.xpValue} Points
                  </span>
                </span>
              )}
              {task.isPrivateReligious && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  <span>Private</span>
                </span>
              )}
            </div>
          </button>

          {!done && (
            <div className="flex items-center gap-1 shrink-0">
              {reorderable && unscheduledToday.length > 1 && (
                <div className="flex flex-col items-center" aria-label={`Reorder ${task.title}`}>
                  <button type="button" disabled={task === unscheduledToday[0]} aria-label={`Move ${task.title} up`} onClick={() => reorderTask(task.id, unscheduledToday.indexOf(task) - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button type="button" disabled={task === unscheduledToday.at(-1)} aria-label={`Move ${task.title} down`} onClick={() => reorderTask(task.id, unscheduledToday.indexOf(task) + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              )}
              <button
                type="button"
                aria-label={`Start focus for "${task.title}"`}
                onClick={() => onOpenFocus(task.id)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-900/30 dark:hover:text-teal-300 transition-colors"
                title="Focus timer"
              >
                <Timer className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Move "${task.title}" to tomorrow`}
                onClick={() => onPostponeTask(task.id)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                title="Postpone to tomorrow"
              >
                <CalendarClock className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Inline partial completion bar & steppers */}
        {hasProgress && !done && (
          <div className="pl-9 flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-teal-600 transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
              {task.currentAmount || 0}/{task.targetAmount} {task.unit || ''}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={`Decrease progress on "${task.title}"`}
                onClick={() => onUpdateProgress(task.id, (task.currentAmount || 0) - 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label={`Increase progress on "${task.title}"`}
                onClick={() => onUpdateProgress(task.id, (task.currentAmount || 0) + (task.unit === 'minutes' ? 15 : 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-dq-fade-up">
      {/* Header greeting & daily progress hero */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{formattedDate}</p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {greeting}, {profile.displayName}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {completedToday.length} of {todayTasks.length} completed today · Level {levelInfo.level} · {xpEarnedToday} Points earned
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onQuickAdd}
              className="md:hidden flex-1 sm:flex-none min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add task</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAi('plan_day')}
              className="flex-1 sm:flex-none min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-900/25 px-3.5 text-sm font-medium text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/40 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              <span>Plan my day</span>
            </button>
          </div>
        </div>

        {/* Daily progress bar */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Today&apos;s progress</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">{completionPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-600 transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Main responsive 2-column layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Scheduled time blocks — compact scannable timeline */}
          <section aria-labelledby="schedule-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="schedule-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Today&apos;s schedule
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {scheduledBlocks.length} blocks
              </span>
            </div>
            {scheduledBlocks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-sm text-slate-500 dark:text-slate-400 flex items-center justify-between gap-3">
                <span>No time blocks scheduled yet.</span>
                <button
                  type="button"
                  onClick={() => onOpenAi('plan_day')}
                  className="text-teal-700 dark:text-teal-400 font-medium hover:underline whitespace-nowrap"
                >
                  Schedule for me
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {scheduledBlocks.map((task) => {
                  const cat = categoryMap.get(task.categoryId);
                  return (
                    <div
                      key={task.id}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="w-[74px] sm:w-[88px] shrink-0 text-right">
                        <p className="font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {formatTimeDisplay(task.startTime || '')}
                        </p>
                        {task.endTime && (
                          <p className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                            {formatTimeDisplay(task.endTime)}
                          </p>
                        )}
                      </div>

                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat?.color || '#0F766E' }}
                        aria-hidden="true"
                      />

                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-sm font-medium truncate text-slate-900 dark:text-slate-100">
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {cat?.name || 'General'}
                          {' · ' + task.priority}
                          {task.xpValue > 0 && !task.isPrivateReligious ? ` · ${task.xpValue} Points` : ''}
                          {task.isPrivateReligious ? ' · Private' : ''}
                        </p>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Start focus for "${task.title}"`}
                          onClick={() => onOpenFocus(task.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-900/30 dark:hover:text-teal-300 transition-colors"
                          title="Focus timer"
                        >
                          <Timer className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Complete "${task.title}"`}
                          onClick={() => onToggleTask(task.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-900/30 dark:hover:text-teal-300 transition-colors"
                          title="Mark complete"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Unscheduled activities for today */}
          {unscheduledToday.length > 0 && (
            <section aria-labelledby="unscheduled-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 id="unscheduled-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Today&apos;s tasks
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{temporary ? 'Order not saved' : taskSort === 'custom' ? 'Custom order on this device' : 'Unscheduled'}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Sort</span>
                  <select
                    aria-label="Sort today's tasks"
                    value={taskSort}
                    onChange={(event) => setTaskSort(event.target.value as typeof taskSort)}
                    className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <option value="custom">Custom</option>
                    <option value="priority">Priority</option>
                    <option value="title">Name</option>
                  </select>
                </label>
              </div>
              <div className="space-y-2.5">{unscheduledToday.map((t) => renderTaskRow(t, true, taskSort === 'custom'))}</div>
            </section>
          )}

          {/* Collapsible completed section */}
          {completedToday.length > 0 && (
            <section className="space-y-2.5">
              <button
                type="button"
                aria-expanded={showCompleted}
                onClick={() => setShowCompleted((v) => !v)}
                className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              >
                <span>Completed ({completedToday.length})</span>
                {showCompleted ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showCompleted && (
                <div className="space-y-2">{completedToday.map((t) => renderTaskRow(t, true))}</div>
              )}
            </section>
          )}
        </div>

        {/* Right sidebar column */}
        <div className="lg:col-span-4 space-y-6">
          {/* Daily recurring habits */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily habits
            </h2>
            {habits.filter((h) => !h.paused).length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No active habits yet. Add one in Goals.</p>
            ) : (
              <div className="space-y-3">
                {habits
                  .filter((h) => !h.paused)
                  .slice(0, 5)
                  .map((h) => {
                    const streak = calculateHabitStreak(h, today);
                    const done = h.todayProgress >= h.dailyTarget;
                    return (
                      <div key={h.id} className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className={`text-sm font-medium truncate ${done ? 'text-teal-700 dark:text-teal-400' : 'text-slate-900 dark:text-slate-100'}`}>
                            {h.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {h.todayProgress}/{h.dailyTarget} {h.unit} · {streak}d streak
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={done ? `${h.title} done` : `Log progress for ${h.title}`}
                          onClick={() => onIncrementHabit(h.id, 1)}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                            done
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700'
                          }`}
                        >
                          {done ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          {/* Upcoming deadlines */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming deadlines
            </h2>
            {upcomingDeadlines.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Clear horizon — no upcoming deadlines.</p>
            ) : (
              <ul className="space-y-3">
                {upcomingDeadlines.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onEditTask(t)}
                      className="w-full text-left flex items-center justify-between gap-3 group"
                    >
                      <span className="text-sm text-slate-800 dark:text-slate-200 group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate">
                        {t.title}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {t.dueDate.slice(5)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Daily review trigger */}
          <button
            type="button"
            onClick={() => setShowReview(true)}
            className="w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 text-left hover:border-teal-300 dark:hover:border-teal-700 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Daily review
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Wrap up today &amp; preview tomorrow
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400">
              <Sun className="h-5 w-5" />
            </span>
          </button>
        </div>
      </div>

      {/* Optional Daily Review Modal */}
      {showReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Daily review"
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] p-6 shadow-xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                Daily review
              </h2>
              <button
                type="button"
                aria-label="Close daily review"
                onClick={() => setShowReview(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {completedToday.length}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {activeToday.length}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Remaining</p>
              </div>
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-900/20 p-3">
                <p className="font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {xpEarnedToday}
                </p>
                <p className="text-xs text-amber-700/80 dark:text-amber-300/80">Points earned</p>
              </div>
            </div>

            {activeToday.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Suggested priorities to carry forward</p>
                <ul className="space-y-1.5 text-sm text-slate-800 dark:text-slate-200">
                  {activeToday.slice(0, 3).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
                      <span className="truncate">{t.title}</span>
                      <button
                        type="button"
                        onClick={() => onPostponeTask(t.id)}
                        className="text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap"
                      >
                        Move to tomorrow
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowReview(false);
                  onOpenAi('reschedule');
                }}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-900/25 text-sm font-medium text-teal-800 dark:text-teal-200"
              >
                <Compass className="h-4 w-4" />
                <span>Reschedule unfinished</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReview(false)}
                className="min-h-[44px] px-5 rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
