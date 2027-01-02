export interface AccountDataView<Task, Goal, Family> {
  tasks: Task[];
  goals: Goal[];
  family: Family | null;
}

/** Cloud data replaces the previous local account after authentication. */
export function replaceAccountData<Task, Goal, Family>(remote: AccountDataView<Task, Goal, Family>): AccountDataView<Task, Goal, Family> {
  return { tasks: [...remote.tasks], goals: [...remote.goals], family: remote.family };
}

/** Keep failed optional collections distinct from successfully loaded empty data. */
export async function loadPersonalCollections<List, Note>(
  lists: Promise<List[]>,
  notes: Promise<Note[]>,
): Promise<{ available: boolean; lists: List[]; notes: Note[] }> {
  const [listResult, noteResult] = await Promise.allSettled([lists, notes]);
  if (listResult.status === 'rejected' || noteResult.status === 'rejected') {
    return { available: false, lists: [], notes: [] };
  }
  return { available: true, lists: listResult.value, notes: noteResult.value };
}

export function applyFamilyMembership<Profile extends { familyId?: string }, Family>(
  profile: Profile,
  familyId: string,
  family: Family | null,
): { profile: Profile; family: Family | null } {
  return { profile: { ...profile, familyId }, family };
}
