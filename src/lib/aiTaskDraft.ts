import type { AiTaskDraft } from '../types/dayquest';

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const day = '(?:' + weekdays.join('|') + ')';
const weekdaySuffix = new RegExp('\\s+(?:on\\s+)?(' + day + '(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s+)' + day + ')*)(?=\\s+(?:at|for)\\s+|$)', 'i');

export function isUnsupportedAssistantAction(text: string): boolean {
  const request = text.trim().replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+|i (?:want|need) to\s+)?(?:please\s+)?/i, '');
  return /^(?:edit|modify|update|delete|remove|rename|move|reschedule|complete)\b/i.test(request)
    || /^(?:create|add|make)\s+(?:(?:a|an|new|shopping|grocery|personal)\s+)*(?:list|note|goal|habit)\b/i.test(request);
}

export function parseAiTaskDraft(text: string, today: string): AiTaskDraft | null {
  const normalized = text.trim().replace(/[?.!]+$/, '');
  if (isUnsupportedAssistantAction(normalized)) return null;
  const looksLikeTask = /^(?:please\s+)?(?:(?:can|could) you\s+)?(?:create|add|make)\s+\S/i.test(normalized)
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
    if (minute <= 59 && (meridiem ? hour >= 1 && hour <= 12 : hour <= 23)) {
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      startTime = [hour, minute].map(value => String(value).padStart(2, '0')).join(':');
    }
  }
  const namedDays = command.match(weekdaySuffix);
  const title = command
    .replace(weekdaySuffix, '')
    .replace(/\s+(?:tomorrow|today|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|for\s+\d+\s*(?:minutes?|mins?)).*$/i, '')
    .replace(/\s+(?:can you|could you)\s+(?:make|create)\s+(?:a\s+)?task.*$/i, '')
    .replace(/^a\s+/i, '')
    .trim();
  if (title.length < 2) return null;
  const minutes = normalized.match(/(\d+)\s*(?:minutes?|mins?)/i)?.[1];
  const calendarDay = new Date(today + 'T00:00:00Z');
  const offsets = namedDays
    ? (namedDays[1].toLowerCase().match(new RegExp(day, 'g')) ?? []).map(name =>
        (weekdays.indexOf(name) - calendarDay.getUTCDay() + 7) % 7)
    : /\btomorrow\b/i.test(normalized) ? [1] : /\btoday\b/i.test(normalized) ? [0] : [];
  const dueDates = [...new Set(offsets)].sort((a, b) => a - b).map(offset => {
    const date = new Date(calendarDay);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  });
  return {
    title: `${title.charAt(0).toUpperCase()}${title.slice(1)}`.slice(0, 140),
    dueDate: dueDates[0],
    ...(dueDates.length > 1 ? { dueDates } : {}),
    estimatedMinutes: minutes ? Number(minutes) : 30,
    startTime,
    visibility: /\b(?:shared(?: family)?|family)\s+task\b/i.test(normalized) ? 'family' : 'private',
  };
}
