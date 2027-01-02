import React, { useEffect, useState } from 'react';
import { ChevronDown, Plus, Trash2, X } from 'lucide-react';
import { nextMinute } from './DayPlanner';
import { buildRulesBasedPlan, suggestTaskXp } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import type { UserPreferences, Category, Goal, RecurrenceType, Subtask, Task, TaskPriority } from '../types/dayquest';
import { makeSafeId } from '../lib/firebase';

interface Props {
  tasks: Task[];
  preferences: UserPreferences;
  open: boolean;
  onClose: () => void;
  editingTask: Task | null;
  categories: Category[];
  goals: Goal[];
  defaultDate?: string;
  defaultVisibility?: 'private' | 'family';
  onSave: (data: Omit<Task, 'id' | 'ownerId' | 'xpAwarded' | 'createdAt' | 'updatedAt'>, editingId?: string) => void;
  onDelete?: (id: string) => void;
}

export const TaskModal: React.FC<Props> = ({
  tasks, preferences,
  open,
  onClose,
  editingTask,
  categories,
  goals,
  defaultDate,
  defaultVisibility = 'private',
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('personal');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(defaultDate ?? getTodayIso());
  const [mode, setMode] = useState("Anytime");
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number | ''>(30);
  const [xpValue, setXpValue] = useState<number | ''>(30);
  const [xpTouched, setXpTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [isInbox, setIsInbox] = useState(false);
  const [isTopThree, setIsTopThree] = useState(false);
  const [isPrivateReligious, setIsPrivateReligious] = useState(false);
  const [locked, setLocked] = useState(false);
  const [visibility, setVisibility] = useState<'private' | 'family'>('private');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [goalId, setGoalId] = useState('');
  const [hasTarget, setHasTarget] = useState(false);
  const [targetAmount, setTargetAmount] = useState(10);
  const [currentAmount, setCurrentAmount] = useState(0);
  const [unit, setUnit] = useState('pages');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setCategoryId(editingTask.categoryId);
      setPriority(editingTask.priority);
      setDueDate(editingTask.dueDate);
      setStartTime(editingTask.startTime || '');
      setEndTime(editingTask.endTime || '');
      setEstimatedMinutes(editingTask.estimatedMinutes || 30);
      setXpValue(editingTask.xpValue);
      setXpTouched(true);
      setNotes(editingTask.notes || '');
      setIsInbox(editingTask.isInbox);
      setIsTopThree(Boolean(editingTask.isTopThree));
      setIsPrivateReligious(Boolean(editingTask.isPrivateReligious));
      setLocked(Boolean(editingTask.locked));
      setVisibility(editingTask.visibility || 'private');
      setRecurrence(editingTask.recurrence || 'none');
      setGoalId(editingTask.goalId || '');
      setHasTarget(Boolean(editingTask.targetAmount));
      setTargetAmount(editingTask.targetAmount || 10);
      setCurrentAmount(editingTask.currentAmount || 0);
      setUnit(editingTask.unit || 'pages');
      setSubtasks(editingTask.subtasks || []);
    } else {
      setTitle('');
      setCategoryId('personal');
      setPriority('medium');
      setDueDate(defaultDate ?? getTodayIso());
      setStartTime('');
      setEndTime('');
      setEstimatedMinutes(30);
      setXpValue(30);
      setXpTouched(false);
      setNotes('');
      setIsInbox(false);
      setIsTopThree(false);
      setIsPrivateReligious(false);
      setLocked(false);
      setVisibility(defaultVisibility);
      setRecurrence('none');
      setGoalId('');
      setHasTarget(false);
      setTargetAmount(10);
      setCurrentAmount(0);
      setUnit('pages');
      setSubtasks([]);
    }
    setNewSubtask('');
    setMode(editingTask?.startTime ? "Fixed time" : "Anytime");
    setError('');
  }, [defaultDate, defaultVisibility, editingTask, open]);

  // Default scoring is time-based: one Point per estimated minute.
  const numericEstimatedMinutes = typeof estimatedMinutes === 'number' ? estimatedMinutes : 0;
  const numericXpValue = typeof xpValue === 'number' ? xpValue : 0;
  const suggestion = suggestTaskXp({
    estimatedMinutes: numericEstimatedMinutes,
    priority,
    categoryId,
    isPrivateReligious,
    targetAmount: hasTarget ? targetAmount : undefined,
  });

  useEffect(() => {
    if (!xpTouched && open && !editingTask) {
      setXpValue(isPrivateReligious ? 0 : Math.max(0, Math.round(numericEstimatedMinutes)));
    }
  }, [suggestion.xp, xpTouched, open, editingTask]);

  React.useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previousRootOverflow = root.style.overflow;
    const previousOverflow = document.body.style.overflow;
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previousRootOverflow;
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, { id: makeSafeId('st'), title: trimmed.slice(0, 100), done: false }]);
    setNewSubtask('');
  };

  const slot = mode === 'Find a time' && !isInbox && dueDate >= getTodayIso()
    ? buildRulesBasedPlan({
        tasks: [...tasks.filter(t => t.id !== editingTask?.id && t.startTime),
          { id: 'draft', dueDate, estimatedMinutes: numericEstimatedMinutes, priority, title, status: 'todo' } as Task],
        todayDate: dueDate, earliest: dueDate === getTodayIso() ? nextMinute() : 0,
        availabilityStart: preferences.availabilityStart, availabilityEnd: preferences.availabilityEnd,
        breakMinutes: preferences.planningBreak,
      }).suggestedTasks[0] : undefined;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter a task title.');
      document.getElementById('task-title')?.focus();
      return;
    }
    if (!isInbox && mode === 'Find a time' && !slot) {
      setError('No available slot. Try another date or Anytime.');
      return;
    }
    if (!isInbox && mode === 'Fixed time' && (!dueDate || !startTime || (endTime && endTime <= startTime))) {
      setError('Choose a date and start time. End must be later than start.');
      return;
    }
    onSave(
      {
        title: trimmed.slice(0, 140),
        notes: notes.trim().slice(0, 1500),
        categoryId,
        priority,
        status: editingTask ? editingTask.status : hasTarget && currentAmount > 0 ? 'in_progress' : 'todo',
        dueDate: isInbox ? '' : dueDate,
        startTime: isInbox || mode === 'Anytime' ? '' : slot?.startTime ?? startTime,
        endTime: isInbox || mode === 'Anytime' ? '' : slot?.endTime ?? endTime,
        estimatedMinutes: Math.max(0, Math.min(1440, Number(estimatedMinutes) || 0)),
        locked: !isInbox && mode !== 'Anytime' && locked,
        xpValue: Math.max(0, Math.min(1000, Math.round(numericXpValue))),
        targetAmount: hasTarget ? Math.max(1, Number(targetAmount) || 1) : undefined,
        currentAmount: hasTarget ? Math.max(0, Math.min(Number(targetAmount) || 1, Number(currentAmount) || 0)) : undefined,
        unit: hasTarget ? unit.trim().slice(0, 30) || 'units' : undefined,
        subtasks,
        goalId: goalId || undefined,
        recurrence,
        visibility,
        isInbox,
        isTopThree,
        isPrivateReligious,
      },
      editingTask?.id
    );
    onClose();
  };

  return (
    <div className="dq-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4 overscroll-none">
      <div
        role="dialog"
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        aria-modal="true"
        aria-label={editingTask ? 'Edit task' : 'Add task'}
        className="dq-sheet w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain touch-pan-y rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] p-5 sm:p-6 shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editingTask ? 'Edit task' : 'New task'}
          </h2>
          <button
            type="button"
            aria-label="Close task dialog"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="task-title" className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              What do you need to do?
            </label>
            <input
              id="task-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              placeholder="Task title"
              maxLength={140}
              className="w-full min-h-12 bg-transparent text-xl font-semibold focus:outline-teal-600"
            />
            {error && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                id="task-date"
                type="date"
                disabled={isInbox}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          {!isInbox && <>
            <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {['Anytime','Find a time','Fixed time'].map(option =>
                <button key={option} type="button" aria-pressed={mode === option}
                  className="min-h-11 flex-1 rounded-lg text-xs font-semibold aria-pressed:bg-teal-700 aria-pressed:text-white"
                  onClick={()=>{ setMode(option); setLocked(option === 'Fixed time'); setError(''); }}>{option}</button>)}
            </div>
            {mode === 'Find a time' && <label className="flex items-center justify-between text-sm">
              How many minutes do you need?
              <input type="number" min={5} max={1440} required value={estimatedMinutes}
                onChange={e=>{ setEstimatedMinutes(e.target.value === '' ? '' : Number(e.target.value)); setError(''); }}
                className="min-h-11 w-24 rounded-xl border bg-transparent px-3"/>
            </label>}
            {mode === 'Find a time' && <p role="status" className="text-sm">{slot
              ? slot.startTime + ' – ' + slot.endTime + ' · Fits your available hours'
              : 'No free slot. Try another date or Anytime.'}</p>}
            {mode === 'Fixed time' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-start" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Start time
                  </label>
                  <input
                    id="task-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="task-end" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    End time
                  </label>
                  <input
                    id="task-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}
          </>}
          <details className="group space-y-4">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between rounded-xl bg-teal-50 px-4 text-sm font-medium text-teal-800 dark:bg-teal-900/30 dark:text-teal-200">
              {'Duration, notes & more'} · {visibility === 'family' ? 'Family' : 'Private'}
              <ChevronDown className="size-4 group-open:rotate-180" />
            </summary>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="task-category" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                id="task-category"
                value={categoryId}
                onChange={(e) => {
                  const val = e.target.value;
                  setCategoryId(val);
                  if (val === 'quran' || val === 'religion') {
                    setIsPrivateReligious(true);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {(mode !== 'Find a time' || isInbox) && <div>
              <label htmlFor="task-duration" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Minutes
              </label>
              <input
                id="task-duration"
                type="number"
                min={5}
                max={1440}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>}
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="task-xp" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Points
              </label>
              <input
                id="task-xp"
                type="number"
                min={0}
                max={1000}
                value={xpValue}
                onChange={(e) => {
                  setXpTouched(true);
                  setXpValue(e.target.value === '' ? '' : Number(e.target.value));
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">{suggestion.reason}</p>

          <div className="flex flex-wrap gap-4 pt-1 text-sm">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={isInbox} onChange={(e) => setIsInbox(e.target.checked)} className="h-4 w-4 rounded accent-teal-700" />
              <span>Save to Inbox</span>
            </label>
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isPrivateReligious}
                onChange={(e) => {
                  setIsPrivateReligious(e.target.checked);
                  if (e.target.checked) setXpValue(0);
                }}
                className="h-4 w-4 rounded accent-teal-700"
              />
              <span>Only me (no Points)</span>
            </label>
          </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-repeat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Repeat
                  </label>
                  <select
                    id="task-repeat"
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="task-goal" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Linked goal
                  </label>
                  <select
                    id="task-goal"
                    value={goalId}
                    onChange={(e) => setGoalId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    <option value="">None</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Partial completion target */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-3">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={hasTarget} onChange={(e) => setHasTarget(e.target.checked)} className="h-4 w-4 rounded accent-teal-700" />
                  <span>Measurable progress target (partial completion)</span>
                </label>
                {hasTarget && (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="prog-cur" className="block text-[11px] text-slate-500 mb-1">Done</label>
                      <input id="prog-cur" type="number" min={0} value={currentAmount} onChange={(e) => setCurrentAmount(Number(e.target.value))} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-sm tabular-nums" />
                    </div>
                    <div>
                      <label htmlFor="prog-tgt" className="block text-[11px] text-slate-500 mb-1">Target</label>
                      <input id="prog-tgt" type="number" min={1} value={targetAmount} onChange={(e) => setTargetAmount(Number(e.target.value))} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-sm tabular-nums" />
                    </div>
                    <div>
                      <label htmlFor="prog-unit" className="block text-[11px] text-slate-500 mb-1">Unit</label>
                      <input id="prog-unit" type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pages" maxLength={30} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-sm" />
                    </div>
                  </div>
                )}
              </div>

              {/* Checklist / subtasks */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Checklist steps</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubtask();
                      }
                    }}
                    placeholder="Add a step…"
                    className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  />
                  <button
                    type="button"
                    aria-label="Add checklist step"
                    onClick={handleAddSubtask}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {subtasks.length > 0 && (
                  <ul className="space-y-1.5">
                    {subtasks.map((st) => (
                      <li key={st.id} className="flex items-center justify-between gap-2 text-sm px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                        <span className="truncate">{st.title}</span>
                        <button
                          type="button"
                          aria-label={`Remove step ${st.title}`}
                          onClick={() => setSubtasks((prev) => prev.filter((x) => x.id !== st.id))}
                          className="text-slate-400 hover:text-rose-500 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label htmlFor="task-notes" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Notes
                </label>
                <textarea
                  id="task-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1500}
                  placeholder="Optional details…"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} className="h-4 w-4 rounded accent-teal-700" />
                  <span>Lock time on calendar</span>
                </label>
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={visibility === 'family'}
                    onChange={(e) => setVisibility(e.target.checked ? 'family' : 'private')}
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  <span>{visibility === 'family' ? 'Shared with family' : 'Only me'}</span>
                </label>
              </div>
          </details>

          <div className="sticky bottom-0 -mx-5 sm:-mx-6 -mb-5 sm:-mb-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur dark:border-slate-800 dark:bg-[#161B22]/95">
            {editingTask && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingTask.id);
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20"
              >
                Delete
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                {editingTask ? 'Save changes' : 'Add task'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
