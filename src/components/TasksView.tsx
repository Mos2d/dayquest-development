import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Filter,
  Minus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Category, Task, TaskPriority } from '../types/dayquest';
import { formatTimeDisplay } from '../lib/logic';

interface Props {
  tasks: Task[];
  categories: Category[];
  onToggleTask: (id: string) => void;
  onUpdateProgress: (id: string, amount: number) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onEditTask: (task: Task) => void;
  onDuplicateTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onQuickAdd: () => void;
  onAddCategory: (name: string, color: string) => void;
}

type TaskTab = 'all' | 'inbox' | 'recurring' | 'done';

const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const CUSTOM_COLORS = ['#0F766E', '#2563EB', '#7C3AED', '#DB2777', '#B45309', '#DC2626', '#059669'];

export const TasksView: React.FC<Props> = ({
  tasks,
  categories,
  onToggleTask,
  onUpdateProgress,
  onToggleSubtask,
  onEditTask,
  onDuplicateTask,
  onDeleteTask,
  onQuickAdd,
  onAddCategory,
}) => {
  const [tab, setTab] = useState<TaskTab>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'priority' | 'date' | 'xp'>('priority');
  const [filterCat, setFilterCat] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [showCatForm, setShowCatForm] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CUSTOM_COLORS[0]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const counts = useMemo(
    () => ({
      all: tasks.filter((t) => t.status !== 'done' && t.status !== 'archived').length,
      inbox: tasks.filter((t) => t.isInbox && t.status !== 'done').length,
      recurring: tasks.filter((t) => t.recurrence !== 'none' && t.status !== 'done').length,
      done: tasks.filter((t) => t.status === 'done').length,
    }),
    [tasks]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (tab === 'all' && (t.status === 'done' || t.status === 'archived')) return false;
        if (tab === 'inbox' && (!t.isInbox || t.status === 'done')) return false;
        if (tab === 'recurring' && (t.recurrence === 'none' || t.status === 'done')) return false;
        if (tab === 'done' && t.status !== 'done') return false;
        if (filterCat !== 'all' && t.categoryId !== filterCat) return false;
        if (q && !t.title.toLowerCase().includes(q) && !(t.notes || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (sortBy === 'date') return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
        return b.xpValue - a.xpValue;
      });
  }, [filterCat, search, sortBy, tab, tasks]);

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    onAddCategory(trimmed, newCatColor);
    setNewCatName('');
    setShowCatForm(false);
  };

  return (
    <div className="space-y-5 animate-dq-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Tasks
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {counts.all} active · {counts.inbox} in inbox · {counts.done} completed
          </p>
        </div>
        <button
          type="button"
          onClick={onQuickAdd}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>New task</span>
        </button>
      </div>

      {/* Segmented tabs + search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div role="tablist" aria-label="Task views" className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 overflow-x-auto">
          {([
            ['all', `All (${counts.all})`],
            ['inbox', `Inbox (${counts.inbox})`],
            ['recurring', `Recurring (${counts.recurring})`],
            ['done', `Done (${counts.done})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === key
                  ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks…"
              aria-label="Search tasks"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors whitespace-nowrap ${
              showFilters || filterCat !== 'all'
                ? 'border-teal-600 bg-teal-50 dark:bg-teal-900/25 text-teal-800 dark:text-teal-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300'
            }`}
          >
            <Filter className="h-4 w-4" />
            <span className="hidden sm:inline">Filter</span>
          </button>
        </div>
      </div>

      {/* Optional filters panel */}
      {showFilters && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-slate-500 flex items-center gap-2">
              <span>Category</span>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-500 flex items-center gap-2">
              <span>Sort</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'priority' | 'date' | 'xp')}
                className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="priority">Priority</option>
                <option value="date">Due date</option>
                <option value="xp">Points value</option>
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={() => setShowCatForm((v) => !v)}
            className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline self-start sm:self-auto"
          >
            + Custom category
          </button>
        </div>
      )}

      {showCatForm && (
        <form onSubmit={handleCreateCategory} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Category name (e.g., Hobbies)"
            maxLength={30}
            className="flex-1 min-w-[180px] min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
          />
          <div className="flex items-center gap-1.5">
            {CUSTOM_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => setNewCatColor(hex)}
                className={`h-7 w-7 rounded-lg ${newCatColor === hex ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white' : ''}`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
          >
            Save
          </button>
        </form>
      )}

      {/* Task list */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No tasks match this view.
          </p>
          <button
            type="button"
            onClick={onQuickAdd}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add a task</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((task) => {
            const cat = categoryMap.get(task.categoryId);
            const done = task.status === 'done';
            const hasProg = Boolean(task.targetAmount && task.targetAmount > 0);
            const pct = hasProg ? Math.min(100, Math.round(((task.currentAmount || 0) / task.targetAmount!) * 100)) : 0;

            return (
              <div
                key={task.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 space-y-3"
              >
                <div className="flex items-start gap-3">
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

                  <button type="button" onClick={() => onEditTask(task)} className="flex-1 min-w-0 text-left">
                    <p className={`text-sm font-semibold leading-snug ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                      {task.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {cat && <span style={{ color: cat.color }}>{cat.name}</span>}
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{task.priority}</span>
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[11px]">{task.dueDate}</span>
                        </>
                      )}
                      {task.startTime && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[11px]">{formatTimeDisplay(task.startTime)}</span>
                        </>
                      )}
                      {task.recurrence !== 'none' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{task.recurrence}</span>
                        </>
                      )}
                      {!task.isPrivateReligious && task.xpValue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium tabular-nums text-amber-700 dark:text-amber-400">
                            {task.xpValue} Points
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Duplicate "${task.title}"`}
                      onClick={() => onDuplicateTask(task.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      title="Duplicate"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete "${task.title}"`}
                      onClick={() => onDeleteTask(task.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20 dark:hover:text-rose-400"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {hasProg && (
                  <div className="pl-9 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[120px] h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {task.currentAmount || 0} / {task.targetAmount} {task.unit || ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Decrease progress for "${task.title}"`}
                        onClick={() => onUpdateProgress(task.id, (task.currentAmount || 0) - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Increase progress for "${task.title}"`}
                        onClick={() => onUpdateProgress(task.id, (task.currentAmount || 0) + (task.unit === 'minutes' ? 15 : 1))}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {task.subtasks.length > 0 && (
                  <ul className="pl-9 space-y-1.5">
                    {task.subtasks.map((st) => (
                      <li key={st.id}>
                        <button
                          type="button"
                          onClick={() => onToggleSubtask(task.id, st.id)}
                          className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              st.done ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {st.done && <Check className="h-3 w-3" />}
                          </span>
                          <span className={st.done ? 'line-through text-slate-400' : ''}>{st.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
