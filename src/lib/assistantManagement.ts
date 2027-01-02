import { parseAiTaskDraft } from './aiTaskDraft';
import { validateAssistantBatch } from './assistantBatch';
import type { Task } from '../types/dayquest';

export type ManagementRequest =
  | { kind: 'create_list'; title: string }
  | { kind: 'delete_task'; target: string; targetDate?: string }
  | { kind: 'modify_task'; target: string; targetDate?: string; title?: string; dueDate?: string; startTime?: string };

const unquote = (value: string) => value.trim().replace(/^["“](.*)["”]$/, '$1').trim();
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const clock = String.raw`\d{1,2}(?::\d{2})?(?:\s*(?:am|pm))?`;
const relativeTiming = new RegExp('^(?:(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\\s+at\\s+' + clock + ')?|at\\s+' + clock + ')$', 'i');
const explicitTiming = new RegExp('^(\\d{4}-\\d{2}-\\d{2})(?:\\s+(at\\s+' + clock + '))?$', 'i');

function titleTokens(title: string): string[] {
  return (title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(word => {
    if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
    return word;
  });
}

function matchesTitleWords(needle: string[], title: string): boolean {
  let position = 0;
  for (const word of titleTokens(title)) {
    if (word === needle[position]) position++;
  }
  return position === needle.length;
}

function shiftedEndTime(task: Task, nextStart: string | undefined): string | undefined {
  if (!nextStart || !task.startTime || !task.endTime) return task.endTime;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const end = minutes(nextStart) + minutes(task.endTime) - minutes(task.startTime);
  if (end >= 1440) return '';
  return [Math.floor(end / 60), end % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function parseManagementRequest(text: string, today: string): ManagementRequest | undefined {
  const input = text.trim().replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?/i, '').replace(/[?!]+$/, '');
  const genericList = input.match(/^(?:create|add|make) (?:a )?(?:new )?(?:personal )?(?:(grocery|shopping) )?list$/i);
  if (genericList) {
    const type = genericList[1];
    return { kind: 'create_list', title: type ? type[0].toUpperCase() + type.slice(1).toLowerCase() + ' list' : '' };
  }
  const list = input.match(/^(?:create|add|make) (?:a )?(?:new )?(?:personal )?list(?: (?:called|named|for))?[: ]+(.+)$/i);
  if (list && !/^with\b/i.test(list[1])) return { kind: 'create_list', title: unquote(list[1]) };
  const remove = input.match(/^(?:delete|remove) (?:the )?task(?: (?:called|named))? (.+)$/i)
    ?? input.match(/^(?:delete|remove) (?:the )?(.+?) task$/i);
  const edit = input.match(/^(?:edit|modify|update) (?:the )?task(?: (?:called|named))? (.+)$/i)
    ?? input.match(/^(?:edit|modify|update) (?:the )?(.+?) task$/i);
  const rename = input.match(/^rename (?:the )?task (.+?) to (.+)$/i);
  const move = input.match(/^(?:move|reschedule|postpone)\s+(?:the\s+)?(?:task\s+)?(.+?)(?:\s+task)?\s+to\s+(.+)$/i);
  const indirect = input.match(/^make (?:the )?(.+?) task tomorrow be on the day after it instead$/i);
  if (indirect) {
    const date = new Date(today + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + 1);
    const targetDate = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 1);
    return { kind: 'modify_task', target: unquote(indirect[1]), targetDate, dueDate: date.toISOString().slice(0, 10) };
  }
  const match = remove ?? edit ?? rename ?? move;
  if (!match) return;
  const targetDate = match[1].match(/\s+on\s+(\d{4}-\d{2}-\d{2})$/i);
  const target = unquote(targetDate ? match[1].slice(0, targetDate.index) : match[1]);
  const reference = { target, targetDate: targetDate?.[1] };
  if (remove) return { kind: 'delete_task', ...reference };
  if (rename) return { kind: 'modify_task', ...reference, title: unquote(rename[2]) };
  if (!move) return { kind: 'modify_task', ...reference };
  const timing = move[2].trim()
    .replace(/\s+(?:early|late)(?=\s+at\b)/i, '')
    .replace(/\bat\s+(?:like|around|about)\s+(?=\d)/i, 'at ');
  const explicit = timing.match(explicitTiming);
  if (!relativeTiming.test(timing) && !explicit) return;
  const timeText = explicit ? explicit[2] ?? '' : timing;
  const parsed = parseAiTaskDraft('Create a task to review ' + timeText, today);
  if (/\bat\b/i.test(timeText) && !parsed?.startTime) return;
  return { kind: 'modify_task', ...reference, dueDate: explicit?.[1] ?? parsed?.dueDate, startTime: parsed?.startTime };
}

export function readManagementAction(raw: unknown): ManagementRequest | undefined {
  const data = raw as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return;
  if (data.entity === 'list' && data.operation === 'create' && typeof data.title === 'string') {
    return { kind: 'create_list', title: data.title };
  }
  if (data.entity !== 'task' || typeof data.target !== 'string'
      || ['targetDate', 'title', 'dueDate', 'startTime'].some(key => data[key] !== undefined && typeof data[key] !== 'string')) return;
  const target = data.target;
  const targetDate = data.targetDate as string | undefined;
  if (data.operation === 'delete') return { kind: 'delete_task', target, targetDate };
  if (data.operation === 'modify') {
    return { kind: 'modify_task', target, targetDate, title: data.title as string | undefined,
      dueDate: data.dueDate as string | undefined, startTime: data.startTime as string | undefined };
  }
}

export function resolveManagementTask(request: Exclude<ManagementRequest, { kind: 'create_list' }>, tasks: Task[], owner: string, today: string) {
  const target = request.target.trim().toLowerCase();
  if (!target || target.length > 140 || (request.targetDate && !datePattern.test(request.targetDate))) {
    return { error: 'Please give me the task title and, if needed, its date as YYYY-MM-DD.' } as const;
  }
  const available = tasks.filter(task => task.ownerId === owner && task.visibility === 'private' && !task.isPrivateReligious
    && task.status !== 'archived' && (!request.targetDate || task.dueDate === request.targetDate));
  let matches = available.filter(task => task.title.trim().toLowerCase() === target);
  // A shorthand match is only a scheduling suggestion, never a deletion or rename.
  if (!matches.length && request.kind === 'modify_task' && !request.title && (request.dueDate || request.startTime)) {
    const tokens = titleTokens(target);
    if (tokens.some(token => token.length >= 4)) {
      matches = available.filter(task => matchesTitleWords(tokens, task.title));
    }
  }
  if (matches.length !== 1) {
    const dates = [...new Set(matches.map(task => task.dueDate).filter(Boolean))].slice(0, 5);
    const hint = dates.length > 1 ? ' Include the current date (' + dates.join(', ') + ') after the task title.' : '';
    return { error: matches.length ? 'More than one private task matches. Use the exact title.' + hint
      : 'I couldn’t find a matching private task. Use its exact title, or open it from Tasks.' } as const;
  }
  const targetTask = matches[0];
  if (request.kind === 'delete_task') return { targetTask, draft: targetTask } as const;
  const proposed = { ...targetTask,
    title: request.title ?? targetTask.title,
    dueDate: request.dueDate ?? targetTask.dueDate,
    startTime: request.startTime ?? targetTask.startTime,
    endTime: shiftedEndTime(targetTask, request.startTime),
    isInbox: request.dueDate ? false : targetTask.isInbox,
  };
  const checked = validateAssistantBatch([proposed], today);
  if ('question' in checked) return { error: checked.question } as const;
  return { targetTask, draft: proposed } as const;
}
