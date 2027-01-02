import { readFile } from 'node:fs/promises';

const rules = await readFile('firestore.rules', 'utf8');
const requiredChecks = [
  ['verified-user gate', 'function isVerifiedUser()'],
  ['invite validation', 'get(/databases/$(database)/documents/familyInvites/$(incoming().inviteCode))'],
  ['active invite check', '.data.active == true'],
  ['private user ownership', 'function isOwner(userId)'],
  ['family membership gate', 'function isFamilyMember(familyId)'],
  ['admin gate', 'function isFamilyAdmin(familyId)'],
  ['ownership transfer gate', 'getAfter(/databases/$(database)/documents/families/$(familyId)/members/$(incoming().ownerId)).data.role == \'admin\''],
  ['owner-only family deletion', 'existing().ownerId == request.auth.uid'],
  ['private list validation', 'function isValidPersonalList(data, userId)'],
  ['private note validation', 'function isValidPersonalNote(data, userId)'],
  ['private list owner path', 'match /personalLists/{listId}'],
  ['private note owner path', 'match /personalNotes/{noteId}'],
];

const missing = requiredChecks.filter(([, marker]) => !rules.includes(marker));
if (missing.length) {
  throw new Error(`Firestore security regression: missing ${missing.map(([name]) => name).join(', ')}`);
}
if (/allow\s+(read|write):\s*if\s*true\s*;/.test(rules)) {
  throw new Error('Firestore security regression: unconditional allow rule found');
}
console.log(`Firestore rules checks passed (${requiredChecks.length} security invariants).`);
