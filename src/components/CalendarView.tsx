import { DialogSheet } from './DialogSheet';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Plus,
  Unlock,
  X,
} from 'lucide-react';
import { addDays, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { parseTimeToMinutes, formatMinutesToTime, buildGoogleCalendarUrl, detectScheduleConflicts, formatTimeDisplay, generateIcsCalendar } from '../lib/logic';
import type { Category, Goal, Task } from '../types/dayquest';

interface Props {
  initialMode?: CalMode;
  tasks: Task[];
  goals: Goal[];
  categories: Category[];
  availabilityStart: string;
  availabilityEnd: string;
  onUpdateAvailability: (start: string, end: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void;
  onEditTask: (task: Task) => void;
  onQuickAddForDate: (dateIso: string) => void;
}

type CalMode = 'day' | 'week' | 'month';

export const CalendarView: React.FC<Props> = ({
  initialMode = 'week',
  tasks,
  goals,
  categories,
  availabilityStart,
  availabilityEnd,
  onUpdateAvailability,
  onUpdateTask,
  onEditTask,
  onQuickAddForDate,
}) => {
  const [mode, setMode] = useState<CalMode>(initialMode);
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [movingTask, setMovingTask] = useState<Task | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const conflicts = useMemo(() => detectScheduleConflicts(tasks), [tasks]);

  const anchorIso = format(anchorDate, 'yyyy-MM-dd');

  const weekDays = useMemo(() => {
    const start = startOfWeek(anchorDate, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(anchorDate), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(anchorDate), { weekStartsOn: 1 });
    const list: Date[] = [];
    let d = start;
    while (d <= end) {
      list.push(d);
      d = addDays(d, 1);
    }
    return list;
  }, [anchorDate]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.dueDate || t.status === 'archived') continue;
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
    }
    return map;
  }, [tasks]);

  const milestonesByDate = useMemo(() => {
    const map = new Map<string, { id: string; title: string }[]>();
    for (const g of goals) {
      if (g.deadline) {
        const list = map.get(g.deadline) ?? [];
        list.push({ id: g.id, title: g.title });
        map.set(g.deadline, list);
      }
    }
    return map;
  }, [goals]);

  const handleShift = (dir: number) => {
    if (mode === 'day') setAnchorDate((d) => addDays(d, dir));
    else if (mode === 'week') setAnchorDate((d) => addDays(d, dir * 7));
    else setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
  };

  const handleDropOnDate = (targetIso: string) => {
    if (!dragTaskId) return;
    const t = tasks.find((x) => x.id === dragTaskId);
    setDragTaskId(null);
    if (!t || t.locked) return;
    onUpdateTask(t.id, { dueDate: targetIso, isInbox: false });
  };

  const handleExportIcs = () => {
    const ics = generateIcsCalendar(tasks, 'DayQuest Schedule');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dayquest-schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openMoveDialog = (task: Task) => {
    if (task.locked) { window.alert('Unlock this task before moving it.'); return; }
    setMovingTask(task);
    setMoveDate(task.dueDate || anchorIso);
    setMoveTime(task.startTime || '');
  };

  const handleConfirmMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingTask || movingTask.locked) return;
    const start = parseTimeToMinutes(moveTime);
    const oldStart = parseTimeToMinutes(movingTask.startTime);
    const oldEnd = parseTimeToMinutes(movingTask.endTime);
    const duration = oldStart !== null && oldEnd !== null && oldEnd > oldStart
      ? oldEnd - oldStart : movingTask.estimatedMinutes || 30;
    if (start !== null && start + duration >= 1440) {
      window.alert('Choose an earlier time so this task ends today.');
      return;
    }
    onUpdateTask(movingTask.id, {
      dueDate: moveDate,
      startTime: moveTime,
      endTime: start === null ? '' : formatMinutesToTime(start + duration),
      isInbox: false,
    });
    setMovingTask(null);
  };

  return (
    <div className="space-y-5 animate-dq-fade-up dq-stagger">
      {/* Header & view switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {format(anchorDate, mode === 'day' ? 'EEEE, MMMM d, yyyy' : 'MMMM yyyy')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
            {(['day', 'week', 'month'] as CalMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium capitalize transition-colors ${
                  mode === m
                    ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportIcs}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .ics</span>
          </button>
        </div>
      </div>

      {/* Navigation bar & availability */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous period"
            onClick={() => handleShift(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(new Date())}
            className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next period"
            onClick={() => handleShift(1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>Available</span>
          <input
            type="time"
            aria-label="Availability start"
            value={availabilityStart}
            onChange={(e) => onUpdateAvailability(e.target.value, availabilityEnd)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs tabular-nums"
          />
          <span>to</span>
          <input
            type="time"
            aria-label="Availability end"
            value={availabilityEnd}
            onChange={(e) => onUpdateAvailability(availabilityStart, e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs tabular-nums"
          />
        </div>
      </div>

      {/* Conflict alert banner */}
      {conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Schedule overlap detected ({conflicts.length})</p>
            <p className="mt-0.5">
              {conflicts[0].date} ({conflicts[0].overlapWindow}): &ldquo;{conflicts[0].taskATitle}&rdquo; overlaps &ldquo;{conflicts[0].taskBTitle}&rdquo;.
            </p>
          </div>
        </div>
      )}

      {/* DAY VIEW */}
      {mode === 'day' && (
        <section className="dq-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {format(anchorDate, 'EEEE, MMM d')}
            </h2>
            <button
              type="button"
              onClick={() => onQuickAddForDate(anchorIso)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add here
            </button>
          </div>

          {(tasksByDate.get(anchorIso) ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Nothing scheduled on this day.</p>
          ) : (
            <div className="space-y-2.5">
              {(tasksByDate.get(anchorIso) ?? []).map((t) => {
                const cat = categoryMap.get(t.categoryId);
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5"
                  >
                    <button type="button" onClick={() => onEditTask(t)} className="flex-1 min-w-0 text-left">
                      <p className={`text-sm font-medium truncate ${t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {t.startTime ? `${formatTimeDisplay(t.startTime)}${t.endTime ? `–${formatTimeDisplay(t.endTime)}` : ''}` : 'Anytime'}
                        {cat ? ` · ${cat.name}` : ''}
                      </p>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={t.locked ? `Unlock "${t.title}"` : `Lock "${t.title}"`}
                        onClick={() => onUpdateTask(t.id, { locked: !t.locked })}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={t.locked ? 'Locked' : 'Lock event'}
                      >
                        {t.locked ? <Lock className="h-4 w-4 text-amber-600" /> : <Unlock className="h-4 w-4" />}
                      </button>
                      <a
                        href={buildGoogleCalendarUrl(t)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Add "${t.title}" to Google Calendar`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Open in Google Calendar"
                      >
                        <CalendarPlus className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => openMoveDialog(t)}
                        className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Move
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* WEEK VIEW (drag & drop + tap to move) */}
      {mode === 'week' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const iso = format(day, 'yyyy-MM-dd');
            const isToday = iso === format(new Date(), 'yyyy-MM-dd');
            const dayTasks = tasksByDate.get(iso) ?? [];
            const dayGoals = milestonesByDate.get(iso) ?? [];

            return (
              <div
                key={iso}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnDate(iso)}
                className={`rounded-2xl border p-3 min-h-[180px] flex flex-col gap-2 transition-colors ${
                  isToday
                    ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22]'
                }`}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {format(day, 'EEE')}
                    </p>
                    <p className={`font-mono text-sm font-semibold tabular-nums ${isToday ? 'text-teal-700 dark:text-teal-400' : 'text-slate-900 dark:text-slate-100'}`}>
                      {format(day, 'd')}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Add task on ${iso}`}
                    onClick={() => onQuickAddForDate(iso)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5 flex-1">
                  {dayTasks.map((t) => {
                    const cat = categoryMap.get(t.categoryId);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        draggable={!t.locked}
                        onDragStart={() => setDragTaskId(t.id)}
                        onClick={() => openMoveDialog(t)}
                        className="w-full text-left rounded-xl p-2 text-xs transition-colors hover:opacity-90 border border-slate-200/80 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-medium" style={{ color: cat?.color }}>
                            {t.title}
                          </span>
                          {t.locked && <Lock className="h-3 w-3 shrink-0 text-amber-600" />}
                        </div>
                        {t.startTime && (
                          <p className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatTimeDisplay(t.startTime)}
                          </p>
                        )}
                      </button>
                    );
                  })}
                  {dayGoals.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl px-2 py-1.5 text-[11px] font-medium bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 truncate"
                    >
                      Goal due: {g.title}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {mode === 'month' && (
        <div className="dq-card p-2 sm:p-4">
          <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="pb-2 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {d}
              </div>
            ))}
            {monthDays.map((day) => {
              const iso = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, anchorDate);
              const isToday = iso === format(new Date(), 'yyyy-MM-dd');
              const dayTasks = tasksByDate.get(iso) ?? [];
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    setAnchorDate(day);
                    setMode('day');
                  }}
                  aria-label={`${format(day, 'EEEE, MMMM d')}, ${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}`}
                  className={`min-h-10 lg:min-h-[78px] min-w-0 rounded-lg border p-1 lg:p-1.5 text-left flex flex-col gap-1 transition-colors ${
                    isToday
                      ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/25'
                      : 'border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  } ${inMonth ? '' : 'opacity-40'}`}
                >
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    {format(day, 'd')}
                  </span>
                  {dayTasks.length > 0 && <span aria-hidden="true" className="text-xs leading-none text-teal-700 dark:text-teal-300 lg:hidden">{dayTasks.length}</span>}
                  {dayTasks.slice(0, 2).map((t) => (
                    <span
                      key={t.id}
                      className="hidden max-w-full truncate rounded px-1 py-0.5 text-xs font-medium text-white lg:block"
                      style={{ backgroundColor: categoryMap.get(t.categoryId)?.color || '#0F766E' }}
                    >
                      {t.title}
                    </span>
                  ))}
                  {dayTasks.length > 2 && (
                    <span className="hidden text-xs text-slate-500 tabular-nums lg:block">+{dayTasks.length - 2} more</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Touch-friendly reschedule modal */}
      {movingTask && (
        <DialogSheet open onClose={() => setMovingTask(null)} label="Move task" className="max-w-sm p-5 sm:p-6">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Reschedule
              </h3>
              <button
                type="button"
                aria-label="Close reschedule dialog"
                onClick={() => setMovingTask(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{movingTask.title}</p>

            <form onSubmit={handleConfirmMove} className="mt-4 space-y-3">
              <div>
                <label htmlFor="move-date" className="block text-xs font-medium text-slate-500 mb-1">Date</label>
                <input
                  id="move-date"
                  type="date"
                  value={moveDate}
                  onChange={(e) => setMoveDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="move-time" className="block text-xs font-medium text-slate-500 mb-1">Start time (optional)</label>
                <input
                  id="move-time"
                  type="time"
                  value={moveTime}
                  onChange={(e) => setMoveTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = movingTask;
                    setMovingTask(null);
                    onEditTask(target);
                  }}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Full edit
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMovingTask(null)}
                    className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    Move
                  </button>
                </div>
              </div>
            </form>
        </DialogSheet>
      )}
    </div>
  );
};
