import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFamilyMembership, loadPersonalCollections, replaceAccountData } from './syncPolicy';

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

test('a denied list or note read does not discard authorized tasks and goals', async () => {
  const denied = () => Promise.reject(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
  for (const denyLists of [true, false]) {
    const [tasks, goals, personal] = await Promise.all([
      Promise.resolve([{ id: 'cloud-task' }]),
      Promise.resolve([{ id: 'cloud-goal' }]),
      loadPersonalCollections(
        denyLists ? denied() : Promise.resolve([{ id: 'cloud-list' }]),
        denyLists ? Promise.resolve([{ id: 'cloud-note' }]) : denied(),
      ),
    ]);
    assert.deepEqual(replaceAccountData({ tasks, goals, family: null }), {
      tasks: [{ id: 'cloud-task' }], goals: [{ id: 'cloud-goal' }], family: null,
    });
    assert.deepEqual(personal, { available: false, lists: [], notes: [] });
  }
});

test('successful empty personal collections remain available for new items', async () => {
  assert.deepEqual(await loadPersonalCollections(Promise.resolve([]), Promise.resolve([])), {
    available: true, lists: [], notes: [],
  });
});
