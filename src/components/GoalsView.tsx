import { DialogSheet } from './DialogSheet';
import React, { useMemo, useState } from 'react';
import { Check, Edit3, Minus, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { calculateHabitStreak } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import type { Category, Goal, GoalHorizon, Habit } from '../types/dayquest';

interface Props {
  goals: Goal[];
  habits: Habit[];
  categories: Category[];
  onAddGoal: (goal: Omit<Goal, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateGoalProgress: (goalId: string, nextAmount: number) => void;
  onUpdateGoal: (goalId: string, changes: Partial<Omit<Goal, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>) => void;
  onToggleMilestone: (goalId: string, milestoneId: string) => void;
  onDeleteGoal: (goalId: string) => void;
  onAddHabit: (habit: Omit<Habit, 'id' | 'ownerId' | 'todayProgress' | 'completionDates' | 'penalizedDates' | 'createdAt'>) => void;
  onIncrementHabit: (habitId: string, delta?: number) => void;
  onToggleHabitPause: (habitId: string) => void;
  onDeleteHabit: (habitId: string) => void;
}

export const GoalsView: React.FC<Props> = ({
  goals,
  habits,
  categories,
  onAddGoal,
  onUpdateGoalProgress,
  onUpdateGoal,
  onToggleMilestone,
  onDeleteGoal,
  onAddHabit,
  onIncrementHabit,
  onToggleHabitPause,
  onDeleteHabit,
}) => {
  const [subTab, setSubTab] = useState<'goals' | 'habits'>('goals');
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showHabitModal, setShowHabitModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);

  // Goal form
  const [gTitle, setGTitle] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gCat, setGCat] = useState('personal');
  const [gHorizon, setGHorizon] = useState<GoalHorizon>('monthly');
  const [gTarget, setGTarget] = useState<number | ''>('');
  const [gUnit, setGUnit] = useState('');
  const [gDeadline, setGDeadline] = useState('');
  const [gReligious, setGReligious] = useState(false);
  const [gXp, setGXp] = useState(50);

  // Habit form
  const [hTitle, setHTitle] = useState('');
  const [hCat, setHCat] = useState('personal');
  const [hTarget, setHTarget] = useState<number | ''>('');
  const [hUnit, setHUnit] = useState('');
  const [hGrace, setHGrace] = useState(1);
  const [hRequired, setHRequired] = useState(false);
  const [hPenalty, setHPenalty] = useState(0);
  const [hXp, setHXp] = useState(15);
  const [hReligious, setHReligious] = useState(false);

  const today = getTodayIso();
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const openGoalEditor = (goal?: Goal) => {
    setEditingGoal(goal ?? null);
    setGTitle(goal?.title ?? '');
    setGDesc(goal?.description ?? '');
    setGCat(goal?.categoryId ?? 'personal');
    setGHorizon(goal?.horizon ?? 'monthly');
    setGTarget(goal?.targetAmount ?? '');
    setGUnit(goal?.unit ?? '');
    setGDeadline(goal?.deadline ?? '');
    setGReligious(Boolean(goal?.isPrivateReligious));
    setGXp(goal?.xpReward ?? 0);
    setShowGoalModal(true);
  };

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gTitle.trim()) return;
    const editableFields = {
      title: gTitle.trim().slice(0, 140),
      description: gDesc.trim().slice(0, 1000),
      categoryId: gCat,
      horizon: gHorizon,
      deadline: gDeadline,
      targetAmount: Math.max(1, Number(gTarget) || 1),
      unit: gUnit.trim().slice(0, 30) || 'units',
      isPrivateReligious: gReligious,
      xpReward: gReligious ? 0 : Math.max(0, Number(gXp) || 0),
    } as const;
    if (editingGoal) {
      onUpdateGoal(editingGoal.id, editableFields);
    } else {
      onAddGoal({ ...editableFields, startDate: today, currentAmount: 0, milestones: [], status: 'active' });
    }
    setGTitle('');
    setGDesc('');
    setShowGoalModal(false);
    setEditingGoal(null);
  };

  const handleHabitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hTitle.trim()) return;
    onAddHabit({
      title: hTitle.trim().slice(0, 120),
      categoryId: hCat,
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
      dailyTarget: Math.max(1, Number(hTarget) || 1),
      unit: hUnit.trim().slice(0, 30) || 'session',
      restDays: [],
      paused: false,
      graceDays: Math.max(0, Math.min(7, Number(hGrace) || 0)),
      required: hRequired,
      missedPenaltyXp: hRequired && !hReligious ? Math.max(0, Number(hPenalty) || 0) : 0,
      xpReward: hReligious ? 0 : Math.max(0, Number(hXp) || 0),
      isPrivateReligious: hReligious,
    });
    setHTitle('');
    setShowHabitModal(false);
  };

  return (
    <div className="space-y-5 animate-dq-fade-up dq-stagger">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Goals &amp; Habits
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {goals.length} goals · {habits.filter((h) => !h.paused).length} active habits
          </p>
        </div>

        <button
          type="button"
          onClick={() => (subTab === 'goals' ? setShowGoalModal(true) : setShowHabitModal(true))}
          className="dq-button-primary min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>{subTab === 'goals' ? 'New goal' : 'New habit'}</span>
        </button>
      </div>

      <div role="tablist" aria-label="Goals and habits" className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'goals'}
          onClick={() => setSubTab('goals')}
          className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors ${
            subTab === 'goals'
              ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Personal Goals ({goals.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'habits'}
          onClick={() => setSubTab('habits')}
          className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors ${
            subTab === 'habits'
              ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Recurring Habits ({habits.length})
        </button>
      </div>

      {subTab === 'goals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.length === 0 ? (
            <div className="md:col-span-2 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              No personal goals yet. Create your first milestone-based goal.
            </div>
          ) : (
            goals.map((goal) => {
              const cat = categoryMap.get(goal.categoryId);
              const pct = goal.targetAmount > 0 ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100)) : 0;
              return (
                <article
                  key={goal.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 flex flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span style={{ color: cat?.color }}>{cat?.name || 'Personal'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="capitalize">{goal.horizon.replace('_', ' ')}</span>
                        {goal.isPrivateReligious && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Private devotional</span>
                          </>
                        )}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {goal.title}
                      </h2>
                      {goal.description && (
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          {goal.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Edit goal "${goal.title}"`}
                      onClick={() => openGoalEditor(goal)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-900/20"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label={`Delete goal "${goal.title}"`} onClick={() => onDeleteGoal(goal.id)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"><Trash2 className="h-4 w-4" /></button>
                  </div>

                  {/* Progress */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
                        {goal.currentAmount} / {goal.targetAmount} {goal.unit}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {pct}%{goal.deadline ? ` · due ${goal.deadline}` : ''}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-slate-500">
                        {goal.isPrivateReligious
                          ? 'Self-paced · no Points'
                          : goal.xpReward > 0
                            ? `${goal.xpReward} Points reward`
                            : 'Personal milestone'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Decrease progress on "${goal.title}"`}
                          onClick={() => onUpdateGoalProgress(goal.id, goal.currentAmount - 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Increase progress on "${goal.title}"`}
                          onClick={() =>
                            onUpdateGoalProgress(goal.id, goal.currentAmount + (goal.targetAmount >= 50 ? 5 : 1))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Milestones */}
                  {goal.milestones.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Milestones</p>
                      {goal.milestones.map((ms) => (
                        <button
                          key={ms.id}
                          type="button"
                          onClick={() => onToggleMilestone(goal.id, ms.id)}
                          className="w-full flex items-center justify-between gap-2 text-left text-xs py-1"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                ms.completed ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {ms.completed && <Check className="h-3 w-3" />}
                            </span>
                            <span className={`truncate ${ms.completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}>
                              {ms.title}
                            </span>
                          </span>
                          {!goal.isPrivateReligious && ms.xpReward > 0 && (
                            <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                              {ms.xpReward} Points
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {subTab === 'habits' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {habits.length === 0 ? (
            <div className="md:col-span-2 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              No recurring habits yet. Track daily routines with streaks, rest days, and grace periods.
            </div>
          ) : (
            habits.map((h) => {
              const cat = categoryMap.get(h.categoryId);
              const streak = calculateHabitStreak(h, today);
              const pct = Math.min(100, Math.round((h.todayProgress / Math.max(1, h.dailyTarget)) * 100));
              const done = h.todayProgress >= h.dailyTarget;

              return (
                <article
                  key={h.id}
                  className={`rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-4 ${
                    h.paused ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span style={{ color: cat?.color }}>{cat?.name || 'Routine'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{streak} day streak</span>
                        {h.paused && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Paused</span>
                          </>
                        )}
                      </p>
                      <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {h.title}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Grace period: {h.graceDays}d · {h.required ? 'Required' : 'Optional'}
                        {h.missedPenaltyXp > 0 ? ` · Missed penalty: -${h.missedPenaltyXp} Points` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={h.paused ? `Resume "${h.title}"` : `Pause "${h.title}"`}
                        onClick={() => onToggleHabitPause(h.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={h.paused ? 'Resume habit' : 'Pause habit (no penalty)'}
                      >
                        {h.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete habit "${h.title}"`}
                        onClick={() => onDeleteHabit(h.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        {h.todayProgress} / {h.dailyTarget} {h.unit}
                      </span>
                      <span className="text-slate-500">{pct}% today</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onIncrementHabit(h.id, -1)}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                      >
                        Undo
                      </button>
                      <button
                        type="button"
                        onClick={() => onIncrementHabit(h.id, 1)}
                        disabled={done}
                        className="min-h-[38px] px-4 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-teal-600/70"
                      >
                        {done ? 'Done for today' : '+ Log progress'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Goal creation modal */}
      <DialogSheet open={showGoalModal} onClose={() => setShowGoalModal(false)} label={editingGoal ? 'Edit goal' : 'New goal'} className="max-w-md p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold">{editingGoal ? 'Edit personal goal' : 'New personal goal'}</h2>
              <button type="button" aria-label="Close" onClick={() => setShowGoalModal(false)} className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleGoalSubmit} className="space-y-3">
              <input
                type="text"
                required
                data-initial-focus
                aria-label="Goal name"
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
                placeholder="e.g., Read 300 pages, Complete course"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              />
              <details className="space-y-3">
                <summary className="dq-field-label min-h-10 cursor-pointer content-center">Description, category & timeframe</summary>
              <textarea
                aria-label="Goal description"
                rows={2}
                value={gDesc}
                onChange={(e) => setGDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select aria-label="Goal category" value={gCat} onChange={(e) => setGCat(e.target.value)} className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select aria-label="Goal timeframe" value={gHorizon} onChange={(e) => setGHorizon(e.target.value as GoalHorizon)} className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm">
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="long_term">Long-term</option>
                </select>
              </div>
              </details>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min={1} value={gTarget} onChange={(e) => setGTarget(e.target.value === '' ? '' : Number(e.target.value))} aria-label="Target amount" placeholder="Target" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums" />
                <input type="text" value={gUnit} onChange={(e) => setGUnit(e.target.value)} aria-label="Unit" placeholder="Unit (e.g. pages)" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm" />
                <input type="number" min={0} disabled={gReligious} value={gXp} onChange={(e) => setGXp(Number(e.target.value))} aria-label="Points reward" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums disabled:opacity-50" />
              </div>
              <input type="date" value={gDeadline} onChange={(e) => setGDeadline(e.target.value)} aria-label="Deadline" className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm" />
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={gReligious} onChange={(e) => setGReligious(e.target.checked)} className="h-4 w-4 accent-teal-700" />
                <span>Only me goal (no Points or rankings)</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowGoalModal(false)} className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm">Cancel</button>
                <button type="submit" className="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800">{editingGoal ? 'Update goal' : 'Save goal'}</button>
              </div>
            </form>
      </DialogSheet>

      {/* Habit creation modal */}
      <DialogSheet open={showHabitModal} onClose={() => setShowHabitModal(false)} label="New habit" className="max-w-md p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold">New recurring habit</h2>
              <button type="button" aria-label="Close" onClick={() => setShowHabitModal(false)} className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleHabitSubmit} className="space-y-3">
              <input
                type="text"
                required
                data-initial-focus
                aria-label="Habit name"
                value={hTitle}
                onChange={(e) => setHTitle(e.target.value)}
                placeholder="e.g., Daily reading, Morning walk"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              />
              <select aria-label="Habit category" value={hCat} onChange={(e) => setHCat(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min={1} value={hTarget} onChange={(e) => setHTarget(e.target.value === '' ? '' : Number(e.target.value))} aria-label="Daily target" placeholder="Target" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums" />
                <input type="text" value={hUnit} onChange={(e) => setHUnit(e.target.value)} aria-label="Unit" placeholder="Unit (e.g. sessions)" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm" />
              </div>
              <details className="space-y-3">
                <summary className="dq-field-label min-h-10 cursor-pointer content-center">Streak rules & Points</summary>
                <label className="dq-field-label">Grace days before streak breaks
                <input type="number" min={0} max={7} value={hGrace} onChange={(e) => setHGrace(Number(e.target.value))} aria-label="Grace days" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums" />
                </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-600 dark:text-slate-400">
                  Points reward
                  <input type="number" min={0} disabled={hReligious} value={hXp} onChange={(e) => setHXp(Number(e.target.value))} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums disabled:opacity-50" />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400">
                  Missed penalty (opt)
                  <input type="number" min={0} disabled={!hRequired || hReligious} value={hPenalty} onChange={(e) => setHPenalty(Number(e.target.value))} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm tabular-nums disabled:opacity-50" />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={hRequired} onChange={(e) => setHRequired(e.target.checked)} className="h-4 w-4 accent-teal-700" />
                <span>Mark as required habit</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={hReligious} onChange={(e) => setHReligious(e.target.checked)} className="h-4 w-4 accent-teal-700" />
                <span>Only me habit (no Points or penalties)</span>
              </label>
              </details>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowHabitModal(false)} className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm">Cancel</button>
                <button type="submit" className="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800">Save habit</button>
              </div>
            </form>
      </DialogSheet>
    </div>
  );
};
