export interface AccountDataView<Task, Goal, Family> {
  tasks: Task[];
  goals: Goal[];
  family: Family | null;
}

/** Cloud data replaces the previous local account after authentication. */
export function replaceAccountData<Task, Goal, Family>(remote: AccountDataView<Task, Goal, Family>): AccountDataView<Task, Goal, Family> {
  return { tasks: [...remote.tasks], goals: [...remote.goals], family: remote.family };
}

export function applyFamilyMembership<Profile extends { familyId?: string }, Family>(
  profile: Profile,
  familyId: string,
  family: Family | null,
): { profile: Profile; family: Family | null } {
  return { profile: { ...profile, familyId }, family };
}
