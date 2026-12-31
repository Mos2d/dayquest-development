import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { FOCUS_PRESETS } from '../lib/constants';
import { getTodayIso } from '../data/seedData';
import type { ActiveTimerState, FocusSession, Task } from '../types/dayquest';

interface Props {
  open: boolean;
  onClose: () => void;
  timer: ActiveTimerState;
  tasks: Task[];
  sessions: FocusSession[];
  onUpdateTimer: (patch: Partial<ActiveTimerState>) => void;
  onCompleteSession: (focusMinutes: number, breakMinutes: number, taskId?: string) => void;
}

export const FocusModal: React.FC<Props> = ({
  open,
  onClose,
  timer,
  tasks,
  sessions,
  onUpdateTimer,
  onCompleteSession,
}) => {
  const [remainingSeconds, setRemainingSeconds] = useState(timer.remainingSecondsWhenPaused);
  const [showCustom, setShowCustom] = useState(false);

  const phaseTotalSeconds = useMemo(() => {
    if (timer.phase === 'focus') return timer.focusMinutes * 60;
    if (timer.phase === 'short_break') return timer.shortBreakMinutes * 60;
    return timer.longBreakMinutes * 60;
  }, [timer.focusMinutes, timer.longBreakMinutes, timer.phase, timer.shortBreakMinutes]);

  // Persistent timestamp tick — accurate even if user reloads or switches tabs
  useEffect(() => {
    const computeLeft = () => {
      if (timer.running && timer.targetEndTimestamp) {
        return Math.max(0, Math.round((timer.targetEndTimestamp - Date.now()) / 1000));
      }
      return timer.remainingSecondsWhenPaused;
    };

    setRemainingSeconds(computeLeft());
    if (!timer.running) return;

    const id = window.setInterval(() => {
      const left = computeLeft();
      setRemainingSeconds(left);
      if (left <= 0) {
        window.clearInterval(id);
        if (timer.phase === 'focus') {
          onCompleteSession(timer.focusMinutes, timer.shortBreakMinutes, timer.selectedTaskId || undefined);
          const nextCycle = timer.completedSessionsInCycle + 1;
          const goLong = nextCycle % timer.sessionsBeforeLongBreak === 0;
          const nextPhase = goLong ? 'long_break' : 'short_break';
          const nextSecs = (goLong ? timer.longBreakMinutes : timer.shortBreakMinutes) * 60;
          onUpdateTimer({
            phase: nextPhase,
            completedSessionsInCycle: nextCycle,
            running: timer.autoTransition,
            targetEndTimestamp: timer.autoTransition ? Date.now() + nextSecs * 1000 : null,
            remainingSecondsWhenPaused: nextSecs,
          });
        } else {
          const nextSecs = timer.focusMinutes * 60;
          onUpdateTimer({
            phase: 'focus',
            running: timer.autoTransition,
            targetEndTimestamp: timer.autoTransition ? Date.now() + nextSecs * 1000 : null,
            remainingSecondsWhenPaused: nextSecs,
          });
        }
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [onCompleteSession, onUpdateTimer, timer]);

  const today = getTodayIso();
  const focusToday = useMemo(
    () => sessions.filter((s) => s.completedAt.slice(0, 10) === today).reduce((a, s) => a + s.focusMinutes, 0),
    [sessions, today]
  );
  const focusTotal = useMemo(
    () => sessions.reduce((a, s) => a + s.focusMinutes, 0),
    [sessions]
  );

  if (!open) return null;

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, 1 - remainingSeconds / Math.max(1, phaseTotalSeconds)));

  const radius = 104;
  const circ = 2 * Math.PI * radius;
  const strokeDashoffset = circ * (1 - progress);

  const toggleRun = () => {
    if (timer.running) {
      onUpdateTimer({
        running: false,
        targetEndTimestamp: null,
        remainingSecondsWhenPaused: remainingSeconds,
      });
    } else {
      onUpdateTimer({
        running: true,
        targetEndTimestamp: Date.now() + remainingSeconds * 1000,
      });
    }
  };

  const resetTimer = () => {
    onUpdateTimer({
      running: false,
      targetEndTimestamp: null,
      remainingSecondsWhenPaused: phaseTotalSeconds,
    });
  };

  const skipPhase = () => {
    const nextPhase = timer.phase === 'focus' ? 'short_break' : 'focus';
    const nextSecs = (nextPhase === 'focus' ? timer.focusMinutes : timer.shortBreakMinutes) * 60;
    onUpdateTimer({
      phase: nextPhase,
      running: false,
      targetEndTimestamp: null,
      remainingSecondsWhenPaused: nextSecs,
    });
  };

  const applyPreset = (focus: number, brk: number) => {
    onUpdateTimer({
      phase: 'focus',
      focusMinutes: focus,
      shortBreakMinutes: brk,
      running: false,
      targetEndTimestamp: null,
      remainingSecondsWhenPaused: focus * 60,
    });
  };

  const activeTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'archived');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Focus timer"
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              {timer.phase === 'focus' ? 'Focus session' : timer.phase === 'short_break' ? 'Short break' : 'Long break'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {focusToday} min today · {focusTotal} min total
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={timer.soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
              onClick={() => onUpdateTimer({ soundEnabled: !timer.soundEnabled })}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {timer.soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              aria-label="Close focus timer"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Preset buttons */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {FOCUS_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.focus, p.break)}
              className={`min-h-[36px] rounded-xl px-3 text-xs font-medium transition-colors ${
                timer.focusMinutes === p.focus && timer.shortBreakMinutes === p.break
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowCustom((v) => !v)}
            className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Custom
          </button>
        </div>

        {showCustom && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
            <label>
              Focus (m)
              <input
                type="number"
                min={1}
                max={180}
                value={timer.focusMinutes}
                onChange={(e) => applyPreset(Math.max(1, Number(e.target.value)), timer.shortBreakMinutes)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 tabular-nums"
              />
            </label>
            <label>
              Break (m)
              <input
                type="number"
                min={1}
                max={60}
                value={timer.shortBreakMinutes}
                onChange={(e) => onUpdateTimer({ shortBreakMinutes: Math.max(1, Number(e.target.value)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 tabular-nums"
              />
            </label>
            <label>
              Long (m)
              <input
                type="number"
                min={5}
                max={60}
                value={timer.longBreakMinutes}
                onChange={(e) => onUpdateTimer({ longBreakMinutes: Math.max(5, Number(e.target.value)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 tabular-nums"
              />
            </label>
          </div>
        )}

        {/* Circular SVG countdown */}
        <div className="relative mx-auto flex h-60 w-60 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              className="text-slate-100 dark:text-slate-800"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={timer.phase === 'focus' ? '#0F766E' : '#B45309'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
              {formatted}
            </span>
            <span className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              {timer.running ? 'In progress' : 'Ready'}
            </span>
          </div>
        </div>

        {/* Linked task selector */}
        <div>
          <label htmlFor="focus-task-select" className="block text-xs font-medium text-slate-500 mb-1">
            Focusing on (optional)
          </label>
          <select
            id="focus-task-select"
            value={timer.selectedTaskId}
            onChange={(e) => onUpdateTimer({ selectedTaskId: e.target.value })}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
          >
            <option value="">Free focus session</option>
            {activeTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            aria-label="Restart timer"
            onClick={resetTimer}
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggleRun}
            className="flex h-14 min-w-[140px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-6 text-base font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            {timer.running ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            <span>{timer.running ? 'Pause' : 'Start'}</span>
          </button>
          <button
            type="button"
            aria-label="Skip to next phase"
            onClick={skipPhase}
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>

        <label className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={timer.autoTransition}
            onChange={(e) => onUpdateTimer({ autoTransition: e.target.checked })}
            className="h-4 w-4 accent-teal-700"
          />
          <span>Automatically transition between focus and break</span>
        </label>

        {/* Recent history */}
        {sessions.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Recent sessions</p>
            <ul className="space-y-1.5 text-xs">
              {sessions.slice(0, 4).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span className="truncate">{s.taskTitle || 'Focus session'}</span>
                  <span className="font-mono tabular-nums shrink-0 text-slate-500">
                    {s.focusMinutes}m · +{s.xpEarned} Points
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
