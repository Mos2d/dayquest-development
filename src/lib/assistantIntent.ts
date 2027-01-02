export const assistantCapabilities = {
  task: ['create', 'modify', 'delete'],
  list: ['create'],
  note: [],
  goal: [],
  habit: [],
  family: [],
} as const;

export const assistantEntities = Object.keys(assistantCapabilities);
export const assistantOperations = ['create', 'modify', 'delete'] as const;

export function canAssistantAct(entity: unknown, operation: unknown): boolean {
  if (typeof entity !== 'string' || !Object.hasOwn(assistantCapabilities, entity)) return false;
  const supported: readonly string[] = assistantCapabilities[entity as keyof typeof assistantCapabilities];
  return typeof operation === 'string' && supported.includes(operation);
}

export const unsupportedActionReply =
  'I can’t make that change yet. Use the relevant DayQuest screen to make it yourself.';

export function classifyLocalRequest(text: string): 'create_task' | 'unsupported' | 'task_query' | 'chat' {
  const request = text.trim().replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+|i (?:want|need) (?:you )?to\s+)?(?:please\s+)?/i, '');
  if (/^(?:what(?:'s| is| are| do i have)|(?:show|list|tell) me|do i have|how many)\b/i.test(request)) {
    return /\b(?:tasks?|scheduled|today|tomorrow|due)\b/i.test(request) || /^what do i have[?!.\s]*$/i.test(request)
      ? 'task_query' : 'chat';
  }
  if (/^(?:edit|modify|update|delete|remove|rename|move|reschedule|complete|change|postpone|mark|cancel)\b/i.test(request)
      || /^(?:create|add|make)\s+(?:(?:a|an|new|shopping|grocery|personal|shared|family)\s+)*(?:list|note|goal|habit|challenge|activity)\b/i.test(request)
      || /^(?:make|set|schedule|add)\s+(?:the|my|our|this|that)\b.{0,100}\b(?:tasks?|lists?|notes?|goals?|habits?)\b/i.test(request)
      || /^(?:make|set|schedule)\s+it\b/i.test(request)
      || /\b(?:make|set)\s+.{1,80}\s+task\b.*\binstead\b/i.test(request)) {
    return 'unsupported';
  }
  if (/^(?:create|add|make)\s+(?:(?:an?|new|personal|shared|family)\s+)*(?:task|to-do|todo|study session)\b/i.test(request)
      || /^remind\s+me\s+to\b/i.test(request)
      || (/^i (?:want|need) to\s+/i.test(text.trim()) && /\s(?:can|could) you (?:make|create) (?:a )?task\b/i.test(text))
      || (/^i want to (?:make|buy|call|study|read|finish|review)\b/i.test(text.trim()) && request !== text.trim())) {
    return 'create_task';
  }
  return 'chat';
}
