import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  makeSafeId,
  OperationType,
  signInWithGoogle,
  signOutFirebase,
  testConnection,
} from '../lib/firebase';
import {
  BADGE_CATALOG,
  DEFAULT_CATEGORIES,
  DEFAULT_FAMILY_RULES,
} from '../lib/constants';
import {
  calculateHabitStreak,
  computeBadgeProgress,
  computeLevelInfo,
  computeTaskXpDelta,
  shouldApplyMissedPenalty,
} from '../lib/logic';
import { applyFamilyMembership, loadPersonalCollections, replaceAccountData } from '../lib/syncPolicy';
import { canLeaveFamily, canTransferOwnership } from '../lib/familyMembership';
import {
  addDaysIso,
  createDefaultPreferences,
  createDefaultTimer,
  createDemoFamily,
  createDemoFocusSessions,
  createDemoGoals,
  createDemoHabits,
  createDemoProfile,
  createDemoTasks,
  createDemoXpTransactions,
  getTodayIso,
} from '../data/seedData';
import type {
  ActiveTimerState,
  AiSuggestedTask,
  Category,
  FamilyChallenge,
  FamilyRules,
  FamilySpace,
  FocusSession,
  Goal,
  Habit,
  HabitSettings,
  InAppNotification,
  SharedFamilyTask,
  Task,
  UserPreferences,
  UserProfile,
  PersonalList,
  PersonalListEntry,
  PersonalNote,
  XpSourceType,
  XpTransaction,
} from '../types/dayquest';

const STORAGE_KEY = 'dayquest_state_v1';

interface PersistedState {
  profile: UserProfile | null;
  preferences: UserPreferences;
  categories: Category[];
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  timer: ActiveTimerState;
  xpTransactions: XpTransaction[];
  family: FamilySpace | null;
  notifications: InAppNotification[];
  personalLists: PersonalList[];
  personalNotes: PersonalNote[];
}

