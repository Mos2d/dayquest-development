# DayQuest Security Specification

## Data Invariants
1. Personal tasks, goals, focus sessions, XP transactions, and private user info (email/settings) belong strictly to `users/{userId}` and can only be read or modified by `request.auth.uid == userId`.
2. Non-members can never read or write any document under `/families/{familyId}` or its subcollections.
3. Family membership records are gated so only a user joining with a valid active invite (as `role: 'member'`) or the family owner (as `role: 'admin'`) can create a membership doc. Members cannot self-promote to `admin`.
4. All IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128. Every string has an explicit `.size()` upper bound.
5. `createdAt` and `updatedAt` timestamps must match `request.time`.
6. Completed challenges cannot be rewritten by non-admins once status reaches `'completed'`.
7. PII (`email`, notification preferences, timezone) is isolated in `/users/{userId}/private/{docId}` and never exposed in `/users/{userId}` or family docs.

## Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/u1/tasks/t1`.
2. User `u2` reading `/users/u1/tasks/t1` (cross-user private task leak).
3. User `u2` reading `/users/u1/private/info` (PII email leak).
4. User `u1` creating a task with `ownerId: "u2"` (identity spoofing).
5. User `u1` creating a task with a ghost shadow field `isVerified: true`.
6. User `u1` creating a task with `title` exceeding 140 chars (resource exhaustion).
7. User `u1` creating a task with invalid document ID containing `$%#` (ID poisoning).
8. User `u1` updating `ownerId` or `createdAt` on an existing task (immutable field tampering).
9. Non-member `u3` listing `/families/f1/sharedTasks`.
10. Member `u2` updating their own `/families/f1/members/u2` role from `'member'` to `'admin'` (privilege escalation).
11. User `u1` spoofing `request.auth.token.email_verified = false` on a write.
12. Blank `list` query on `/users` or `/familyInvites` to scrape all accounts/codes.
