import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPreferences } from '../data/seedData';
import { assistantPermission, readAssistantProposal, taskFromAssistantDraft, validateAssistantBatch } from './assistantBatch';
import { classifyLocalRequest } from './assistantIntent';

const today = '2027-01-02';
const draft = { title: 'Study', visibility: 'private' } as const;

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
  assert.ok('question' in validateAssistantBatch(readAssistantProposal(null).drafts, today));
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
