import { DialogSheet } from './DialogSheet';
import React, { useMemo, useState } from 'react';
import { Award, Download, LogOut, Monitor, Moon, Sun, Trash2, X } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_OPTIONS, BADGE_CATALOG, RARITY_STYLES } from '../lib/constants';
import { calculateHabitStreak, computeBadgeProgress, computeLevelInfo } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import { BadgeEmblem, UserAvatar } from './AvatarBadgeArt';
import { PWAInstallButton } from '../hooks/usePWAInstall';
import type { AiPermission, AiPermissionCategory, FamilySpace, FocusSession, Goal, Habit, ThemeMode, UserPreferences, UserProfile, XpTransaction } from '../types/dayquest';

interface Props {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  preferences: UserPreferences;
  xpTransactions: XpTransaction[];
  focusSessions: FocusSession[];
  goals: Goal[];
  habits: Habit[];
  family?: FamilySpace | null;
  hasDemoData: boolean;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onClearSampleData: () => void;
  onExportData: () => void;
  onDeleteAllData: () => void;
  onLogout: () => void;
}

export const ProfileModal: React.FC<Props> = ({
  open,
  onClose,
  profile,
  preferences,
  xpTransactions,
  focusSessions,
  goals,
  habits,
  family,
  hasDemoData,
  onUpdateProfile,
  onUpdatePreferences,
  onClearSampleData,
  onExportData,
  onDeleteAllData,
  onLogout,
}) => {
  const [tab, setTab] = useState<'profile' | 'badges' | 'xp' | 'settings'>('profile');
  const [confirmErase, setConfirmErase] = useState(false);

  const today = getTodayIso();
  const levelInfo = computeLevelInfo(profile.totalXp);

  const badgeStats = useMemo(
    () => ({
      completedTasksCount: profile.completedTasksCount,
      focusSessionsCount: focusSessions.length,
      totalFocusMinutes: profile.totalFocusMinutes,
      maxHabitStreak: habits.reduce((m, h) => Math.max(m, calculateHabitStreak(h, today)), profile.currentStreak),
      completedGoalsCount: goals.filter((g) => g.status === 'completed').length,
      completedMilestonesCount: goals.reduce((s, g) => s + g.milestones.filter((m) => m.completed).length, 0),
      totalXp: profile.totalXp,
      completedSharedTasksCount: family ? family.sharedTasks.filter((st) => st.status === 'done').length : 0,
      completedChallengesCount: family ? family.challenges.filter((c) => c.status === 'completed').length : 0,
    }),
    [family, focusSessions.length, goals, habits, profile, today]
  );

  const unlockedTitles = BADGE_CATALOG.filter((b) => profile.unlockedBadgeIds.includes(b.id)).map((b) => b.unlockTitle);

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    const perm = await Notification.requestPermission();
    onUpdatePreferences({ browserNotificationsEnabled: perm === 'granted' });
  };

  const toggleFeaturedBadge = (id: string) => {
    if (!profile.unlockedBadgeIds.includes(id)) return;
    const exists = profile.featuredBadgeIds.includes(id);
    const next = exists
      ? profile.featuredBadgeIds.filter((b) => b !== id)
      : [...profile.featuredBadgeIds, id].slice(0, 3);
    onUpdateProfile({ featuredBadgeIds: next });
  };

  return (
    <DialogSheet open={open} onClose={onClose} label="Profile and settings" className="max-w-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar avatarId={profile.avatarId} color={profile.avatarColor} name={profile.displayName} size="md" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold truncate text-slate-900 dark:text-slate-100">
                {profile.displayName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Level {levelInfo.level} · {profile.totalXp.toLocaleString()} Points · {profile.selectedTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close profile"
            data-initial-focus
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div role="tablist" aria-label="Profile tabs" className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 overflow-x-auto max-w-full">
          {([
            ['profile', 'Profile'],
            ['badges', `Badges (${profile.unlockedBadgeIds.length})`],
              ['xp', 'Points history'],
            ['settings', 'Settings'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                tab === key ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'profile' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium text-slate-700 dark:text-slate-300">Level {levelInfo.level} progress</span>
                <span className="font-mono text-slate-500">{levelInfo.xpIntoLevel} / {levelInfo.xpForNextLevel} Points</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div className="h-full rounded-full bg-teal-600" style={{ width: `${levelInfo.progressPercent}%` }} />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 text-center">
                <div>
                  <p className="font-mono text-lg font-semibold tabular-nums">{profile.completedTasksCount}</p>
                  <p className="text-[11px] text-slate-500">Tasks</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold tabular-nums">{profile.totalFocusMinutes}m</p>
                  <p className="text-[11px] text-slate-500">Focus</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold tabular-nums">{badgeStats.maxHabitStreak}d</p>
                  <p className="text-[11px] text-slate-500">Streak</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Display name
                <input
                  type="text"
                  value={profile.displayName}
                  maxLength={60}
                  onChange={(e) => onUpdateProfile({ displayName: e.target.value })}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Profile title
                <select
                  value={profile.selectedTitle}
                  onChange={(e) => onUpdateProfile({ selectedTitle: e.target.value })}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="Beginner">Beginner</option>
                  {Array.from(new Set(unlockedTitles)).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Avatar color</p>
              <div className="flex flex-wrap gap-2">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={c.name}
                    onClick={() => onUpdateProfile({ avatarColor: c.hex })}
                    className={`h-8 w-8 rounded-xl ${profile.avatarColor === c.hex ? 'ring-2 ring-offset-2 ring-teal-600' : ''}`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Avatar style</p>
              <div className="grid grid-cols-6 sm:grid-cols-8 gap-2">
                {AVATAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-label={opt.label}
                    onClick={() => onUpdateProfile({ avatarId: opt.id })}
                    className={`flex items-center justify-center p-1 rounded-2xl ${
                      profile.avatarId === opt.id ? 'ring-2 ring-teal-600 bg-teal-50 dark:bg-teal-900/20' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <UserAvatar avatarId={opt.id} color={profile.avatarColor} name={profile.displayName} size="sm" />
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.shareStatsWithFamily}
                onChange={(e) => onUpdateProfile({ shareStatsWithFamily: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Share completion &amp; focus stats with my family</span>
            </label>
          </div>
        )}

        {tab === 'badges' && (
          <section aria-label="Achievements" className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">Feature up to three earned badges on your profile.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BADGE_CATALOG.map((badge) => {
              const prog = computeBadgeProgress(badge, badgeStats);
              const unlocked = profile.unlockedBadgeIds.includes(badge.id) || prog.unlocked;
              const featured = profile.featuredBadgeIds.includes(badge.id);
              const rarity = RARITY_STYLES[badge.rarity];
              return (
                <button
                  key={badge.id}
                  type="button"
                  onClick={() => toggleFeaturedBadge(badge.id)}
                  aria-pressed={featured}
                  disabled={!profile.unlockedBadgeIds.includes(badge.id)}
                  className={`dq-card-interactive text-left rounded-2xl border p-3.5 flex items-start gap-3 transition-colors ${
                    unlocked
                      ? featured
                        ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-900/15'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/40'
                      : 'border-slate-200/70 dark:border-slate-800 opacity-70'
                  }`}
                >
                  <BadgeEmblem badge={badge} unlocked={unlocked} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate text-slate-900 dark:text-slate-100">{badge.title}</p>
                      <span className="text-[11px] font-medium shrink-0" style={{ color: rarity.color }}>{rarity.label}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{badge.description}</p>
                    <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                      {Math.min(prog.current, badge.target)} / {badge.target}
                      {featured ? ' · Featured' : unlocked ? ' · Earned' : ' · Locked'}
                    </p>
                  </div>
                </button>
              );
            })}
            </div>
          </section>
        )}

        {tab === 'xp' && (
          <div className="space-y-2">
            {xpTransactions.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No Points entries recorded yet.</p>
            ) : (
              xpTransactions.slice(0, 40).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{tx.reason}</p>
                    <p className="text-slate-500 capitalize mt-0.5">
                      {tx.sourceType} · {tx.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  <span className={`font-mono font-semibold tabular-nums shrink-0 ${tx.amount >= 0 ? 'text-teal-700 dark:text-teal-400' : 'text-rose-600'}`}>
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} Points
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-5 text-sm">
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">Appearance</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['light', 'Light', Sun],
                  ['dark', 'Dark', Moon],
                  ['system', 'System', Monitor],
                ] as [ThemeMode, string, React.ComponentType<{ className?: string }>][]).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdatePreferences({ theme: mode })}
                    className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-medium ${
                      preferences.theme === mode
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-900/25 text-teal-800 dark:text-teal-200'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <section className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-900/10 p-4 space-y-3" aria-label="AI permissions">
                <div><p className="font-semibold">AI permissions</p><p className="text-xs text-slate-500 mt-1">Automatic creation is only for clear, private task requests interpreted by Gemini. Shared tasks and past dates always require review. Lists and edits aren’t available through the assistant yet.</p></div>
                {([['personalTasks','Create and edit personal tasks'],['goalsHabits','Create and edit goals and habits'],['listsNotes','Manage lists and notes'],['familyActivities','Create family activities'],['modifyItems','Modify existing items'],['planDay','Plan or reschedule the day']] as [AiPermissionCategory, string][]).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{label}</span><select aria-label={`${label} permission`} value={preferences.aiPermissions[key]} onChange={(e) => onUpdatePreferences({ aiPermissions: { ...preferences.aiPermissions, [key]: e.target.value as AiPermission } })} className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2"><option value="ask">Always ask</option><option value="automatic">Allow automatically</option><option value="never">Never allow</option></select></label>
                ))}
              </section>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Reduce celebratory animations</span>
                <input
                  type="checkbox"
                  checked={preferences.reduceMotion}
                  onChange={(e) => onUpdatePreferences({ reduceMotion: e.target.checked })}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>In-app reminders</span>
                <input
                  type="checkbox"
                  checked={preferences.notificationsEnabled}
                  onChange={(e) => onUpdatePreferences({ notificationsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p>Browser notifications</p>
                  <p className="text-xs text-slate-500">Free while DayQuest is open (background push requires paid servers).</p>
                </div>
                <button
                  type="button"
                  onClick={requestBrowserNotifications}
                  className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium whitespace-nowrap"
                >
                  {preferences.browserNotificationsEnabled ? 'Enabled' : 'Enable'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label>
                  Quiet hours start
                  <input
                    type="time"
                    value={preferences.quietHoursStart}
                    onChange={(e) => onUpdatePreferences({ quietHoursStart: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                </label>
                <label>
                  Quiet hours end
                  <input
                    type="time"
                    value={preferences.quietHoursEnd}
                    onChange={(e) => onUpdatePreferences({ quietHoursEnd: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <p className="text-xs font-medium text-slate-500">Install &amp; Data</p>
              <div className="flex flex-wrap gap-2">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={onExportData}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium"
                >
                  <Download className="h-4 w-4" />
                  <span>Export JSON</span>
                </button>
                {hasDemoData && (
                  <button
                    type="button"
                    onClick={onClearSampleData}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800 px-4 text-sm font-medium text-amber-800 dark:text-amber-300"
                  >
                    <Award className="h-4 w-4" />
                    <span>Remove sample data</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </button>

                {!confirmErase ? (
                  <button
                    type="button"
                    onClick={() => setConfirmErase(true)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-medium text-rose-600 dark:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete all data</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllData();
                      setConfirmErase(false);
                      onClose();
                    }}
                    className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white"
                  >
                    Confirm permanent erase
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
    </DialogSheet>
  );
};
