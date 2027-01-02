import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPreferences } from '../data/seedData';
import { assistantPermission, draftClarification, oneChangeQuestion, readAssistantProposal, taskFromAssistantDraft, validateAssistantBatch } from './assistantBatch';
import { classifyLocalRequest } from './assistantIntent';
import { parseManagementRequest, readManagementAction, resolveManagementTask } from './assistantManagement';

const today = '2027-01-02';
const draft = { title: 'Study', visibility: 'private' } as const;

test('preflight preserves impossible dates and mixed actions for clarification', () => {
  assert.match(draftClarification('Create a task to tune my imaginary piano on 2027-02-30') ?? '', /2027-02-30/);
  assert.equal(draftClarification('Delete my fictional astronomy quiz and create a task to water the pretend plants'), oneChangeQuestion);
  assert.equal(draftClarification('Create a task to delete drafts and organize notes on 2028-02-29'), undefined);
  assert.equal(draftClarification('Only create the task to water the plants.'), undefined);
  assert.equal(readAssistantProposal({ actions: [], message: 'Which date should I use?' }).question, 'Which date should I use?');
  assert.equal(readAssistantProposal({ actions: [], message: 'You have no tasks today.' }).question, '');
  assert.equal(readAssistantProposal({ actions: [
    { entity: 'task', operation: 'delete', target: 'Quiz' },
    { entity: 'task', operation: 'create', task: draft },
  ] }).question, oneChangeQuestion);
});

test('mock Gemini proposals preserve clarification and unsupported actions separately from drafts', () => {
  const mock = readAssistantProposal({ question: ' Did you mean Wednesday? ', actions: [
    { entity: 'task', operation: 'create', task: draft },
    { entity: 'list', operation: 'modify', task: draft },
    { entity: 'task', operation: 'delete', task: draft },
    { entity: 'note', operation: 'create', task: draft },
    { entity: 'unknown', operation: 'create', task: draft },
  ] });
  assert.equal(mock.question, 'Did you mean Wednesday?');
  assert.match(mock.unsupported, /can’t make that change/);
  assert.deepEqual(mock.drafts, [draft]);
  assert.equal(mock.management.length, 1);
  assert.ok('question' in validateAssistantBatch(readAssistantProposal(null).drafts, today));
});

test('management resolves exactly one owned private task and validates the proposed date', () => {
  const task = { ...taskFromAssistantDraft(draft, today), title: 'Groceries', id: 'one', ownerId: 'demo',
    dueDate: '2027-01-03', xpAwarded: 0, createdAt: '', updatedAt: '' };
  const request = parseManagementRequest('make the groceries task tomorrow be on the day after it instead', today);
  assert.equal(request?.kind, 'modify_task');
  if (request?.kind !== 'modify_task') throw new Error('Expected reschedule intent');
  const resolved = resolveManagementTask(request, [task], 'demo', today);
  assert.equal(resolved.draft?.dueDate, '2027-01-04');
  assert.equal(resolved.targetTask?.id, 'one');
  assert.ok(resolveManagementTask(request, [task, { ...task, id: 'two' }], 'demo', today).error);
  assert.ok(resolveManagementTask(request, [task], 'another-user', today).error);
  assert.ok(resolveManagementTask(request, [{ ...task, visibility: 'family' }], 'demo', today).error);
  assert.ok(resolveManagementTask(request, [{ ...task, isPrivateReligious: true }], 'demo', today).error);
  assert.ok(resolveManagementTask({ ...request, dueDate: '2027-02-30' }, [task], 'demo', today).error);
  assert.equal(readManagementAction({ entity: 'task', operation: 'delete', id: 'one' }), undefined);
  assert.equal(parseManagementRequest('Move task Groceries to tomorrow at 25:00', today), undefined);
  const casualMove = parseManagementRequest('move the grocery task to today early at like 6am', today);
  if (casualMove?.kind !== 'modify_task') throw new Error('Expected a move');
  const groceries = { ...task, title: 'Buy groceries' };
  const casualResult = resolveManagementTask(casualMove, [groceries], 'demo', today);
  assert.equal(casualResult.draft?.title, 'Buy groceries');
  assert.equal(casualResult.draft?.dueDate, today);
  assert.equal(casualResult.draft?.startTime, '06:00');
  assert.ok(resolveManagementTask(casualMove, [groceries, { ...groceries, id: 'two', title: 'Put groceries away' }], 'demo', today).error);
  assert.ok(resolveManagementTask({ kind: 'delete_task', target: 'grocery' }, [groceries], 'demo', today).error);
  assert.equal(parseManagementRequest('Move task Groceries to 2027-01-03 at 6am or 7am', today), undefined);
  assert.deepEqual(parseManagementRequest('Create a new list called “Books”', today), { kind: 'create_list', title: 'Books' });
});

