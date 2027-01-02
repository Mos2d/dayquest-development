import type { AiTaskDraft } from '../types/dayquest';

export function parseAiTaskDraft(text: string, today: string, now = new Date()): AiTaskDraft | null {
  const normalized = text.trim().replace(/[?.!]+$/, '');
  const looksLikeTask = /\b(task|todo|to-do)\b/i.test(normalized)
    || /^(please\s+)?(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?/i.test(normalized)
    || /^(please\s+)?i\s+want\s+to\b/i.test(normalized)
    || /^remind\s+me\s+to\b/i.test(normalized);
  if (!looksLikeTask) return null;

  const command = normalized
    .replace(/^(please\s+)?(?:can you\s+)?(?:create|add|make)\s+(?:(?:a\s+)?(?:new\s+)?(?:personal\s+|shared\s+family\s+)?task\s*)?(?:for\s+me\s+)?(?:to|about)?\s*/i, '')
    .replace(/^please\s+(?:create|add|make)\s+/i, '')
    .replace(/^i\s+want\s+to\s+/i, '')
    .replace(/^remind\s+me\s+to\s+/i, '');
  const timeMatch = normalized.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  let startTime: string | undefined;
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] || 0);
    const meridiem = timeMatch[3]?.toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  const title = command
    .replace(/\s+(?:tomorrow|today|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|for\s+\d+\s*(?:minutes?|mins?)).*$/i, '')
    .replace(/\s+(?:can you|could you)\s+(?:make|create)\s+(?:a\s+)?task.*$/i, '')
    .replace(/^a\s+/i, '')
    .trim();
  if (title.length < 2) return null;
  const minutes = normalized.match(/(\d+)\s*(?:minutes?|mins?)/i)?.[1];
  const dueDate = /tomorrow/i.test(normalized)
    ? new Date(now.getTime() + 86400000).toISOString().slice(0, 10)
    : /today/i.test(normalized) ? today : undefined;
  return {
    title: `${title.charAt(0).toUpperCase()}${title.slice(1)}`.slice(0, 140),
    dueDate,
    estimatedMinutes: minutes ? Number(minutes) : 30,
    startTime,
    visibility: /family|shared/i.test(normalized) ? 'family' : 'private',
  };
}
