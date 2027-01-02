import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAiTaskDraft } from './aiTaskDraft';

const today = '2027-01-02';
const now = new Date('2027-01-02T10:00:00');

test('normalizes conversational task requests into clear titles', () => {
  const cases = [
    ['I want to make some donuts', 'Make some donuts'],
    ['Create a new task about making desserts tomorrow at 2pm', 'Making desserts'],
    ['Please add a task to call Mom', 'Call Mom'],
    ['Remind me to buy groceries', 'Buy groceries'],
  ] as const;
  for (const [input, title] of cases) assert.equal(parseAiTaskDraft(input, today, now)?.title, title);
});

test('extracts dates, times, durations and family visibility', () => {
  const draft = parseAiTaskDraft('Create a shared family task to buy groceries tomorrow at 2:15 pm for 30 minutes', today, now);
  assert.deepEqual(draft && { ...draft, dueDate: draft.dueDate }, {
    title: 'Buy groceries', dueDate: '2027-01-03', estimatedMinutes: 30, startTime: '14:15', visibility: 'family',
  });
});

test('does not treat unrelated assistant questions as tasks', () => {
  assert.equal(parseAiTaskDraft('What should I do next?', today, now), null);
});
