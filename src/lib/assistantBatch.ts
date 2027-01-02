import type { AiTaskDraft, Task, UserPreferences } from '../types/dayquest';
import { canAssistantAct, unsupportedActionReply } from './assistantIntent.ts';

export type NewTask = Omit<Task, 'id' | 'ownerId' | 'xpAwarded' | 'createdAt' | 'updatedAt'>;
export const MAX_ASSISTANT_TASKS = 10;

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const oneChangeQuestion = 'Which change should I review first? Send one edit, deletion, or list creation separately from new tasks.';

export function draftClarification(request: string): string | undefined {
  const clauses = request.split(/\s*(?:[;\n]|\band\s+(?:then\s+)?(?=(?:create|add|make|delete|remove|edit|move|rename|reschedule)\b))\s*/i);
  const createsTask = clauses.some(clause => /^(?:please\s+)?(?:create|add|make)\s+(?:(?:a|new|private|shared|family)\s+)*task\b/i.test(clause.trim()));
  const manages = clauses.some(clause => /^(?:please\s+)?(?:(?:delete|remove|edit|move|rename|reschedule)\s+\S|(?:create|add|make)\s+(?:(?:a|new|personal)\s+)*list\b)/i.test(clause.trim()));
  if (createsTask && manages) return oneChangeQuestion;
  const invalidDate = request.match(/\b\d{4}-\d{2}-\d{2}\b/g)?.find(date => !isCalendarDate(date));
  if (invalidDate) return invalidDate + ' isn’t a valid calendar date. What date should I use instead (YYYY-MM-DD)?';
}

export function readAssistantProposal(raw: unknown) {
  const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const message = typeof data.message === 'string' ? data.message.trim().slice(0, 600) : '';
  const actions = Array.isArray(data.actions) ? data.actions : [];
  const drafts: unknown[] = [];
  const management: unknown[] = [];
  let hasUnsupported = false;
  for (const action of actions) {
    if (!canAssistantAct(action?.entity, action?.operation)) hasUnsupported = true;
    else if (action.entity === 'task' && action.operation === 'create') drafts.push(action.task);
    else management.push(action);
  }
  return {
    question: typeof data.question === 'string' && data.question.trim() ? data.question.trim().slice(0, 300)
      : management.length && (management.length !== 1 || drafts.length || hasUnsupported) ? oneChangeQuestion
      : !actions.length && /\?$/.test(message) ? message.slice(0, 300) : '',
    message,
    unsupported: hasUnsupported ? unsupportedActionReply : '',
    drafts,
    management,
  };
}

export function validateAssistantBatch(raw: unknown, today: string):
  { drafts: AiTaskDraft[]; pastDate: boolean } | { question: string } {
  if (!Array.isArray(raw) || !raw.length) return { question: 'What task would you like to create?' };
  if (raw.length > MAX_ASSISTANT_TASKS) return { question: 'Please request no more than 10 tasks at a time.' };
  const drafts: AiTaskDraft[] = [];
  for (const item of raw) {
    const { title, dueDate, startTime, endTime, estimatedMinutes, visibility } = item ?? {};
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 140) {
      return { question: 'What short title should I use for the task?' };
    }
    if (dueDate !== undefined && dueDate !== '' && !isCalendarDate(dueDate)) {
      return { question: 'What valid date should I use for “' + title + '”?' };
    }
    if ([startTime, endTime].some(time => time !== undefined && time !== ''
        && (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))
        || (endTime && (!startTime || endTime <= startTime))) {
      return { question: 'What time should I use for “' + title + '”? The end time must be after the start time.' };
    }
    if (estimatedMinutes !== undefined && (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 0 || estimatedMinutes > 1440)) {
      return { question: 'How many minutes should I set aside for “' + title + '” (0–1440)?' };
    }
    if (visibility !== undefined && visibility !== 'private' && visibility !== 'family') {
      return { question: 'Should “' + title + '” be private or shared with family?' };
    }
    drafts.push({ title: title.trim(), dueDate: dueDate || undefined, startTime: startTime || undefined,
      endTime: endTime || undefined, estimatedMinutes, visibility: visibility ?? 'private' });
  }
  return { drafts, pastDate: drafts.some(draft => draft.dueDate && draft.dueDate < today) };
}

export function assistantPermission(drafts: AiTaskDraft[], preferences: UserPreferences, hasFamily: boolean) {
  const personal = drafts.some(draft => draft.visibility !== 'family');
  const family = drafts.some(draft => draft.visibility === 'family');
  if ((personal && preferences.aiPermissions?.personalTasks === 'never')
      || (family && (!hasFamily || preferences.aiPermissions?.familyActivities === 'never'))) return 'blocked';
  return !family && preferences.aiPermissions?.personalTasks === 'automatic' ? 'automatic' : 'review';
}

export function taskFromAssistantDraft(draft: AiTaskDraft, today: string): NewTask {
  const estimatedMinutes = draft.estimatedMinutes ?? 30;
  return {
    title: draft.title, dueDate: draft.dueDate ?? today, startTime: draft.startTime ?? '', endTime: draft.endTime ?? '',
    estimatedMinutes, xpValue: estimatedMinutes, categoryId: 'personal', priority: 'medium',
    status: 'todo', subtasks: [], recurrence: 'none', visibility: draft.visibility ?? 'private', isInbox: false,
  };
}