function loadInitialState(): PersistedState {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const profile = parsed.profile ?? (autostart ? createDemoProfile() : null);
      return {
        profile,
        preferences: { ...createDefaultPreferences(), ...(parsed.preferences ?? {}) },
        categories: parsed.categories && parsed.categories.length > 0 ? parsed.categories : DEFAULT_CATEGORIES,
        tasks: parsed.tasks ?? (autostart ? createDemoTasks() : []),
        goals: parsed.goals ?? (autostart ? createDemoGoals() : []),
        habits: parsed.habits ?? (autostart ? createDemoHabits() : []),
        focusSessions: parsed.focusSessions ?? (autostart ? createDemoFocusSessions() : []),
        timer: { ...createDefaultTimer(), ...(parsed.timer ?? {}) },
        xpTransactions: parsed.xpTransactions ?? (autostart ? createDemoXpTransactions() : []),
        family: parsed.family !== undefined ? parsed.family : autostart ? createDemoFamily() : null,
        notifications: parsed.notifications ?? [],
        personalLists: parsed.personalLists ?? [],
        personalNotes: parsed.personalNotes ?? [],
      };
    }
  } catch {
    // Fallback cleanly if storage is corrupted or unavailable
  }

  if (autostart) {
    return {
      profile: createDemoProfile(),
      preferences: createDefaultPreferences(),
      categories: DEFAULT_CATEGORIES,
      tasks: createDemoTasks(),
      goals: createDemoGoals(),
      habits: createDemoHabits(),
      focusSessions: createDemoFocusSessions(),
      timer: createDefaultTimer(),
      xpTransactions: createDemoXpTransactions(),
      family: createDemoFamily(),
      notifications: [
        {
          id: 'n_welcome',
          title: 'Welcome to DayQuest',
          body: 'You are viewing sample data. Edit anything or clear samples in Settings.',
          type: 'info',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      personalLists: [],
      personalNotes: [],
    };
  }

  return {
    profile: null,
    preferences: createDefaultPreferences(),
    categories: DEFAULT_CATEGORIES,
    tasks: [],
    goals: [],
    habits: [],
    focusSessions: [],
    timer: createDefaultTimer(),
    xpTransactions: [],
    family: null,
    notifications: [],
    personalLists: [],
    personalNotes: [],
  };
}

function isInQuietHours(prefs: UserPreferences): boolean {
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = (prefs.quietHoursStart || '22:30').split(':').map(Number);
  const [eh, em] = (prefs.quietHoursEnd || '06:30').split(':').map(Number);
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  if (s <= e) return cur >= s && cur < e;
  return cur >= s || cur < e;
}

function asIsoDate(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  return typeof value === 'string' ? value : new Date().toISOString();
}

async function loadFamilyFromCloud(familyId: string): Promise<FamilySpace | null> {
  const familySnap = await getDoc(doc(db, 'families', familyId));
  if (!familySnap.exists()) return null;

  const familyData = familySnap.data();
  const [membersSnap, tasksSnap, challengesSnap] = await Promise.all([
    getDocs(collection(db, 'families', familyId, 'members')),
    getDocs(query(collection(db, 'families', familyId, 'sharedTasks'), where('familyId', '==', familyId))),
    getDocs(query(collection(db, 'families', familyId, 'challenges'), where('familyId', '==', familyId))),
  ]);

  const members = membersSnap.docs.map((memberDoc) => {
    const member = memberDoc.data();
    return {
      uid: memberDoc.id,
      role: member.role === 'admin' ? 'admin' as const : 'member' as const,
      displayName: String(member.displayName || 'Family member'),
      avatarId: String(member.avatarId || 'initials'),
      avatarColor: String(member.avatarColor || '#0F766E'),
      level: Number(member.level || 1),
      totalXp: Number(member.totalXp || 0),
      weeklyXp: Number(member.weeklyXp || 0),
      monthlyXp: Number(member.monthlyXp || 0),
      selectedTitle: String(member.selectedTitle || 'Member'),
      optOutLeaderboard: Boolean(member.optOutLeaderboard),
      completedTasksCount: Number(member.completedTasksCount || 0),
      focusMinutes: Number(member.focusMinutes || 0),
      joinedAt: asIsoDate(member.joinedAt),
    };
  });

  const sharedTasks = tasksSnap.docs.map((taskDoc) => {
    const task = taskDoc.data();
    return {
      id: taskDoc.id,
      familyId,
      createdBy: String(task.createdBy || ''),
      assignedTo: task.assignedTo ? String(task.assignedTo) : undefined,
      title: String(task.title || ''),
      listType: (task.listType || 'task') as SharedFamilyTask['listType'],
      status: task.status === 'done' ? 'done' as const : 'todo' as const,
      xpValue: Number(task.xpValue || 0),
      dueDate: task.dueDate ? String(task.dueDate) : undefined,
      createdAt: asIsoDate(task.createdAt),
      updatedAt: asIsoDate(task.updatedAt),
    };
  });

  const challenges = challengesSnap.docs.map((challengeDoc) => ({
    ...(challengeDoc.data() as Omit<FamilyChallenge, 'id'>),
    id: challengeDoc.id,
    familyId,
  }));

  return {
    id: familyId,
    ownerId: String(familyData.ownerId || ''),
    name: String(familyData.name || 'Family space'),
    inviteCode: String(familyData.inviteCode || ''),
    rules: { ...DEFAULT_FAMILY_RULES },
    members,
    sharedTasks,
    challenges,
    activity: [],
    createdAt: asIsoDate(familyData.createdAt),
  };
}

export function playFocusChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.6);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export function useDayQuestStore() {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string>('');
  const [personalSyncOwner, setPersonalSyncOwner] = useState<string | null>(null);
  const personalDataAvailable = Boolean(state.profile?.isDemoUser ||
    (state.profile && firebaseUser && personalSyncOwner === firebaseUser.uid && state.profile.uid === firebaseUser.uid));
  const [toast, setToast] = useState<{ id: string; title: string; subtitle?: string } | null>(null);
  const toastTimeout = useRef<number | null>(null);

  const showToast = useCallback((title: string, subtitle?: string) => {
    setToast({ id: makeSafeId('toast'), title, subtitle });
    if (toastTimeout.current) window.clearTimeout(toastTimeout.current);
    toastTimeout.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  // Persist to localStorage (debounced to keep drags/ticks silky)
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore quota errors on private browsing
      }
    }, 180);
    return () => window.clearTimeout(id);
  }, [state]);

  // Apply theme class to document root cleanly (Light / Dark / System)
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const mode = state.preferences.theme;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = mode === 'dark' || (mode === 'system' && prefersDark);
      root.classList.toggle('dark', shouldDark);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.preferences.theme]);

  // Apply reduced motion class
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', state.preferences.reduceMotion);
  }, [state.preferences.reduceMotion]);

  // Firebase startup connection test & auth subscription
  useEffect(() => {
    testConnection();
    let revision = 0;
    const unsub = onAuthStateChanged(auth, async (user) => {
      const loadRevision = ++revision;
      setPersonalSyncOwner(null);
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const userDocRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userDocRef);
          // Always load tasks and goals, even when a profile document has not been
          // created yet. Previously this guard left signed-in users viewing stale
          // local demo data whenever their profile document was missing.
          const remote = snap.exists() ? (snap.data() as Partial<UserProfile>) : {};
          // Load the complete authorized task and goal collections. A hard client-side
          // limit made older tasks disappear and look like a sync problem.
          const [tasksSnap, goalsSnap, personal] = await Promise.all([
            getDocs(query(collection(db, 'users', user.uid, 'tasks'), where('ownerId', '==', user.uid))),
            getDocs(query(collection(db, 'users', user.uid, 'goals'), where('ownerId', '==', user.uid))),
            loadPersonalCollections(
              getDocs(query(collection(db, 'users', user.uid, 'personalLists'), where('ownerId', '==', user.uid))).then(snapshot => snapshot.docs),
              getDocs(query(collection(db, 'users', user.uid, 'personalNotes'), where('ownerId', '==', user.uid))).then(snapshot => snapshot.docs),
            ),
          ]);
            const remoteTasks: Task[] = tasksSnap.docs.map((d) => {
              const dt = d.data();
              return {
                id: d.id,
                ownerId: user.uid,
                title: String(dt.title || ''),
                notes: dt.notes ? String(dt.notes) : '',
                categoryId: String(dt.categoryId || 'personal'),
                priority: (dt.priority as Task['priority']) || 'medium',
                status: (dt.status as Task['status']) || 'todo',
                dueDate: String(dt.dueDate || ''),
                startTime: dt.startTime ? String(dt.startTime) : '',
                endTime: dt.endTime ? String(dt.endTime) : '',
                estimatedMinutes: Number(dt.estimatedMinutes || 30),
                locked: Boolean(dt.locked),
                xpValue: Number(dt.xpValue || 0),
                xpAwarded: Number(dt.xpAwarded || 0),
                targetAmount: typeof dt.targetAmount === 'number' ? dt.targetAmount : undefined,
                currentAmount: typeof dt.currentAmount === 'number' ? dt.currentAmount : undefined,
                unit: dt.unit ? String(dt.unit) : undefined,
                subtasks: [],
                goalId: dt.goalId ? String(dt.goalId) : undefined,
                recurrence: (dt.recurrence as Task['recurrence']) || 'none',
                visibility: 'private',
                isInbox: Boolean(dt.isInbox),
                isTopThree: Boolean(dt.isTopThree),
                isPrivateReligious: Boolean(dt.isPrivateReligious),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
            });
            const remoteGoals: Goal[] = goalsSnap.docs.map((d) => {
              const dg = d.data();
              return {
                id: d.id,
                ownerId: user.uid,
                title: String(dg.title || ''),
                description: String(dg.description || ''),
                categoryId: String(dg.categoryId || 'personal'),
                horizon: (dg.horizon as Goal['horizon']) || 'monthly',
                startDate: getTodayIso(),
                deadline: String(dg.deadline || ''),
                targetAmount: Number(dg.targetAmount || 100),
                currentAmount: Number(dg.currentAmount || 0),
                unit: String(dg.unit || '%'),
                milestones: [],
                isPrivateReligious: Boolean(dg.isPrivateReligious),
                xpReward: Number(dg.xpReward || 0),
                status: (dg.status as Goal['status']) || 'active',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
            });

          const remoteLists: PersonalList[] = personal.lists.map((d) => {
            const value = d.data();
            const entries = Array.isArray(value.entries) ? value.entries : [];
            return {
              id: d.id, ownerId: user.uid, title: String(value.title || ''), description: String(value.description || ''),
              entries: entries.map((entry: Partial<PersonalListEntry>) => ({
                id: String(entry.id || makeSafeId('entry')), listId: d.id, ownerId: user.uid,
                title: String(entry.title || ''), description: String(entry.description || ''),
                status: entry.status as PersonalListEntry['status'], createdAt: String(entry.createdAt || new Date().toISOString()), updatedAt: String(entry.updatedAt || new Date().toISOString()),
              })), createdAt: asIsoDate(value.createdAt), updatedAt: asIsoDate(value.updatedAt),
            };
          });
          const remoteNotes: PersonalNote[] = personal.notes.map((d) => {
            const value = d.data();
            return { id: d.id, ownerId: user.uid, title: String(value.title || ''), body: String(value.body || ''), createdAt: asIsoDate(value.createdAt), updatedAt: asIsoDate(value.updatedAt) };
          });
          const cloudFamily = remote.familyId ? await loadFamilyFromCloud(remote.familyId) : null;
          if (loadRevision !== revision) return;
          setState((prev) => ({
            ...prev,
            profile: {
              ...(prev.profile ?? createDemoProfile(user.uid, user.displayName || 'Friend')),
              ...remote,
              uid: user.uid,
              email: user.email || undefined,
              isDemoUser: false,
              onboarded: true,
            },
            // An authenticated account must never display local demo records.
            ...replaceAccountData({ tasks: remoteTasks, goals: remoteGoals, family: cloudFamily }),
            personalLists: remoteLists,
            personalNotes: remoteNotes,
          }));
          setPersonalSyncOwner(personal.available ? user.uid : null);
          setSyncMessage('');
        } catch (error) {
          if (loadRevision !== revision) return;
          // Never present another account's/demo records as if they were synced.
          setState((prev) => ({
            ...prev,
            profile: {
              ...(prev.profile || createDemoProfile(user.uid, user.displayName || 'Friend')),
              uid: user.uid,
              email: user.email || undefined,
              isDemoUser: false,
              onboarded: true,
            },
            tasks: [],
            goals: [],
            personalLists: [],
            personalNotes: [],
            family: null,
          }));
          setSyncMessage('Cloud data could not be loaded. Local data is hidden until sync recovers.');
        }
      } else {
        setState((prev) => prev.profile?.isDemoUser ? prev : ({
          ...prev,
          profile: null,
          tasks: [],
          goals: [],
          personalLists: [],
          personalNotes: [],
          habits: [],
          focusSessions: [],
          xpTransactions: [],
          family: null,
        }));
      }
    });
    return () => { revision++; unsub(); };
  }, []);

  // Push a notification (in-app + optional free browser Notification API)
  const notify = useCallback(
    (title: string, body: string, type: InAppNotification['type'] = 'info') => {
      const item: InAppNotification = {
        id: makeSafeId('notif'),
        title,
        body,
        type,
        read: false,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => {
        if (!prev.preferences.notificationsEnabled) return prev;
        return {
          ...prev,
          notifications: [item, ...prev.notifications].slice(0, 40),
        };
      });

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        state.preferences.browserNotificationsEnabled &&
        !isInQuietHours(state.preferences)
      ) {
        try {
          new Notification(title, { body, icon: '/pwa-192x192.png' });
        } catch {
          // Ignore browser notification errors in restricted frames
        }
      }
    },
    [state.preferences]
  );

  // Sync a single task to Firestore if signed in with a real Firebase user
  const syncTaskToCloud = useCallback(
    async (task: Task, creating = false) => {
      if (!firebaseUser || state.profile?.isDemoUser) return;
      const path = `users/${firebaseUser.uid}/tasks/${task.id}`;
      try {
        const ref = doc(db, 'users', firebaseUser.uid, 'tasks', task.id);
        await setDoc(
          ref,
          {
            ownerId: firebaseUser.uid,
            title: task.title.slice(0, 140),
            notes: (task.notes || '').slice(0, 1500),
            categoryId: task.categoryId.slice(0, 64),
            priority: task.priority,
            status: task.status,
            dueDate: task.dueDate.slice(0, 20),
            startTime: (task.startTime || '').slice(0, 10),
            endTime: (task.endTime || '').slice(0, 10),
            estimatedMinutes: Math.max(0, Math.min(1440, Math.round(task.estimatedMinutes || 0))),
            locked: Boolean(task.locked),
            xpValue: Math.max(0, Math.min(1000, Math.round(task.xpValue || 0))),
            xpAwarded: Math.max(0, Math.min(1000, Math.round(task.xpAwarded || 0))),
            ...(typeof task.targetAmount === 'number' ? { targetAmount: task.targetAmount } : {}),
            ...(typeof task.currentAmount === 'number' ? { currentAmount: task.currentAmount } : {}),
            ...(task.unit ? { unit: task.unit.slice(0, 30) } : {}),
            ...(task.goalId ? { goalId: task.goalId.slice(0, 128) } : {}),
            recurrence: task.recurrence,
            isInbox: Boolean(task.isInbox),
            isTopThree: Boolean(task.isTopThree),
            isPrivateReligious: Boolean(task.isPrivateReligious),
            ...(creating ? { createdAt: serverTimestamp() } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          setSyncMessage('Saved locally — cloud sync paused.');
        }
      }
    },
    [firebaseUser, state.profile?.isDemoUser]
  );

  // Sync user profile to Firestore if signed in
  const syncProfileToCloud = useCallback(
    async (profile: UserProfile) => {
      if (!firebaseUser || profile.isDemoUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          {
            uid: firebaseUser.uid,
            displayName: profile.displayName.slice(0, 60),
            avatarId: profile.avatarId.slice(0, 40),
            avatarColor: profile.avatarColor.slice(0, 20),
            level: profile.level,
            totalXp: profile.totalXp,
            selectedTitle: profile.selectedTitle.slice(0, 60),
            featuredBadgeIds: profile.featuredBadgeIds.slice(0, 6),
            unlockedBadgeIds: profile.unlockedBadgeIds.slice(0, 100),
            familyId: profile.familyId.slice(0, 128),
            optOutLeaderboard: profile.optOutLeaderboard,
            shareStatsWithFamily: profile.shareStatsWithFamily,
            completedTasksCount: profile.completedTasksCount,
            totalFocusMinutes: profile.totalFocusMinutes,
            currentStreak: profile.currentStreak,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        setSyncMessage('Saved locally — cloud sync paused.');
      }
    },
    [firebaseUser]
  );

  // Helper to apply XP & re-evaluate badges idempotently inside state update
  const appendXpAndCheckBadges = (
    prev: PersistedState,
    amount: number,
    reason: string,
    sourceType: XpSourceType,
    sourceId: string,
    statOverrides?: {
      completedTasksCount?: number;
      totalFocusMinutes?: number;
      completedGoalsCount?: number;
      completedMilestonesCount?: number;
      completedSharedTasksCount?: number;
      completedChallengesCount?: number;
    }
  ): PersistedState => {
    if (!prev.profile) return prev;
    // Prevent duplicate transaction with same idempotency key
    const alreadyExists = prev.xpTransactions.some((t) => t.sourceId === sourceId && t.sourceType === sourceType);
    let appliedAmount = alreadyExists ? 0 : Math.round(amount);

    // Optional family daily XP cap
    if (appliedAmount > 0 && prev.family?.rules.dailyXpCap && prev.family.rules.dailyXpCap > 0) {
      const today = getTodayIso();
      const earnedToday = prev.xpTransactions
        .filter((t) => t.amount > 0 && t.createdAt.slice(0, 10) === today)
        .reduce((acc, t) => acc + t.amount, 0);
      appliedAmount = Math.max(0, Math.min(appliedAmount, prev.family.rules.dailyXpCap - earnedToday));
    }

    const nextXp = Math.max(0, prev.profile.totalXp + appliedAmount);
    const levelInfo = computeLevelInfo(nextXp);

    const nextTx =
      appliedAmount !== 0
        ? [
            {
              id: makeSafeId('xp'),
              ownerId: prev.profile.uid,
              amount: appliedAmount,
              reason,
              sourceType,
              sourceId,
              createdAt: new Date().toISOString(),
            },
            ...prev.xpTransactions,
          ].slice(0, 120)
        : prev.xpTransactions;

    const completedTasksCount = statOverrides?.completedTasksCount ?? prev.profile.completedTasksCount;
    const totalFocusMinutes = statOverrides?.totalFocusMinutes ?? prev.profile.totalFocusMinutes;
    const maxHabitStreak = prev.habits.reduce(
      (max, h) => Math.max(max, calculateHabitStreak(h, getTodayIso())),
      prev.profile.currentStreak
    );

    const statsForBadges = {
      completedTasksCount,
      focusSessionsCount: prev.focusSessions.length + (sourceType === 'focus' ? 1 : 0),
      totalFocusMinutes,
      maxHabitStreak,
      completedGoalsCount:
        statOverrides?.completedGoalsCount ?? prev.goals.filter((g) => g.status === 'completed').length,
      completedMilestonesCount:
        statOverrides?.completedMilestonesCount ??
        prev.goals.reduce((s, g) => s + g.milestones.filter((m) => m.completed).length, 0),
      totalXp: nextXp,
      completedSharedTasksCount:
        statOverrides?.completedSharedTasksCount ??
        (prev.family?.sharedTasks.filter((t) => t.status === 'done').length ?? 0),
      completedChallengesCount:
        statOverrides?.completedChallengesCount ??
        (prev.family?.challenges.filter((c) => c.status === 'completed').length ?? 0),
    };

    const newlyUnlocked: string[] = [];
    const unlockedSet = new Set(prev.profile.unlockedBadgeIds);
    for (const badge of BADGE_CATALOG) {
      if (!unlockedSet.has(badge.id) && computeBadgeProgress(badge, statsForBadges).unlocked) {
        unlockedSet.add(badge.id);
        newlyUnlocked.push(badge.title);
      }
    }

    if (newlyUnlocked.length > 0) {
      window.setTimeout(() => showToast(`Badge unlocked: ${newlyUnlocked[0]}`, 'View in your profile gallery'), 120);
    }

    const updatedProfile: UserProfile = {
      ...prev.profile,
      totalXp: nextXp,
      level: levelInfo.level,
      completedTasksCount,
      totalFocusMinutes,
      currentStreak: maxHabitStreak,
      unlockedBadgeIds: Array.from(unlockedSet),
      updatedAt: new Date().toISOString(),
    };

    // Update current user inside family space leaderboard & cooperative progress
    let updatedFamily = prev.family;
    if (prev.family) {
      const members = prev.family.members.map((m) =>
        m.uid === updatedProfile.uid
          ? {
              ...m,
              displayName: updatedProfile.displayName,
              avatarId: updatedProfile.avatarId,
              avatarColor: updatedProfile.avatarColor,
              level: updatedProfile.level,
              totalXp: nextXp,
              weeklyXp: Math.max(0, m.weeklyXp + appliedAmount),
              monthlyXp: Math.max(0, m.monthlyXp + appliedAmount),
              completedTasksCount,
              focusMinutes: totalFocusMinutes,
              optOutLeaderboard: updatedProfile.optOutLeaderboard,
            }
          : m
      );
      const challenges = prev.family.challenges.map((ch) => {
        if (ch.status === 'completed') return ch;
        let bump = 0;
        if ((ch.type === 'xp_race' || ch.type === 'period_xp') && appliedAmount > 0) bump = appliedAmount;
        if (ch.type === 'task_count' && sourceType === 'task') bump = 1;
        if (ch.type === 'focus_minutes' && sourceType === 'focus') bump = statOverrides?.totalFocusMinutes ? Math.max(0, statOverrides.totalFocusMinutes - prev.profile!.totalFocusMinutes) : 0;
        if (bump <= 0) return ch;
        const nextCurrent = ch.currentAmount + bump;
        const nextMemberProg = {
          ...ch.progressByMember,
          [updatedProfile.uid]: (ch.progressByMember[updatedProfile.uid] || 0) + bump,
        };
        const milestones = ch.milestones.map((ms) => ({
          ...ms,
          reached: ms.reached || nextCurrent >= ms.target,
        }));
        return {
          ...ch,
          currentAmount: nextCurrent,
          progressByMember: nextMemberProg,
          milestones,
          status: nextCurrent >= ch.targetAmount ? ('completed' as const) : ('active' as const),
          updatedAt: new Date().toISOString(),
        };
      });
      updatedFamily = { ...prev.family, members, challenges };
    }

    return {
      ...prev,
      profile: updatedProfile,
      xpTransactions: nextTx,
      family: updatedFamily,
    };
  };

  // --- Auth & Onboarding Actions ---
  const startDemoMode = useCallback(
    (customName?: string, avatarId?: string, avatarColor?: string) => {
      const name = (customName || 'Youssof').trim() || 'Youssof';
      const profile = createDemoProfile('demo_user', name);
      if (avatarId) profile.avatarId = avatarId;
      if (avatarColor) profile.avatarColor = avatarColor;
      setState((prev) => ({
        ...prev,
        profile,
        tasks: prev.tasks.length > 0 ? prev.tasks : createDemoTasks('demo_user'),
        goals: prev.goals.length > 0 ? prev.goals : createDemoGoals('demo_user'),
        habits: prev.habits.length > 0 ? prev.habits : createDemoHabits('demo_user'),
        focusSessions: prev.focusSessions.length > 0 ? prev.focusSessions : createDemoFocusSessions('demo_user'),
        xpTransactions: prev.xpTransactions.length > 0 ? prev.xpTransactions : createDemoXpTransactions('demo_user'),
        family: prev.family ?? createDemoFamily('demo_user', name),
      }));
      showToast(`Welcome, ${name}`, 'Sample data is ready to explore.');
    },
    [showToast]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithGoogle();
      const u = cred.user;
      const now = new Date().toISOString();
      const profile: UserProfile = {
        uid: u.uid,
        displayName: u.displayName || 'Friend',
        email: u.email || undefined,
        avatarId: 'initials',
        avatarColor: '#0F766E',
        level: 1,
        totalXp: 0,
        selectedTitle: 'Beginner',
        featuredBadgeIds: [],
        unlockedBadgeIds: [],
        familyId: '',
        optOutLeaderboard: false,
        shareStatsWithFamily: true,
        completedTasksCount: 0,
        totalFocusMinutes: 0,
        currentStreak: 0,
        isDemoUser: false,
        onboarded: true,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => ({
        ...prev,
        profile: prev.profile && prev.profile.uid === u.uid ? prev.profile : profile,
      }));
      await syncProfileToCloud(profile);
      showToast(`Signed in as ${profile.displayName}`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In cancelled or blocked.';
      return { ok: false, error: msg };
    }
  }, [showToast, syncProfileToCloud]);

  const logout = useCallback(async () => {
    try {
      if (firebaseUser) await signOutFirebase();
    } catch {
      // ignore
    }
    setState((prev) => ({
      ...prev,
      profile: null,
      tasks: [],
      goals: [],
      habits: [],
      focusSessions: [],
      xpTransactions: [],
      family: null,
    }));
  }, [firebaseUser]);

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setState((prev) => {
        if (!prev.profile) return prev;
        const nextProfile = { ...prev.profile, ...patch, updatedAt: new Date().toISOString() };
        let nextFamily = prev.family;
        if (prev.family) {
          nextFamily = {
            ...prev.family,
            members: prev.family.members.map((m) =>
              m.uid === nextProfile.uid
                ? {
                    ...m,
                    displayName: nextProfile.displayName,
                    avatarId: nextProfile.avatarId,
                    avatarColor: nextProfile.avatarColor,
                    selectedTitle: nextProfile.selectedTitle,
                    optOutLeaderboard: nextProfile.optOutLeaderboard,
                  }
                : m
            ),
          };
        }
        syncProfileToCloud(nextProfile);
        return { ...prev, profile: nextProfile, family: nextFamily };
      });
    },
    [syncProfileToCloud]
  );

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setState((prev) => ({ ...prev, preferences: { ...prev.preferences, ...patch } }));
  }, []);

  // --- Tasks CRUD ---
  const addTasks = useCallback(
    (inputs: Array<Omit<Task, 'id' | 'ownerId' | 'xpAwarded' | 'createdAt' | 'updatedAt'>>) => {
      const uid = state.profile?.uid || 'demo_user';
      const now = new Date().toISOString();
      const created: Task[] = inputs.map(input => ({
        ...input,
        id: makeSafeId('task'),
        ownerId: uid,
        xpAwarded: 0,
        createdAt: now,
        updatedAt: now,
      }));
      if (created.length) {
        setState((prev) => ({ ...prev, tasks: [...created, ...prev.tasks] }));
        created.forEach(task => syncTaskToCloud(task, true));
        if (created.length === 1) showToast('Task added', created[0].title);
        else showToast('Added ' + created.length + ' tasks');
      }
      return created;
    },
    [showToast, state.profile?.uid, syncTaskToCloud]
  );
  const addTask = useCallback((input: Parameters<typeof addTasks>[0][number]) => addTasks([input])[0], [addTasks]);

  const updateTask = useCallback(
    (taskId: string, patch: Partial<Task>) => {
      setState((prev) => {
        const updatedTasks = prev.tasks.map((t) =>
          t.id === taskId ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
        );
        const found = updatedTasks.find((t) => t.id === taskId);
        if (found) syncTaskToCloud(found);
        return { ...prev, tasks: updatedTasks };
      });
    },
    [syncTaskToCloud]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }));
      if (firebaseUser && !state.profile?.isDemoUser) {
        deleteDoc(doc(db, 'users', firebaseUser.uid, 'tasks', taskId)).catch(() => {});
      }
      showToast('Task deleted');
    },
    [firebaseUser, showToast, state.profile?.isDemoUser]
  );

  const duplicateTask = useCallback(
    (taskId: string) => {
      const orig = state.tasks.find((t) => t.id === taskId);
      if (!orig) return;
      const { id: _i, ownerId: _o, xpAwarded: _x, createdAt: _c, updatedAt: _u, completedAt: _ca, ...rest } = orig;
      addTask({
        ...rest,
        title: `${orig.title} (Copy)`.slice(0, 140),
        status: 'todo',
        currentAmount: orig.targetAmount ? 0 : undefined,
        subtasks: orig.subtasks.map((st) => ({ ...st, id: makeSafeId('st'), done: false })),
      });
    },
    [addTask, state.tasks]
  );

  const toggleTaskComplete = useCallback(
    (taskId: string) => {
      setState((prev) => {
        const task = prev.tasks.find((t) => t.id === taskId);
        if (!task || !prev.profile) return prev;
        const willComplete = task.status !== 'done';
        const allowPartial = prev.family?.rules.allowPartialXp ?? true;
        const { delta, nextAwarded } = computeTaskXpDelta({
          xpValue: task.xpValue,
          xpAwarded: task.xpAwarded,
          progressRatio: willComplete ? 1 : 0,
          allowPartialXp: allowPartial,
        });

        const updatedTask: Task = {
          ...task,
          status: willComplete ? 'done' : 'todo',
          currentAmount: task.targetAmount ? (willComplete ? task.targetAmount : task.currentAmount || 0) : task.currentAmount,
          xpAwarded: nextAwarded,
          completedAt: willComplete ? new Date().toISOString() : undefined,
          updatedAt: new Date().toISOString(),
        };
        syncTaskToCloud(updatedTask);

        let nextState: PersistedState = {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        };

        if (willComplete) {
          const nextCount = prev.profile.completedTasksCount + (task.xpAwarded === 0 || task.completedAt === undefined ? 1 : 0);
          nextState = appendXpAndCheckBadges(
            nextState,
            delta,
            `Completed "${task.title}"`,
            'task',
            `task_done_${task.id}`,
            { completedTasksCount: nextCount }
          );
          if (delta > 0) {
            window.setTimeout(() => showToast(`+${delta} Points earned`, task.title), 20);
          } else {
            window.setTimeout(() => showToast('Task completed', task.title), 20);
          }
        }
        return nextState;
      });
    },
    [showToast, syncTaskToCloud]
  );

  const updateTaskProgress = useCallback(
    (taskId: string, newAmount: number) => {
      setState((prev) => {
        const task = prev.tasks.find((t) => t.id === taskId);
        if (!task || !task.targetAmount || !prev.profile) return prev;
        const clamped = Math.max(0, Math.min(task.targetAmount, newAmount));
        const ratio = clamped / task.targetAmount;
        const reachedEnd = clamped >= task.targetAmount;
        const allowPartial = prev.family?.rules.allowPartialXp ?? true;
        const { delta, nextAwarded } = computeTaskXpDelta({
          xpValue: task.xpValue,
          xpAwarded: task.xpAwarded,
          progressRatio: ratio,
          allowPartialXp: allowPartial,
        });

        const updatedTask: Task = {
          ...task,
          currentAmount: clamped,
          status: reachedEnd ? 'done' : clamped > 0 ? 'in_progress' : 'todo',
          xpAwarded: nextAwarded,
          completedAt: reachedEnd ? new Date().toISOString() : undefined,
          updatedAt: new Date().toISOString(),
        };
        syncTaskToCloud(updatedTask);

        let nextState: PersistedState = {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        };

        if (delta > 0) {
          nextState = appendXpAndCheckBadges(
            nextState,
            delta,
            `Progress (${clamped}/${task.targetAmount} ${task.unit || 'units'}) on "${task.title}"`,
            reachedEnd ? 'task' : 'partial',
            `task_prog_${task.id}_${clamped}`,
            reachedEnd ? { completedTasksCount: prev.profile.completedTasksCount + 1 } : undefined
          );
          window.setTimeout(() => showToast(`+${delta} Points earned`, `${clamped}/${task.targetAmount} ${task.unit || ''}`), 20);
        }
        return nextState;
      });
    },
    [showToast, syncTaskToCloud]
  );

  const toggleSubtask = useCallback(
    (taskId: string, subtaskId: string) => {
      setState((prev) => {
        const task = prev.tasks.find((t) => t.id === taskId);
        if (!task) return prev;
        const subtasks = task.subtasks.map((st) => (st.id === subtaskId ? { ...st, done: !st.done } : st));
        const allDone = subtasks.length > 0 && subtasks.every((st) => st.done);
        const updatedTask: Task = {
          ...task,
          subtasks,
          status: allDone ? 'done' : subtasks.some((st) => st.done) ? 'in_progress' : task.status === 'done' ? 'todo' : task.status,
          updatedAt: new Date().toISOString(),
        };
        syncTaskToCloud(updatedTask);
        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        };
      });
    },
    [syncTaskToCloud]
  );

  const postponeTaskToTomorrow = useCallback(
    (taskId: string) => {
      updateTask(taskId, { dueDate: addDaysIso(1) });
      showToast('Moved to tomorrow');
    },
    [showToast, updateTask]
  );

  const applyAiSuggestedTasks = useCallback(
    (suggestions: AiSuggestedTask[]) => {
      const uid = state.profile?.uid || 'demo_user';
      const now = new Date().toISOString();
      const created: Task[] = suggestions.map((s) => ({
        id: makeSafeId('ai_task'),
        ownerId: uid,
        title: s.title.slice(0, 140),
        categoryId: s.categoryId || 'personal',
        priority: s.priority || 'medium',
        status: 'todo',
        dueDate: s.dueDate || getTodayIso(),
        startTime: s.startTime || '',
        endTime: s.endTime || '',
        estimatedMinutes: s.estimatedMinutes || 30,
        xpValue: s.xpValue,
        xpAwarded: 0,
        targetAmount: s.targetAmount,
        currentAmount: s.targetAmount ? 0 : undefined,
        unit: s.unit,
        subtasks: (s.subtasks || []).map((st) => ({ id: makeSafeId('st'), title: st, done: false })),
        recurrence: 'none',
        visibility: 'private',
        isInbox: false,
        isPrivateReligious: s.categoryId === 'quran' || s.categoryId === 'religion',
        createdAt: now,
        updatedAt: now,
      }));
      setState((prev) => ({ ...prev, tasks: [...created, ...prev.tasks] }));
      created.forEach((t) => syncTaskToCloud(t, true));
      showToast(`Added ${created.length} planned ${created.length === 1 ? 'task' : 'tasks'}`);
    },
    [showToast, state.profile?.uid, syncTaskToCloud]
  );

  // --- Categories ---
  const addCategory = useCallback(
    (name: string, color: string, icon = 'Tag') => {
      const id = `cat_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36).slice(-3)}`;
      setState((prev) => ({
        ...prev,
        categories: [...prev.categories, { id, name: name.trim().slice(0, 30), color, icon }],
      }));
      showToast('Category added', name);
    },
    [showToast]
  );

  // --- Goals & Milestones ---
  const addGoal = useCallback(
    (goal: Omit<Goal, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const uid = state.profile?.uid || 'demo_user';
      const now = new Date().toISOString();
      const created: Goal = { ...goal, id: makeSafeId('goal'), ownerId: uid, createdAt: now, updatedAt: now };
      setState((prev) => ({ ...prev, goals: [created, ...prev.goals] }));
      showToast('Goal created', created.title);
    },
    [showToast, state.profile?.uid]
  );

  const updateGoalProgress = useCallback(
    (goalId: string, nextAmount: number) => {
      setState((prev) => {
        const goal = prev.goals.find((g) => g.id === goalId);
        if (!goal) return prev;
        const clamped = Math.max(0, Math.min(goal.targetAmount || nextAmount, nextAmount));
        const isDone = goal.targetAmount > 0 && clamped >= goal.targetAmount;
        const updatedGoal: Goal = {
          ...goal,
          currentAmount: clamped,
          status: isDone ? 'completed' : goal.status === 'completed' ? 'active' : goal.status,
          updatedAt: new Date().toISOString(),
        };
        let nextState: PersistedState = {
          ...prev,
          goals: prev.goals.map((g) => (g.id === goalId ? updatedGoal : g)),
        };
        if (isDone && goal.status !== 'completed' && !goal.isPrivateReligious && goal.xpReward > 0) {
          nextState = appendXpAndCheckBadges(
            nextState,
            goal.xpReward,
            `Reached goal "${goal.title}"`,
            'goal',
            `goal_${goal.id}`
          );
          window.setTimeout(() => showToast(`Goal completed! +${goal.xpReward} Points`, goal.title), 20);
        }
        return nextState;
      });
    },
    [showToast]
  );

  const updateGoal = useCallback(
    (goalId: string, changes: Partial<Omit<Goal, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>) => {
      setState((prev) => ({
        ...prev,
        goals: prev.goals.map((goal) =>
          goal.id === goalId
            ? {
                ...goal,
                ...changes,
                targetAmount: Math.max(1, Number(changes.targetAmount ?? goal.targetAmount) || 1),
                currentAmount: Math.max(0, Math.min(Number(changes.targetAmount ?? goal.targetAmount) || 1, Number(changes.currentAmount ?? goal.currentAmount) || 0)),
                updatedAt: new Date().toISOString(),
              }
            : goal
        ),
      }));
      showToast('Goal updated');
    },
    [showToast]
  );

  const toggleMilestone = useCallback(
    (goalId: string, milestoneId: string) => {
      setState((prev) => {
        const goal = prev.goals.find((g) => g.id === goalId);
        if (!goal) return prev;
        const ms = goal.milestones.find((m) => m.id === milestoneId);
        if (!ms) return prev;
        const willDone = !ms.completed;
        const updatedGoal: Goal = {
          ...goal,
          milestones: goal.milestones.map((m) =>
            m.id === milestoneId ? { ...m, completed: willDone, completedAt: willDone ? new Date().toISOString() : undefined } : m
          ),
          updatedAt: new Date().toISOString(),
        };
        let nextState: PersistedState = {
          ...prev,
          goals: prev.goals.map((g) => (g.id === goalId ? updatedGoal : g)),
        };
        if (willDone && !goal.isPrivateReligious && ms.xpReward > 0) {
          nextState = appendXpAndCheckBadges(
            nextState,
            ms.xpReward,
            `Milestone "${ms.title}"`,
            'milestone',
            `ms_${milestoneId}`
          );
          window.setTimeout(() => showToast(`+${ms.xpReward} Points`, ms.title), 20);
        }
        return nextState;
      });
    },
    [showToast]
  );

  const deleteGoal = useCallback((goalId: string) => {
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== goalId) }));
  }, []);

  // --- Habits ---
  const updateHabitDetails = useCallback((id: string, details: HabitSettings) => {
    const title = details.title.trim().slice(0, 120);
    const unit = details.unit.trim().slice(0, 30);
    if (!title || !unit) return;
    setState(prev => ({
      ...prev,
      habits: prev.habits.map(habit => habit.id === id ? {
        ...habit,
        title,
        unit,
        categoryId: details.categoryId,
        scheduleType: details.scheduleType,
        daysOfWeek: details.daysOfWeek,
        weeklyTarget: Math.max(1, Math.min(7, Math.round(details.weeklyTarget || 1))),
        dailyTarget: Math.max(1, Math.round(details.dailyTarget || 1)),
        restDays: details.restDays,
        paused: details.paused,
        graceDays: Math.max(0, Math.min(7, Math.round(details.graceDays || 0))),
        required: details.required,
        missedPenaltyXp: Math.max(0, Math.round(details.missedPenaltyXp || 0)),
        xpReward: Math.max(0, Math.round(details.xpReward || 0)),
        isPrivateReligious: details.isPrivateReligious,
      } : habit),
    }));
  }, []);

  const addHabit = useCallback(
    (habit: Omit<Habit, 'id' | 'ownerId' | 'todayProgress' | 'completionDates' | 'penalizedDates' | 'createdAt'>) => {
      const uid = state.profile?.uid || 'demo_user';
      const created: Habit = {
        ...habit,
        id: makeSafeId('habit'),
        ownerId: uid,
        todayProgress: 0,
        completionDates: [],
        penalizedDates: [],
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, habits: [created, ...prev.habits] }));
      showToast('Habit added', created.title);
    },
    [showToast, state.profile?.uid]
  );

  const incrementHabit = useCallback(
    (habitId: string, delta = 1) => {
      const today = getTodayIso();
      setState((prev) => {
        const habit = prev.habits.find((h) => h.id === habitId);
        if (!habit) return prev;
        const nextProg = Math.max(0, Math.min(habit.dailyTarget, habit.todayProgress + delta));
        const isDone = nextProg >= habit.dailyTarget;
        const alreadyLogged = habit.completionDates.includes(today);
        const completionDates = isDone && !alreadyLogged
          ? [...habit.completionDates, today]
          : !isDone && alreadyLogged
            ? habit.completionDates.filter((d) => d !== today)
            : habit.completionDates;
        const updatedHabit: Habit = { ...habit, todayProgress: nextProg, completionDates };
        let nextState: PersistedState = {
          ...prev,
          habits: prev.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
        };
        if (isDone && !alreadyLogged && !habit.isPrivateReligious && habit.xpReward > 0) {
          nextState = appendXpAndCheckBadges(
            nextState,
            habit.xpReward,
            `Habit completed: "${habit.title}"`,
            'habit',
            `habit_${habit.id}_${today}`
          );
          window.setTimeout(() => showToast(`+${habit.xpReward} Points`, habit.title), 20);
        }
        return nextState;
      });
    },
    [showToast]
  );

  const toggleHabitPause = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, paused: !h.paused } : h)),
    }));
  }, []);

  const deleteHabit = useCallback((habitId: string) => {
    setState((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== habitId) }));
  }, []);

  // Apply yesterday's missed required habit penalties ONCE (if family rules explicitly enable it)
  useEffect(() => {
    if (!state.profile || !state.family?.rules.missedHabitPenaltyEnabled) return;
    const yesterday = addDaysIso(-1);
    const owed = state.habits.filter((h) => shouldApplyMissedPenalty(h, yesterday));
    if (owed.length === 0) return;

    setState((prev) => {
      let next = prev;
      for (const h of owed) {
        next = {
          ...next,
          habits: next.habits.map((x) =>
            x.id === h.id ? { ...x, penalizedDates: [...x.penalizedDates, yesterday] } : x
          ),
        };
        next = appendXpAndCheckBadges(
          next,
          -Math.abs(h.missedPenaltyXp),
          `Missed required habit "${h.title}" (${yesterday})`,
          'penalty',
          `pen_${h.id}_${yesterday}`
        );
      }
      return next;
    });
  }, [state.profile?.uid, state.family?.rules.missedHabitPenaltyEnabled]);

  // --- Focus Timer ---
  const updateTimer = useCallback((patch: Partial<ActiveTimerState>) => {
    setState((prev) => ({ ...prev, timer: { ...prev.timer, ...patch } }));
  }, []);

  const completeFocusSession = useCallback(
    (focusMinutes: number, breakMinutes: number, taskId?: string) => {
      const uid = state.profile?.uid || 'demo_user';
      const task = state.tasks.find((t) => t.id === taskId);
      const id = makeSafeId('focus');
      const xpEarned = Math.max(5, Math.round(focusMinutes / 2.5));
      const session: FocusSession = {
        id,
        ownerId: uid,
        taskId: task?.id,
        taskTitle: task?.title,
        focusMinutes,
        breakMinutes,
        xpEarned,
        completedAt: new Date().toISOString(),
      };
      setState((prev) => {
        const nextTotalFocus = (prev.profile?.totalFocusMinutes || 0) + focusMinutes;
        const base: PersistedState = {
          ...prev,
          focusSessions: [session, ...prev.focusSessions].slice(0, 100),
        };
        const shouldAwardXp = !task?.isPrivateReligious && (prev.family?.rules.allowFocusXpWithTask ?? true);
        return appendXpAndCheckBadges(
          base,
          shouldAwardXp ? xpEarned : 0,
          `Completed ${focusMinutes}-min focus session${task ? ` on "${task.title}"` : ''}`,
          'focus',
          id,
          { totalFocusMinutes: nextTotalFocus }
        );
      });
      if (state.timer.soundEnabled) playFocusChime();
      notify('Focus session complete', `Great work finishing ${focusMinutes} minutes.`, 'focus');
      showToast('Focus session complete', `${focusMinutes} min logged`);
    },
    [notify, showToast, state.profile?.uid, state.tasks, state.timer.soundEnabled]
  );

  // --- Family Space ---
  const createFamily = useCallback(
    async (name: string) => {
      if (!state.profile) return;
      const inviteCode = 'DQ' + Array.from(crypto.getRandomValues(new Uint8Array(10)),
        byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      const familyId = makeSafeId('fam');
      const now = new Date().toISOString();
      const newFamily: FamilySpace = {
        id: familyId,
        ownerId: state.profile.uid,
        name: name.trim().slice(0, 80) || 'My Family',
        inviteCode,
        rules: { ...DEFAULT_FAMILY_RULES },
        members: [
          {
            uid: state.profile.uid,
            role: 'admin',
            displayName: state.profile.displayName,
            avatarId: state.profile.avatarId,
            avatarColor: state.profile.avatarColor,
            level: state.profile.level,
            totalXp: state.profile.totalXp,
            weeklyXp: state.profile.totalXp,
            monthlyXp: state.profile.totalXp,
            selectedTitle: state.profile.selectedTitle,
            optOutLeaderboard: state.profile.optOutLeaderboard,
            completedTasksCount: state.profile.completedTasksCount,
            focusMinutes: state.profile.totalFocusMinutes,
            joinedAt: now,
          },
        ],
        sharedTasks: [],
        challenges: [],
        activity: [
          {
            id: makeSafeId('act'),
            memberName: state.profile.displayName,
            avatarId: state.profile.avatarId,
            avatarColor: state.profile.avatarColor,
            message: `Created family space "${name.trim()}"`,
            createdAt: now,
          },
        ],
        createdAt: now,
      };
      setState((prev) => ({
        ...prev,
        family: newFamily,
        profile: prev.profile ? { ...prev.profile, familyId } : null,
      }));

      // If signed into Firebase, write family, member, and invite atomically
      if (firebaseUser && !state.profile.isDemoUser) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'families', familyId), {
            ownerId: firebaseUser.uid,
            name: newFamily.name,
            inviteCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'families', familyId, 'members', firebaseUser.uid), {
            uid: firebaseUser.uid,
            role: 'admin',
            displayName: state.profile.displayName.slice(0, 60),
            avatarId: state.profile.avatarId,
            avatarColor: state.profile.avatarColor,
            totalXp: state.profile.totalXp,
            level: state.profile.level,
            optOutLeaderboard: state.profile.optOutLeaderboard,
            joinedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'familyInvites', inviteCode), {
            familyId,
            familyName: newFamily.name,
            createdBy: firebaseUser.uid,
            active: true,
            createdAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users', firebaseUser.uid), {
            familyId,
            updatedAt: serverTimestamp(),
          }, { merge: true });
          await batch.commit();
        } catch {
          setSyncMessage('Family created locally — cloud sync pending.');
        }
      }
      showToast('Family created', `Invite code: ${inviteCode}`);
    },
    [firebaseUser, showToast, state.profile]
  );

  const joinFamilyByCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; error?: string }> => {
      const code = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{6,24}$/.test(code)) {
        return { ok: false, error: 'Enter a valid 6–24 character invite code.' };
      }
      if (state.family && state.family.inviteCode.toUpperCase() === code) {
        return { ok: true };
      }
      if (firebaseUser && state.profile && !state.profile.isDemoUser) {
        try {
          const snap = await getDoc(doc(db, 'familyInvites', code));
          if (!snap.exists() || !snap.data().active) {
            return { ok: false, error: 'Invite code not found or no longer active.' };
          }
          const inv = snap.data();
          await setDoc(doc(db, 'families', inv.familyId, 'members', firebaseUser.uid), {
            uid: firebaseUser.uid,
            role: 'member',
            displayName: state.profile.displayName.slice(0, 60),
            avatarId: state.profile.avatarId,
            avatarColor: state.profile.avatarColor,
            totalXp: state.profile.totalXp,
            level: state.profile.level,
            optOutLeaderboard: state.profile.optOutLeaderboard,
            inviteCode: code,
            joinedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users', firebaseUser.uid), {
            familyId: inv.familyId,
            updatedAt: serverTimestamp(),
          }, { merge: true });
          const joinedFamily = await loadFamilyFromCloud(inv.familyId);
          setState((prev) => {
            if (!prev.profile) return prev;
            const joined = applyFamilyMembership(prev.profile, inv.familyId, joinedFamily);
            return {
              ...prev,
              profile: { ...joined.profile, updatedAt: new Date().toISOString() },
              family: joined.family,
            };
          });
          showToast(`Joined ${inv.familyName}`);
          return { ok: true };
        } catch {
          return { ok: false, error: 'Unable to verify invite code right now.' };
        }
      }
      return { ok: false, error: 'Invite code not found. Try DAYQ-2026 in demo mode or sign in with Google.' };
    },
    [firebaseUser, showToast, state.family, state.profile]
  );

  const leaveFamily = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const family = state.family;
    const profile = state.profile;
    if (!family || !profile) return { ok: false, error: 'You are not currently in a family.' };
    const permission = canLeaveFamily(family.members, profile.uid);
    if (!permission.ok) return permission;

    try {
      if (firebaseUser && !profile.isDemoUser) {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'families', family.id, 'members', profile.uid));
        batch.set(doc(db, 'users', profile.uid), { familyId: '', updatedAt: serverTimestamp() }, { merge: true });
        await batch.commit();
      }
      setState((prev) => ({
        ...prev,
        family: null,
        profile: prev.profile ? { ...prev.profile, familyId: '', updatedAt: new Date().toISOString() } : null,
      }));
      showToast('Left family', 'Your personal tasks and Points were kept.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to leave the family right now.' };
    }
  }, [firebaseUser, showToast, state.family, state.profile]);

  const transferFamilyOwnership = useCallback(async (targetUid: string): Promise<{ ok: boolean; error?: string }> => {
    const family = state.family;
    const profile = state.profile;
    if (!family || !profile) return { ok: false, error: 'You are not currently in a family.' };
    const permission = canTransferOwnership(family.members, profile.uid, targetUid);
    if (!permission.ok) return permission;

    try {
      if (firebaseUser && !profile.isDemoUser) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'families', family.id), { ownerId: targetUid, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'families', family.id, 'members', targetUid), { role: 'admin' });
        batch.update(doc(db, 'families', family.id, 'members', profile.uid), { role: 'member' });
        await batch.commit();
      }
      setState((prev) => ({
        ...prev,
        family: prev.family
          ? {
              ...prev.family,
              ownerId: targetUid,
              members: prev.family.members.map((member) =>
                member.uid === targetUid ? { ...member, role: 'admin' as const } : member.uid === profile.uid ? { ...member, role: 'member' as const } : member
              ),
            }
          : null,
      }));
      showToast('Ownership transferred', 'You can now leave the family if you wish.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to transfer ownership right now.' };
    }
  }, [firebaseUser, showToast, state.family, state.profile]);

  const deleteFamily = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const family = state.family;
    const profile = state.profile;
    if (!family || !profile) return { ok: false, error: 'You are not currently in a family.' };
    if (family.ownerId !== profile.uid) return { ok: false, error: 'Only the family owner can delete this family.' };

    try {
      if (firebaseUser && !profile.isDemoUser) {
        const refs = [
          ...family.members.filter((member) => member.uid !== profile.uid).map((member) => doc(db, 'families', family.id, 'members', member.uid)),
          ...family.sharedTasks.map((task) => doc(db, 'families', family.id, 'sharedTasks', task.id)),
          ...family.challenges.map((challenge) => doc(db, 'families', family.id, 'challenges', challenge.id)),
        ];
        for (let index = 0; index < refs.length; index += 450) {
          const batch = writeBatch(db);
          refs.slice(index, index + 450).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }
        const finalBatch = writeBatch(db);
        finalBatch.delete(doc(db, 'families', family.id, 'members', profile.uid));
        finalBatch.delete(doc(db, 'familyInvites', family.inviteCode));
        finalBatch.delete(doc(db, 'families', family.id));
        finalBatch.set(doc(db, 'users', profile.uid), { familyId: '', updatedAt: serverTimestamp() }, { merge: true });
        await finalBatch.commit();
      }
      setState((prev) => ({
        ...prev,
        family: null,
        profile: prev.profile ? { ...prev.profile, familyId: '', updatedAt: new Date().toISOString() } : null,
      }));
      showToast('Family deleted', 'Your personal tasks and Points were kept.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to delete the family right now.' };
    }
  }, [firebaseUser, showToast, state.family, state.profile]);

  const addSharedTask = useCallback(
    (title: string, listType: SharedFamilyTask['listType'], xpValue = 10, assignedTo?: string) => {
      setState((prev) => {
        if (!prev.family || !prev.profile) return prev;
        const now = new Date().toISOString();
        const item: SharedFamilyTask = {
          id: makeSafeId('stask'),
          familyId: prev.family.id,
          createdBy: prev.profile.uid,
          assignedTo,
          title: title.trim().slice(0, 140),
          listType,
          status: 'todo',
          xpValue,
          createdAt: now,
          updatedAt: now,
        };
        return {
          ...prev,
          family: {
            ...prev.family,
            sharedTasks: [item, ...prev.family.sharedTasks],
            activity: [
              {
                id: makeSafeId('act'),
                memberName: prev.profile.displayName,
                avatarId: prev.profile.avatarId,
                avatarColor: prev.profile.avatarColor,
                message: `Added "${item.title}" to ${listType}`,
                createdAt: now,
              },
              ...prev.family.activity,
            ].slice(0, 30),
          },
        };
      });
    },
    []
  );

  const toggleSharedTask = useCallback(
    (taskId: string) => {
      setState((prev) => {
        if (!prev.family || !prev.profile) return prev;
        const item = prev.family.sharedTasks.find((t) => t.id === taskId);
        if (!item) return prev;
        const willDone = item.status !== 'done';
        const sharedTasks = prev.family.sharedTasks.map((t) =>
          t.id === taskId ? { ...t, status: willDone ? ('done' as const) : ('todo' as const), updatedAt: new Date().toISOString() } : t
        );
        const activity = willDone
          ? [
              {
                id: makeSafeId('act'),
                memberName: prev.profile.displayName,
                avatarId: prev.profile.avatarId,
                avatarColor: prev.profile.avatarColor,
                message: `Finished "${item.title}" (+${item.xpValue} Points)`,
                createdAt: new Date().toISOString(),
              },
              ...prev.family.activity,
            ].slice(0, 30)
          : prev.family.activity;

        let nextState: PersistedState = {
          ...prev,
          family: { ...prev.family, sharedTasks, activity },
        };
        if (willDone && item.xpValue > 0) {
          nextState = appendXpAndCheckBadges(
            nextState,
            item.xpValue,
            `Family ${item.listType}: "${item.title}"`,
            'task',
            `shared_${item.id}`
          );
          window.setTimeout(() => showToast(`+${item.xpValue} Points`, item.title), 20);
        }
        return nextState;
      });
    },
    [showToast]
  );

  const deleteSharedTask = useCallback((taskId: string) => {
    setState((prev) => {
      if (!prev.family) return prev;
      return {
        ...prev,
        family: {
          ...prev.family,
          sharedTasks: prev.family.sharedTasks.filter((t) => t.id !== taskId),
        },
      };
    });
  }, []);

  const addChallenge = useCallback((challenge: Omit<FamilyChallenge, 'id' | 'familyId' | 'createdBy' | 'currentAmount' | 'rewardClaimed' | 'rewardFulfilled' | 'status' | 'progressByMember' | 'createdAt' | 'updatedAt'>) => {
    setState((prev) => {
      if (!prev.family || !prev.profile) return prev;
      const now = new Date().toISOString();
      const created: FamilyChallenge = {
        ...challenge,
        id: makeSafeId('chal'),
        familyId: prev.family.id,
        createdBy: prev.profile.uid,
        currentAmount: 0,
        rewardClaimed: false,
        rewardFulfilled: false,
        status: 'active',
        progressByMember: {},
        localOnly: true,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        family: {
          ...prev.family,
          challenges: [created, ...prev.family.challenges],
        },
      };
    });
    showToast('Challenge launched', challenge.title);
  }, [showToast]);

  const updateLocalChallenge = useCallback((id: string, patch: Pick<FamilyChallenge, 'title' | 'description' | 'deadline' | 'finalReward'>, checkpoint?: FamilyChallenge['milestones'][number]) => {
    setState(prev => {
      const { family, profile } = prev;
      if (!family || !profile || !family.members.some(member => member.uid === profile.uid)) return prev;
      return {
        ...prev,
        family: {
          ...family,
          challenges: family.challenges.map(challenge => {
            if (challenge.id !== id || challenge.status !== 'active' || (!profile.isDemoUser && !challenge.localOnly)) return challenge;
            const milestones = challenge.milestones ?? [];
            if (checkpoint && (checkpoint.target <= challenge.currentAmount || checkpoint.target >= challenge.targetAmount ||
                milestones.some(milestone => milestone.target === checkpoint.target))) return challenge;
            return {
              ...challenge,
              ...patch,
              milestones: checkpoint ? [...milestones, checkpoint].sort((a, b) => a.target - b.target) : milestones,
              updatedAt: new Date().toISOString(),
            };
          }),
        },
      };
    });
  }, []);

  const updateChallengeReward = useCallback(
    (challengeId: string, patch: { rewardClaimed?: boolean; rewardFulfilled?: boolean; milestoneId?: string; milestoneClaimed?: boolean; milestoneFulfilled?: boolean }) => {
      setState((prev) => {
        if (!prev.family) return prev;
        return {
          ...prev,
          family: {
            ...prev.family,
            challenges: prev.family.challenges.map((c) => {
              if (c.id !== challengeId) return c;
              const milestones = patch.milestoneId
                ? c.milestones.map((m) =>
                    m.id === patch.milestoneId
                      ? {
                          ...m,
                          claimed: patch.milestoneClaimed ?? m.claimed,
                          fulfilled: patch.milestoneFulfilled ?? m.fulfilled,
                        }
                      : m
                  )
                : c.milestones;
              return {
                ...c,
                rewardClaimed: patch.rewardClaimed ?? c.rewardClaimed,
                rewardFulfilled: patch.rewardFulfilled ?? c.rewardFulfilled,
                milestones,
                updatedAt: new Date().toISOString(),
              };
            }),
          },
        };
      });
    },
    []
  );

  const updateFamilyRules = useCallback((patch: Partial<FamilyRules>) => {
    setState((prev) => {
      if (!prev.family) return prev;
      return {
        ...prev,
        family: {
          ...prev.family,
          rules: { ...prev.family.rules, ...patch },
        },
      };
    });
    showToast('Family rules updated');
  }, [showToast]);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  // --- Data Controls (Export / Clear Sample / Delete All) ---
  const addPersonalList = useCallback((title: string, description = '') => {
    if (!state.profile) return;
    const now = new Date().toISOString();
    const list: PersonalList = { id: makeSafeId('list'), ownerId: state.profile.uid, title: title.trim().slice(0, 100), description: description.trim().slice(0, 500), entries: [], createdAt: now, updatedAt: now };
    setState(prev => ({ ...prev, personalLists: [list, ...prev.personalLists] }));
    if (firebaseUser && !state.profile.isDemoUser) void setDoc(doc(db, 'users', firebaseUser.uid, 'personalLists', list.id), { ownerId: firebaseUser.uid, title: list.title, description: list.description, entries: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return list.id;
  }, [firebaseUser, state.profile]);

  const updatePersonalList = useCallback((id: string, patch: Partial<Pick<PersonalList, 'title' | 'description'>>) => {
    const current = state.personalLists.find(list => list.id === id);
    if (!current) return;
    const next = { ...current, ...patch, title: patch.title?.trim().slice(0, 100) ?? current.title, description: patch.description?.trim().slice(0, 500) ?? current.description, updatedAt: new Date().toISOString() };
    setState(prev => ({ ...prev, personalLists: prev.personalLists.map(list => list.id === id ? next : list) }));
    if (firebaseUser && !state.profile?.isDemoUser) void setDoc(doc(db, 'users', firebaseUser.uid, 'personalLists', id), { ownerId: firebaseUser.uid, title: next.title, description: next.description, entries: next.entries, createdAt: new Date(next.createdAt), updatedAt: serverTimestamp() }, { merge: true });
  }, [firebaseUser, state.personalLists, state.profile?.isDemoUser]);

  const deletePersonalList = useCallback((id: string) => {
    setState(prev => ({ ...prev, personalLists: prev.personalLists.filter(list => list.id !== id) }));
    if (firebaseUser && !state.profile?.isDemoUser) void deleteDoc(doc(db, 'users', firebaseUser.uid, 'personalLists', id));
  }, [firebaseUser, state.profile?.isDemoUser]);

  const addPersonalListEntry = useCallback((listId: string, title: string, description = '', status?: PersonalListEntry['status']) => {
    if (!state.profile) return;
    const now = new Date().toISOString();
    const entry: PersonalListEntry = { id: makeSafeId('entry'), listId, ownerId: state.profile.uid, title: title.trim().slice(0, 140), description: description.trim().slice(0, 5000), ...(status ? { status } : {}), createdAt: now, updatedAt: now };
    setState(prev => ({ ...prev, personalLists: prev.personalLists.map(list => list.id === listId ? { ...list, entries: [...list.entries, entry], updatedAt: now } : list) }));
    return entry.id;
  }, [state.profile]);

  const updatePersonalListEntry = useCallback((listId: string, entryId: string, patch: Partial<Pick<PersonalListEntry, 'title' | 'description' | 'status'>>) => {
    const now = new Date().toISOString();
    setState(prev => ({ ...prev, personalLists: prev.personalLists.map(list => list.id !== listId ? list : { ...list, updatedAt: now, entries: list.entries.map(entry => entry.id !== entryId ? entry : { ...entry, ...patch, title: patch.title?.trim().slice(0, 140) ?? entry.title, description: patch.description?.trim().slice(0, 5000) ?? entry.description, updatedAt: now }) }) }));
  }, []);

  const deletePersonalListEntry = useCallback((listId: string, entryId: string) => {
    setState(prev => ({ ...prev, personalLists: prev.personalLists.map(list => list.id === listId ? { ...list, entries: list.entries.filter(entry => entry.id !== entryId), updatedAt: new Date().toISOString() } : list) }));
  }, []);

  const addPersonalNote = useCallback((title: string, body = '') => {
    if (!state.profile) return;
    const now = new Date().toISOString();
    const note: PersonalNote = { id: makeSafeId('note'), ownerId: state.profile.uid, title: title.trim().slice(0, 140), body: body.trim().slice(0, 10000), createdAt: now, updatedAt: now };
    setState(prev => ({ ...prev, personalNotes: [note, ...prev.personalNotes] }));
    if (firebaseUser && !state.profile.isDemoUser) void setDoc(doc(db, 'users', firebaseUser.uid, 'personalNotes', note.id), { ownerId: firebaseUser.uid, title: note.title, body: note.body, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return note.id;
  }, [firebaseUser, state.profile]);

  const updatePersonalNote = useCallback((id: string, patch: Partial<Pick<PersonalNote, 'title' | 'body'>>) => {
    const current = state.personalNotes.find(note => note.id === id);
    if (!current) return;
    const next = { ...current, ...patch, title: patch.title?.trim().slice(0, 140) ?? current.title, body: patch.body?.slice(0, 10000) ?? current.body, updatedAt: new Date().toISOString() };
    setState(prev => ({ ...prev, personalNotes: prev.personalNotes.map(note => note.id === id ? next : note) }));
    if (firebaseUser && !state.profile?.isDemoUser) void setDoc(doc(db, 'users', firebaseUser.uid, 'personalNotes', id), { ownerId: firebaseUser.uid, title: next.title, body: next.body, createdAt: new Date(next.createdAt), updatedAt: serverTimestamp() }, { merge: true });
  }, [firebaseUser, state.personalNotes, state.profile?.isDemoUser]);

  const deletePersonalNote = useCallback((id: string) => {
    setState(prev => ({ ...prev, personalNotes: prev.personalNotes.filter(note => note.id !== id) }));
    if (firebaseUser && !state.profile?.isDemoUser) void deleteDoc(doc(db, 'users', firebaseUser.uid, 'personalNotes', id));
  }, [firebaseUser, state.profile?.isDemoUser]);

  const clearSampleData = useCallback(() => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !t.isDemo),
      goals: prev.goals.filter((g) => !g.isDemo),
      habits: prev.habits.filter((h) => !h.isDemo),
      family: prev.family
        ? {
            ...prev.family,
            sharedTasks: prev.family.sharedTasks.filter((t) => !t.isDemo),
            challenges: prev.family.challenges.filter((c) => !c.isDemo),
          }
        : null,
    }));
    showToast('Sample data removed');
  }, [showToast]);

  const exportUserDataJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dayquest-export-${getTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Export downloaded');
  }, [showToast, state]);

  const deleteAllData = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setState({
      profile: null,
      preferences: createDefaultPreferences(),
      categories: DEFAULT_CATEGORIES,
      tasks: [],
      goals: [],
      habits: [],
      focusSessions: [],
      timer: createDefaultTimer(),
      xpTransactions: [],
      family: null,
      notifications: [],
      personalLists: [],
      personalNotes: [],
    });
    showToast('All local data erased');
  }, [showToast]);

  const hasDemoData = useMemo(
    () =>
      state.tasks.some((t) => t.isDemo) ||
      state.goals.some((g) => g.isDemo) ||
      state.habits.some((h) => h.isDemo),
    [state.goals, state.habits, state.tasks]
  );

  const unreadNotifications = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  return {
    ...state,
    firebaseUser,
    authReady,
    syncMessage,
    personalDataAvailable,
    toast,
    hasDemoData,
    unreadNotifications,
    showToast,
    startDemoMode,
    loginWithGoogle,
    logout,
    updateProfile,
    updatePreferences,
    addTask,
    addTasks,
    updateTask,
    deleteTask,
    duplicateTask,
    toggleTaskComplete,
    updateTaskProgress,
    toggleSubtask,
    postponeTaskToTomorrow,
    applyAiSuggestedTasks,
    addCategory,
    addGoal,
    updateGoalProgress,
    updateGoal,
    toggleMilestone,
    deleteGoal,
    addHabit,
    updateHabitDetails,
    incrementHabit,
    toggleHabitPause,
    deleteHabit,
    updateTimer,
    completeFocusSession,
    createFamily,
    joinFamilyByCode,
    leaveFamily,
    transferFamilyOwnership,
    deleteFamily,
    addSharedTask,
    toggleSharedTask,
    deleteSharedTask,
    addChallenge,
    updateLocalChallenge,
    updateChallengeReward,
    updateFamilyRules,
    markAllNotificationsRead,
    clearSampleData,
    exportUserDataJson,
    deleteAllData,
    addPersonalList,
    updatePersonalList,
    deletePersonalList,
    addPersonalListEntry,
    updatePersonalListEntry,
    deletePersonalListEntry,
    addPersonalNote,
    updatePersonalNote,
    deletePersonalNote,
    notify,
  };
}

export type DayQuestStore = ReturnType<typeof useDayQuestStore>;
