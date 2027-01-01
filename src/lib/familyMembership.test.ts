import assert from 'node:assert/strict';
import test from 'node:test';
import { canLeaveFamily, canTransferOwnership } from './familyMembership';

const members = [
  { uid: 'owner', role: 'admin' as const },
  { uid: 'member', role: 'member' as const },
  { uid: 'admin-2', role: 'admin' as const },
];

test('a regular member can leave while personal data remains separate', () => {
  assert.deepEqual(canLeaveFamily(members, 'member'), { ok: true });
});

test('the last admin cannot leave without transferring ownership', () => {
  assert.deepEqual(canLeaveFamily([{ uid: 'owner', role: 'admin' }], 'owner'), {
    ok: false,
    error: 'Transfer ownership to another member before leaving.',
  });
});

test('an admin can leave when another admin remains', () => {
  assert.deepEqual(canLeaveFamily(members, 'owner'), { ok: true });
});

test('ownership transfer requires an admin and a different existing member', () => {
  assert.deepEqual(canTransferOwnership(members, 'member', 'owner').ok, false);
  assert.deepEqual(canTransferOwnership(members, 'owner', 'owner').ok, false);
  assert.deepEqual(canTransferOwnership(members, 'owner', 'member'), { ok: true });
});
