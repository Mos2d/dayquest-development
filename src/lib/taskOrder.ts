import type { Task, TaskPriority } from '../types/dayquest';

export function readOrder(key: string, date: string) {
  let ids: string[] = [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved?.date === date && saved.key === key && Array.isArray(saved.ids)) {
      ids = saved.ids.filter((id: unknown) => typeof id === 'string');
    }
  } catch { /* Storage may be disabled. */ }
  return { key, date, ids };
}

const rank: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export function sortAnytime(active: Task[], mode: 'custom' | 'priority' | 'title', ids: string[]) {
  const positions = new Map(ids.map((id, index) => [id, index]));
  return active.filter(t => !t.startTime).sort((a, b) => {
    if (mode === 'priority') return rank[a.priority] - rank[b.priority];
    if (mode === 'title') return a.title.localeCompare(b.title);
    return (positions.get(a.id) ?? ids.length) - (positions.get(b.id) ?? ids.length);
  });
}
