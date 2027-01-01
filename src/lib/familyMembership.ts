export interface MembershipRecord {
  uid: string;
  role: 'admin' | 'member';
}

export function canLeaveFamily(members: MembershipRecord[], uid: string): { ok: true } | { ok: false; error: string } {
  const member = members.find((candidate) => candidate.uid === uid);
  if (!member) return { ok: false, error: 'You are not a member of this family.' };
  const adminCount = members.filter((candidate) => candidate.role === 'admin').length;
  if (member.role === 'admin' && adminCount <= 1) {
    return { ok: false, error: 'Transfer ownership to another member before leaving.' };
  }
  return { ok: true };
}

export function canTransferOwnership(
  members: MembershipRecord[],
  actorUid: string,
  targetUid: string,
): { ok: true } | { ok: false; error: string } {
  const actor = members.find((member) => member.uid === actorUid);
  const target = members.find((member) => member.uid === targetUid);
  if (!actor || actor.role !== 'admin') return { ok: false, error: 'Only a family admin can transfer ownership.' };
  if (!target) return { ok: false, error: 'Choose an existing family member.' };
  if (target.uid === actorUid) return { ok: false, error: 'Choose another family member.' };
  return { ok: true };
}
