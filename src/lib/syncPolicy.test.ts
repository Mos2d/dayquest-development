import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFamilyMembership, replaceAccountData } from './syncPolicy';

test('authenticated cloud data replaces stale local account data', () => {
  const remote = replaceAccountData({ tasks: [{ id: 'cloud-task' }], goals: [], family: null });
  assert.deepEqual(remote.tasks, [{ id: 'cloud-task' }]);
  assert.deepEqual(remote.goals, []);
  assert.equal(remote.family, null);
});

test('sync keeps every authorized record instead of truncating the collection', () => {
  const tasks = Array.from({ length: 125 }, (_, index) => ({ id: `task-${index}` }));
  const remote = replaceAccountData({ tasks, goals: [], family: null });
  assert.equal(remote.tasks.length, 125);
  assert.equal(remote.tasks.at(-1)?.id, 'task-124');
});

test('joining a family updates both the profile membership and loaded family view', () => {
  const family = { id: 'family-b', name: 'Study family' };
  const joined = applyFamilyMembership({ uid: 'user-b', familyId: '' }, 'family-b', family);
  assert.equal(joined.profile.familyId, 'family-b');
  assert.deepEqual(joined.family, family);
});
