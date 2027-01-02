import React, { useEffect, useRef, useState } from 'react';
import { DialogSheet } from './DialogSheet';
import { Reveal } from './Reveal';
import { ChevronDown, Plus, Trash2, X } from 'lucide-react';
import { nextMinute } from './DayPlanner';
import { buildRulesBasedPlan, suggestTaskXp } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import type { UserPreferences, Category, Goal, RecurrenceType, Subtask, Task, TaskPriority, AiTaskDraft } from '../types/dayquest';
import { makeSafeId } from '../lib/firebase';
import type { NewTask } from '../lib/assistantBatch';

interface Props {
  tasks: Task[];
  preferences: UserPreferences;
  open: boolean;
  onClose: () => void;
  editingTask: Task | null;
  scheduleTask?: boolean;
  categories: Category[];
  goals: Goal[];
  defaultDate?: string;
  defaultVisibility?: 'private' | 'family';
  aiDraft?: AiTaskDraft | null;
  review?: { position: number; total: number; value?: NewTask; back: () => void; skip: () => void };
  onSave: (data: Omit<Task, 'id' | 'ownerId' | 'xpAwarded' | 'createdAt' | 'updatedAt'>, editingId?: string) => string | void;
  onDelete?: (id: string) => void;
}

export const TaskModal: React.FC<Props> = ({
  tasks, preferences,
  open,
  onClose,
  editingTask,
  scheduleTask = false,
  categories,
  goals,
  defaultDate,
  defaultVisibility = 'private',
  onSave,
  onDelete,
  aiDraft,
  review,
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

  const details = useRef<HTMLDetailsElement>(null);

  React.useLayoutEffect(() => {
    if (!open) return;
    if (details.current) details.current.open = false;
    const initialTask = editingTask ?? review?.value;
    if (initialTask) {
      setTitle(initialTask.title);
      setCategoryId(initialTask.categoryId);
      setPriority(initialTask.priority);
      setDueDate(initialTask.dueDate);
      setStartTime(initialTask.startTime || '');
      setEndTime(initialTask.endTime || '');
      setEstimatedMinutes(initialTask.estimatedMinutes ?? 30);
      setXpValue(initialTask.xpValue);
      setXpTouched(true);
      setNotes(initialTask.notes || '');
      setIsInbox(initialTask.isInbox);
      setIsTopThree(Boolean(initialTask.isTopThree));
      setIsPrivateReligious(Boolean(initialTask.isPrivateReligious));
      setLocked(Boolean(initialTask.locked));
      setVisibility(initialTask.visibility || 'private');
      setRecurrence(initialTask.recurrence || 'none');
      setGoalId(initialTask.goalId || '');
      setHasTarget(Boolean(initialTask.targetAmount));
      setTargetAmount(initialTask.targetAmount || 10);
      setCurrentAmount(initialTask.currentAmount || 0);
      setUnit(initialTask.unit || 'pages');
      setSubtasks(initialTask.subtasks || []);
    } else {
      setTitle(aiDraft?.title || '');
      setCategoryId('personal');
      setPriority('medium');
      setDueDate(aiDraft?.dueDate ?? defaultDate ?? getTodayIso());
      setStartTime(aiDraft?.startTime || '');
      setEndTime(aiDraft?.endTime || '');
      setEstimatedMinutes(aiDraft?.estimatedMinutes ?? 30);
      setXpValue(30);
      setXpTouched(false);
      setNotes('');
      setIsInbox(false);
      setIsTopThree(false);
      setIsPrivateReligious(false);
      setLocked(false);
      setVisibility(aiDraft?.visibility ?? defaultVisibility);
      setRecurrence('none');
      setGoalId('');
      setHasTarget(false);
      setTargetAmount(10);
      setCurrentAmount(0);
      setUnit('pages');
      setSubtasks([]);
    }
    setNewSubtask('');
    setMode((initialTask ? initialTask.startTime : aiDraft?.startTime) ? 'Fixed time' : scheduleTask ? 'Find a time' : 'Anytime');
    setError('');
  }, [aiDraft, defaultDate, defaultVisibility, editingTask, open, review?.value, scheduleTask]);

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
    const saveError = onSave(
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
      review ? undefined : editingTask?.id
    );
    if (saveError) {
      setError(saveError);
      return;
    }
    if (!review) onClose();
  };

  return (
    <DialogSheet open={open} onClose={onClose} label={editingTask && !review ? 'Edit task' : 'Add task'} className="dq-task-sheet max-w-lg">
      <form onSubmit={handleSubmit} className="dq-task-form">
        <div className="px-5 pt-4 pb-3 sm:px-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            {review && <p className="text-xs text-slate-500">Change {review.position} of {review.total}</p>}
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              {editingTask && !review ? 'Edit task' : 'New task'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close task dialog"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        </div>
        <div className="dq-task-form-body space-y-4 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="task-title" className="dq-field-label mb-1">
              What do you need to do?
            </label>
            <input
              id="task-title"
              type="text"
              data-initial-focus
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

          <div className="min-w-0">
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
          </div>
          {!isInbox && <div>
            {scheduleTask && <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">Find an opening automatically, or choose Fixed time to enter a start time yourself.</p>}
            <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {['Anytime', 'Find a time', 'Fixed time'].map(option =>
                <button key={option} type="button" aria-pressed={mode === option}
                  className="min-h-11 flex-1 rounded-lg text-xs font-semibold aria-pressed:bg-teal-700 aria-pressed:text-white"
                  onClick={()=>{ setMode(option); setLocked(option === 'Fixed time'); setError(''); }}>{option}</button>)}
            </div>
            <Reveal open={mode === 'Find a time'}>
              <fieldset disabled={mode !== 'Find a time'} className="space-y-2 px-1 pt-3 pb-1">
              <label className="flex items-center justify-between gap-2 text-sm">
              How many minutes do you need?
              <input type="number" min={5} max={1440} required value={estimatedMinutes}
                onChange={e=>{ setEstimatedMinutes(e.target.value === '' ? '' : Number(e.target.value)); setError(''); }}
                className="min-h-11 w-24 rounded-xl border bg-transparent px-3"/>
            </label>
            <p role="status" className="text-sm">{slot
              ? slot.startTime + ' – ' + slot.endTime + ' · Fits your available hours'
              : 'No free slot. Try another date or Anytime.'}</p>
              </fieldset>
            </Reveal>
            <Reveal open={mode === 'Fixed time'}>
              <fieldset disabled={mode !== 'Fixed time'} className="grid grid-cols-2 gap-3 px-1 pt-3 pb-1">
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
              </fieldset>
            </Reveal>
          </div>}
          <details ref={details} className="group space-y-4">
            <summary className="dq-button-secondary flex min-h-11 cursor-pointer items-center justify-between rounded-xl border px-4 text-sm font-semibold">
              Task details · {visibility === 'family' ? 'Family' : 'Private'}
              <ChevronDown className="size-4" aria-hidden="true" />
            </summary>
          <div className="grid grid-cols-2 items-start gap-3">
            <label className="dq-field-label">Priority
              <select className="dq-field" value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            <div>
              <label htmlFor="task-category" className="dq-field-label mb-1">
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
            <div>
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
                  <input type="checkbox" checked={hasTarget} onChange={(e) => setHasTarget(e.target.checked)} aria-controls="task-progress-fields" />
                  <span>Measurable progress target (partial completion)</span>
                </label>
                <Reveal open={hasTarget} id="task-progress-fields">
                  <fieldset disabled={!hasTarget} className="grid grid-cols-3 gap-2 p-1">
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
                  </fieldset>
                </Reveal>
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
                  <span>Shared with family</span>
                </label>
              </div>
          </details>
        </div>

          <div className="dq-task-form-footer flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 pt-3 dark:border-slate-800 sm:px-6">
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
            <div className="flex flex-wrap items-center gap-2.5">
              {review && <>
                <button type="button" onClick={review.back} disabled={review.position === 1} className="dq-button-secondary min-h-11 rounded-xl px-3 disabled:opacity-50">Back</button>
                <button type="button" onClick={review.skip} className="dq-button-secondary min-h-11 rounded-xl px-3">Skip</button>
              </>}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dq-button-primary min-h-11 rounded-xl px-5 text-sm font-semibold text-white"
              >
                {review ? 'Next' : editingTask ? 'Save changes' : 'Add task'}
              </button>
            </div>
          </div>
        </form>
    </DialogSheet>
  );
};
