export type NavTab = 'today' | 'tasks' | 'calendar' | 'goals' | 'family' | 'personal';

export type ThemeMode = 'light' | 'dark' | 'system';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'archived';

export type PersonalEntryStatus = 'todo' | 'in_progress' | 'done';

export interface PersonalListEntry {
  id: string;
  listId: string;
  ownerId: string;
  title: string;
  description: string;
  status?: PersonalEntryStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalList {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  entries: PersonalListEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PersonalNote {
  id: string;
  ownerId: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';

export type AiPermission = 'ask' | 'automatic' | 'never';
export type AiPermissionCategory = 'personalTasks' | 'goalsHabits' | 'listsNotes' | 'familyActivities' | 'modifyItems' | 'planDay';
export type AiPermissions = Record<AiPermissionCategory, AiPermission>;

export type GoalHorizon = 'daily' | 'weekly' | 'monthly' | 'long_term';

export type BadgeRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type XpSourceType =
  | 'task'
  | 'partial'
  | 'focus'
  | 'goal'
  | 'milestone'
  | 'habit'
  | 'penalty'
  | 'challenge'
  | 'adjustment';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  isDefault?: boolean;
}

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  notes?: string;
  categoryId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string; // YYYY-MM-DD or '' for inbox
  startTime?: string; // HH:MM
  endTime?: string; // HH:MM
  estimatedMinutes: number;
  locked?: boolean;
  xpValue: number;
  xpAwarded: number; // Cumulative XP already awarded to prevent double-counting
  targetAmount?: number;
  currentAmount?: number;
  unit?: string;
  subtasks: Subtask[];
  goalId?: string;
  recurrence: RecurrenceType;
  recurrenceDays?: number[]; // 0=Sun..6=Sat for custom
  reminderTime?: string; // HH:MM
  assignedMemberId?: string;
  visibility: 'private' | 'family';
  isInbox: boolean;
  isTopThree?: boolean;
  isPrivateReligious?: boolean;
  completedAt?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GoalMilestone {
  id: string;
  title: string;
  targetAmount?: number;
  deadline?: string;
  xpReward: number;
  completed: boolean;
  completedAt?: string;
}

export interface Goal {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  categoryId: string;
  horizon: GoalHorizon;
  startDate: string;
  deadline: string;
  targetAmount: number;
  currentAmount: number;
  unit: string;
  milestones: GoalMilestone[];
  notes?: string;
  isPrivateReligious?: boolean;
  xpReward: number;
  status: 'active' | 'paused' | 'completed';
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type HabitSettings = Pick<Habit, 'title' | 'unit' | 'categoryId' | 'scheduleType' | 'daysOfWeek' |
  'weeklyTarget' | 'dailyTarget' | 'restDays' | 'paused' | 'graceDays' | 'required' |
  'missedPenaltyXp' | 'xpReward' | 'isPrivateReligious'>;

export interface Habit {
  id: string;
  ownerId: string;
  title: string;
  categoryId: string;
  scheduleType: 'daily' | 'weekly_target' | 'custom_days';
  daysOfWeek: number[]; // 0=Sun..6=Sat
  weeklyTarget: number;
  dailyTarget: number;
  unit: string;
  todayProgress: number;
  completionDates: string[]; // YYYY-MM-DD
  restDays: number[]; // 0=Sun..6=Sat
  paused: boolean;
  graceDays: number;
  required: boolean;
  missedPenaltyXp: number;
  penalizedDates: string[]; // Prevents duplicate penalty deductions
  xpReward: number;
  isPrivateReligious?: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  ownerId: string;
  taskId?: string;
  taskTitle?: string;
  focusMinutes: number;
  breakMinutes: number;
  xpEarned: number;
  completedAt: string;
}

export interface ActiveTimerState {
  phase: 'focus' | 'short_break' | 'long_break';
  running: boolean;
  targetEndTimestamp: number | null; // Epoch ms for reload-proof countdown
  remainingSecondsWhenPaused: number;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  completedSessionsInCycle: number;
  autoTransition: boolean;
  soundEnabled: boolean;
  selectedTaskId: string;
}

export interface XpTransaction {
  id: string;
  ownerId: string;
  amount: number;
  reason: string;
  sourceType: XpSourceType;
  sourceId: string; // Idempotency key
  createdAt: string;
}

export interface BadgeDefinition {
  id: string;
  title: string;
  unlockTitle: string;
  description: string;
  rarity: BadgeRarity;
  category: 'tasks' | 'focus' | 'habits' | 'goals' | 'xp' | 'family';
  target: number;
  icon: string;
  accentColor: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  avatarId: string;
  avatarColor: string;
  level: number;
  totalXp: number;
  selectedTitle: string;
  featuredBadgeIds: string[];
  unlockedBadgeIds: string[];
  familyId: string;
  optOutLeaderboard: boolean;
  shareStatsWithFamily: boolean;
  completedTasksCount: number;
  totalFocusMinutes: number;
  currentStreak: number;
  isDemoUser: boolean;
  onboarded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  reduceMotion: boolean;
  timezone: string;
  planningBreak?: number;
  availabilityStart: string; // HH:MM
  availabilityEnd: string; // HH:MM
  quietHoursStart: string;
  quietHoursEnd: string;
  dailyPlanningReminderTime: string;
  notificationsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  soundEnabled: boolean;
  aiDailyLimit: number;
  aiCallsToday: number;
  aiCallsDate: string;
  aiPermissions: AiPermissions;
}

export interface FamilyMember {
  uid: string;
  role: 'admin' | 'member';
  displayName: string;
  avatarId: string;
  avatarColor: string;
  level: number;
  totalXp: number;
  weeklyXp: number;
  monthlyXp: number;
  selectedTitle: string;
  optOutLeaderboard: boolean;
  completedTasksCount: number;
  focusMinutes: number;
  joinedAt: string;
}

export interface SharedFamilyTask {
  id: string;
  familyId: string;
  createdBy: string;
  assignedTo?: string;
  title: string;
  listType: 'task' | 'grocery' | 'chore' | 'checklist';
  status: 'todo' | 'done';
  xpValue: number;
  dueDate?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeMilestone {
  id: string;
  target: number;
  reward: string;
  reached: boolean;
  claimed: boolean;
  fulfilled: boolean;
}

export interface FamilyChallenge {
  id: string;
  familyId: string;
  createdBy: string;
  title: string;
  description: string;
  mode: 'individual' | 'cooperative';
  type: 'xp_race' | 'period_xp' | 'task_count' | 'focus_minutes' | 'habit_streak' | 'shared_project' | 'custom';
  targetAmount: number;
  currentAmount: number;
  unit: string;
  startDate: string;
  deadline: string;
  rulesFrozen: boolean;
  milestones: ChallengeMilestone[];
  finalReward: string;
  rewardClaimed: boolean;
  rewardFulfilled: boolean;
  status: 'active' | 'completed';
  progressByMember: Record<string, number>;
  localOnly?: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyRules {
  allowPartialXp: boolean;
  allowFocusXpWithTask: boolean;
  dailyXpCap: number; // 0 = unlimited
  missedHabitPenaltyEnabled: boolean;
  graceHours: number;
  difficultyScale: {
    trivial: number;
    veryEasy: number;
    easy: number;
    moderate: number;
    difficult: number;
    major: number;
  };
}

export interface FamilyActivity {
  id: string;
  memberName: string;
  avatarId: string;
  avatarColor: string;
  message: string;
  createdAt: string;
}

export interface FamilySpace {
  id: string;
  ownerId: string;
  name: string;
  inviteCode: string;
  rules: FamilyRules;
  members: FamilyMember[];
  sharedTasks: SharedFamilyTask[];
  challenges: FamilyChallenge[];
  activity: FamilyActivity[];
  createdAt: string;
}

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  type: 'reminder' | 'deadline' | 'focus' | 'habit' | 'family' | 'achievement' | 'info';
  read: boolean;
  createdAt: string;
}

export interface AiSuggestedTask {
  title: string;
  categoryId: string;
  priority: TaskPriority;
  dueDate: string;
  startTime: string;
  endTime: string;
  estimatedMinutes: number;
  xpValue: number;
  xpReason?: string;
  targetAmount?: number;
  unit?: string;
  subtasks: string[];
}

export interface AiPlanResponse {
  summary: string;
  conflicts: string[];
  suggestedTasks: AiSuggestedTask[];
  source: 'gemini' | 'rules';
  model?: string;
  cached?: boolean;
}

export interface AiTaskDraft {
  title: string;
  dueDate?: string;
  dueDates?: string[];
  estimatedMinutes?: number;
  startTime?: string;
  endTime?: string;
  visibility?: 'private' | 'family';
}
