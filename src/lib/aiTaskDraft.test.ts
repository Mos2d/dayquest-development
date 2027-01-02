import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAiTaskDraft } from './aiTaskDraft';

const today = '2027-01-02';

test('normalizes conversational task requests into clear titles', () => {
  const cases = [
    ['I want to make some donuts', 'Make some donuts'],
    ['Create a new task about making desserts tomorrow at 2pm', 'Making desserts'],
    ['Please add a task to call Mom', 'Call Mom'],
    ['Remind me to buy groceries', 'Buy groceries'],
  ] as const;
  for (const [input, title] of cases) assert.equal(parseAiTaskDraft(input, today)?.title, title);
});

test('extracts dates, times, durations and family visibility', () => {
  const draft = parseAiTaskDraft('Create a shared family task to buy groceries tomorrow at 2:15 pm for 30 minutes', today);
  assert.deepEqual(draft && { ...draft, dueDate: draft.dueDate }, {
    title: 'Buy groceries', dueDate: '2027-01-03', estimatedMinutes: 30, startTime: '14:15', visibility: 'family',
  });
});

test('accepts natural create commands without the word task', () => {
  for (const schedule of [
    'at 5pm on Wednesday, Thursday, and Friday',
    'at 5pm wednesday thursday and friday',
    'on Friday, Wednesday and Friday and Thursday at 5pm',
  ]) {
    const draft = parseAiTaskDraft('create a study session ' + schedule, today);
    assert.equal(draft?.title, 'Study session');
    assert.equal(draft?.startTime, '17:00');
    assert.equal(draft?.dueDate, '2027-01-06');
    assert.deepEqual(draft?.dueDates, ['2027-01-06', '2027-01-07', '2027-01-08']);
  }
});

test('handles a single weekday, a year boundary, and noon or midnight', () => {
  assert.equal(parseAiTaskDraft('Remind me to study on Wednesday', today)?.dueDate, '2027-01-06');
  assert.equal(parseAiTaskDraft('Add a task to study tomorrow at 12am', '2026-12-31')?.dueDate, '2027-01-01');
  assert.equal(parseAiTaskDraft('Add a task to study tomorrow at 12am', today)?.startTime, '00:00');
  assert.equal(parseAiTaskDraft('Add a task to study at 12pm', today)?.startTime, '12:00');
  assert.equal(parseAiTaskDraft('Add a task to study at 19:30', today)?.startTime, '19:30');
  assert.equal(parseAiTaskDraft('Add a task to study at 25:90', today)?.startTime, undefined);
  assert.equal(parseAiTaskDraft('Add a task to call my family', today)?.visibility, 'private');
});

test('does not turn questions, list creation or edits into new tasks', () => {
  for (const prompt of ['What should I do next?', 'Which task should I do?', 'Create a grocery list',
    'Could you edit my study task?', 'I want to update my study task', 'Delete the study task', 'Add a note']) {
    assert.equal(parseAiTaskDraft(prompt, today), null, prompt);
  }
});