test('distinguishes requests to modify existing items, create tasks, and read data', () => {
  for (const [text, intent] of [
    ['make the groceries task tomorrow be on the day after it instead', 'unsupported'],
    ['Could you make my grocery task due Friday?', 'unsupported'],
    ['I want you to delete the groceries task', 'unsupported'],
    ['Please create a shared family list', 'unsupported'],
    ['Make a note about dinner', 'unsupported'],
    ['Mark the groceries task complete', 'unsupported'],
    ['Create a task to delete old screenshots', 'create_task'],
    ['create a study session at 5pm on wednesday, thursday, and friday', 'create_task'],
    ['What do I have tomorrow?', 'task_query'],
    ['Hello there', 'chat'],
  ]) assert.equal(classifyLocalRequest(text), intent, text);
});

test('move grammar supports abbreviated titles with intervening words, without guessing between matches', () => {
  for (const [prompt, title, date, time] of [
    ['move the biology exam to today at 5am', 'Biology midterm exam', today, '05:00'],
    ['Reschedule team sync to Monday at 10:30', 'Team project sync', '2027-01-04', '10:30'],
    ['Could you postpone dental appointment to tomorrow at about 2 pm?', 'Dental follow-up appointment', '2027-01-03', '14:00'],
  ]) {
    const source = { ...taskFromAssistantDraft(draft, today), title, id: 'demo_task', ownerId: 'demo',
      startTime: '09:00', endTime: '10:00', xpAwarded: 0, createdAt: '', updatedAt: '' };
    const request = parseManagementRequest(prompt, today);
    if (request?.kind !== 'modify_task') throw new Error('Expected a move: ' + prompt);
    const result = resolveManagementTask(request, [source], 'demo', today);
    assert.equal(result.draft?.title, title);
    assert.equal(result.draft?.dueDate, date);
    assert.equal(result.draft?.startTime, time);
    assert.ok(resolveManagementTask(request, [source, { ...source, id: 'another', title: title + ' prep' }], 'demo', today).error);
    if (time === '05:00') assert.equal(result.draft?.endTime, '06:00');
  }
});

test('rejects malformed Gemini drafts without dropping valid siblings', () => {
  for (const invalid of [
    null, { title: ' ' }, { title: 'Study', dueDate: '2027-02-29' },
    { title: 'Study', dueDate: '2027-01-32' }, { title: 'Study', startTime: '24:00' },
    { title: 'Study', startTime: '13:00', endTime: '12:00' },
    { title: 'Study', estimatedMinutes: -5 }, { title: 'Study', visibility: 'public' },
  ]) {
    assert.ok('question' in validateAssistantBatch([draft, invalid], today));
  }
});

test('accepts ten actions, refuses eleven, and flags past dates for review', () => {
  assert.ok('drafts' in validateAssistantBatch(Array(10).fill(draft), today));
  assert.ok('question' in validateAssistantBatch(Array(11).fill(draft), today));
  assert.deepEqual(validateAssistantBatch([{ ...draft, dueDate: '2026-12-31' }], today), {
    drafts: [{ ...draft, dueDate: '2026-12-31', startTime: undefined, endTime: undefined, estimatedMinutes: undefined }],
    pastDate: true,
  });
  assert.equal(taskFromAssistantDraft({ ...draft, estimatedMinutes: 0 }, today).estimatedMinutes, 0);
});

test('trusted mode is private-only and never overrides disabled permissions or membership', () => {
  const prefs = createDefaultPreferences();
  const family = { ...draft, visibility: 'family' } as const;
  assert.equal(assistantPermission([draft], prefs, false), 'review');
  prefs.aiPermissions.personalTasks = 'automatic';
  prefs.aiPermissions.familyActivities = 'automatic';
  assert.equal(assistantPermission([draft], prefs, false), 'automatic');
  assert.equal(assistantPermission([draft, family], prefs, true), 'review');
  assert.equal(assistantPermission([draft, family], prefs, false), 'blocked');
  prefs.aiPermissions.familyActivities = 'never';
  assert.equal(assistantPermission([family], prefs, true), 'blocked');
  prefs.aiPermissions.personalTasks = 'never';
  assert.equal(assistantPermission([draft], prefs, true), 'blocked');
});
