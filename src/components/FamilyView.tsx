import { DialogSheet } from './DialogSheet';
import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, ShieldCheck, Trash2, Trophy, Users, X } from 'lucide-react';
import { UserAvatar } from './AvatarBadgeArt';
import { addDaysIso, getTodayIso } from '../data/seedData';
import type { FamilyChallenge, FamilyRules, FamilySpace, SharedFamilyTask, UserProfile } from '../types/dayquest';

interface Props {
  profile: UserProfile;
  family: FamilySpace | null;
  onCreateFamily: (name: string) => void;
  onJoinFamily: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onLeaveFamily: () => Promise<{ ok: boolean; error?: string }>;
  onTransferOwnership: (targetUid: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteFamily: () => Promise<{ ok: boolean; error?: string }>;
  onAddSharedTask: (title: string, listType: SharedFamilyTask['listType'], xpValue?: number, assignedTo?: string) => void;
  onToggleSharedTask: (id: string) => void;
  onDeleteSharedTask: (id: string) => void;
  onAddChallenge: (ch: Omit<FamilyChallenge, 'id' | 'familyId' | 'createdBy' | 'currentAmount' | 'rewardClaimed' | 'rewardFulfilled' | 'status' | 'progressByMember' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateChallengeReward: (
    challengeId: string,
    patch: { rewardClaimed?: boolean; rewardFulfilled?: boolean; milestoneId?: string; milestoneClaimed?: boolean; milestoneFulfilled?: boolean }
  ) => void;
  onUpdateLocalChallenge: (id: string, patch: Pick<FamilyChallenge, 'title' | 'description' | 'deadline' | 'finalReward'>, checkpoint?: FamilyChallenge['milestones'][number]) => void;
  onUpdateRules: (patch: Partial<FamilyRules>) => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
}

type FamilyTab = 'challenges' | 'shared' | 'leaderboard' | 'rules';

export const FamilyView: React.FC<Props> = ({
  profile,
  family,
  onCreateFamily,
  onJoinFamily,
  onLeaveFamily,
  onTransferOwnership,
  onDeleteFamily,
  onAddSharedTask,
  onToggleSharedTask,
  onDeleteSharedTask,
  onAddChallenge,
  onUpdateChallengeReward,
  onUpdateLocalChallenge,
  onUpdateRules,
  onUpdateProfile,
}) => {
  const [tab, setTab] = useState<FamilyTab>('challenges');
  const [newFamilyName, setNewFamilyName] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [familyActionError, setFamilyActionError] = useState('');
  const [transferTarget, setTransferTarget] = useState('');

  // Shared item form
  const [itemTitle, setItemTitle] = useState('');
  const [itemType, setItemType] = useState<SharedFamilyTask['listType']>('grocery');
  const [itemAssignee, setItemAssignee] = useState('');

  // Leaderboard period
  const [lbPeriod, setLbPeriod] = useState<'weekly' | 'monthly' | 'all'>('weekly');

  // Challenge creator modal
  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState<FamilyChallenge | null>(null);
  const [checkpointTarget, setCheckpointTarget] = useState('');
  const [checkpointReward, setCheckpointReward] = useState('');
  const [challengeError, setChallengeError] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cMode, setCMode] = useState<'cooperative' | 'individual'>('cooperative');
  const [cType, setCType] = useState<FamilyChallenge['type']>('xp_race');
  const [cTarget, setCTarget] = useState('');
  const [cReward, setCReward] = useState('');
  const [cDeadline, setCDeadline] = useState(addDaysIso(14));

  const rankedMembers = useMemo(() => {
    if (!family) return [];
    return family.members
      .filter((m) => !m.optOutLeaderboard)
      .slice()
      .sort((a, b) => {
        const va = lbPeriod === 'weekly' ? a.weeklyXp : lbPeriod === 'monthly' ? a.monthlyXp : a.totalXp;
        const vb = lbPeriod === 'weekly' ? b.weeklyXp : lbPeriod === 'monthly' ? b.monthlyXp : b.totalXp;
        return vb - va;
      });
  }, [family, lbPeriod]);

  const currentMember = family?.members.find((member) => member.uid === profile.uid);
  const isFamilyAdmin = currentMember?.role === 'admin';
  const isFamilyOwner = family?.ownerId === profile.uid;

  const handleLeaveFamily = async () => {
    setFamilyActionError('');
    if (!window.confirm('Leave this family? Your personal tasks and Points will stay with you.')) return;
    const result = await onLeaveFamily();
    if (!result.ok) setFamilyActionError(result.error || 'Could not leave the family.');
  };

  const handleTransferOwnership = async () => {
    setFamilyActionError('');
    if (!transferTarget) return;
    const target = family?.members.find((member) => member.uid === transferTarget);
    if (!target || !window.confirm(`Transfer family ownership to ${target.displayName}?`)) return;
    const result = await onTransferOwnership(transferTarget);
    if (!result.ok) setFamilyActionError(result.error || 'Could not transfer ownership.');
    else setTransferTarget('');
  };

  const handleDeleteFamily = async () => {
    setFamilyActionError('');
    if (!window.confirm('Delete this family permanently? Shared lists, challenges, invitations, and family membership will be removed. Your personal tasks and Points will stay.')) return;
    const result = await onDeleteFamily();
    if (!result.ok) setFamilyActionError(result.error || 'Could not delete the family.');
  };

  if (!family) {
    return (
      <div className="max-w-xl mx-auto py-8 space-y-6 animate-dq-fade-up dq-stagger">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300">
            <Users className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Family space
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Share groceries, chores, friendly challenges, and rewards while keeping your personal tasks private.
          </p>
        </div>

        <div className="dq-card p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Create a family space</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newFamilyName.trim()) return;
              onCreateFamily(newFamilyName);
              setNewFamilyName('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newFamilyName}
              onChange={(e) => setNewFamilyName(e.target.value)}
              placeholder="e.g., Home Team"
              maxLength={80}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
            />
            <button type="submit" className="min-h-[44px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">
              Create
            </button>
          </form>
        </div>

        <div className="dq-card p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Join with invite code</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setJoinError('');
              const res = await onJoinFamily(inviteInput);
              if (!res.ok) setJoinError(res.error || 'Could not join.');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="DAYQ-2026"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-mono uppercase"
            />
            <button type="submit" className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
              Join
            </button>
          </form>
          {joinError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{joinError}</p>}
        </div>
      </div>
    );
  }

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(family.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCreateSharedItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim()) return;
    onAddSharedTask(itemTitle.trim(), itemType, itemType === 'grocery' ? 5 : 15, itemAssignee || undefined);
    setItemTitle('');
  };

  const openChallengeEditor = (challenge?: FamilyChallenge) => {
    setEditingChallenge(challenge ?? null);
    setCTitle(challenge?.title ?? '');
    setCDesc(challenge?.description ?? '');
    setCMode(challenge?.mode ?? 'cooperative');
    setCType(challenge?.type ?? 'xp_race');
    setCTarget(challenge ? String(challenge.targetAmount) : '');
    setCReward(challenge?.finalReward ?? '');
    setCDeadline(challenge?.deadline ?? addDaysIso(14));
    setCheckpointTarget('');
    setCheckpointReward('');
    setChallengeError('');
    setShowChallengeModal(true);
  };

  const handleCreateChallenge = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(cTarget);
    if (!cTitle.trim() || !Number.isSafeInteger(target) || target < (editingChallenge ? 1 : 10)) return;
    const checkpointAmount = Number(checkpointTarget);
    const addingCheckpoint = Boolean(checkpointTarget || checkpointReward.trim());
    if (addingCheckpoint && (!Number.isSafeInteger(checkpointAmount) ||
        checkpointAmount <= (editingChallenge?.currentAmount ?? 0) || checkpointAmount >= target ||
        editingChallenge?.milestones?.some(milestone => milestone.target === checkpointAmount) ||
        !checkpointReward.trim())) {
      setChallengeError('Enter a unique checkpoint above current progress and below the final target, plus a reward.');
      return;
    }
    const checkpoint = addingCheckpoint ? {
      id: `ms_${Date.now()}`, target: checkpointAmount, reward: checkpointReward.trim().slice(0, 140),
      reached: false, claimed: false, fulfilled: false,
    } : undefined;
    const details = {
      title: cTitle.trim().slice(0, 120),
      description: cDesc.trim().slice(0, 600),
      deadline: cDeadline,
      finalReward: cReward.trim().slice(0, 140) || 'Family choice activity',
    };
    if (editingChallenge) {
      onUpdateLocalChallenge(editingChallenge.id, details, checkpoint);
    } else {
      onAddChallenge({
        ...details,
        mode: cMode,
        type: cType,
        targetAmount: target,
        unit: cType === 'focus_minutes' ? 'minutes' : cType === 'task_count' ? 'tasks' : 'Points',
        startDate: getTodayIso(),
        rulesFrozen: true,
        milestones: checkpoint ? [checkpoint] : [],
      });
    }
    setCTitle('');
    setCDesc('');
    setCTarget('');
    setCReward('');
    setShowChallengeModal(false);
  };

  return (
    <div className="space-y-5 animate-dq-fade-up">
      {/* Header with members & invite code */}
      <div className="dq-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {family.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {family.members.length} {family.members.length === 1 ? 'member' : 'members'}
          </p>
          <div className="mt-3 flex items-center -space-x-2">
            {family.members.map((m) => (
              <UserAvatar
                key={m.uid}
                avatarId={m.avatarId}
                color={m.avatarColor}
                name={m.displayName}
                size="sm"
                className="ring-2 ring-white dark:ring-[#161B22]"
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyInvite}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span aria-live="polite">{copiedCode ? 'Invite code copied' : 'Copy invite code'}</span>
          </button>
          <button
            type="button"
            onClick={() => openChallengeEditor()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>New challenge</span>
          </button>
        </div>
      </div>

      <details className="dq-card p-4 space-y-3">
        <summary className="min-h-10 cursor-pointer content-center text-sm font-semibold">Manage membership</summary>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Personal tasks and Points stay with your account.</p>
          </div>
          <button type="button" onClick={handleLeaveFamily} className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
            Leave family
          </button>
        </div>
        {isFamilyAdmin && family.members.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            <label htmlFor="transfer-family-owner" className="text-xs text-slate-600 dark:text-slate-300">Transfer ownership</label>
            <select id="transfer-family-owner" value={transferTarget} onChange={(e) => setTransferTarget(e.target.value)} className="min-h-[40px] flex-1 min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm">
              <option value="">Choose a member</option>
              {family.members.filter((member) => member.uid !== profile.uid).map((member) => (
                <option key={member.uid} value={member.uid}>{member.displayName}</option>
              ))}
            </select>
            <button type="button" disabled={!transferTarget} onClick={handleTransferOwnership} className="min-h-[40px] rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white enabled:hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">
              Transfer
            </button>
          </div>
        )}
        {isFamilyOwner && (
          <div className="border-t border-rose-100 dark:border-rose-900/40 pt-3">
            <button type="button" onClick={handleDeleteFamily} className="min-h-[40px] rounded-xl border border-rose-300 dark:border-rose-800 px-3 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20">
              Delete family
            </button>
          </div>
        )}
        {familyActionError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{familyActionError}</p>}
      </details>

      {/* Tabs */}
      <div role="tablist" aria-label="Family sections" className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 overflow-x-auto max-w-full">
        {([
          ['challenges', 'Challenges'],
          ['shared', 'Shared Lists'],
          ['leaderboard', 'Standings'],
          ['rules', 'Rules'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === key
                ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* CHALLENGES */}
      {tab === 'challenges' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {family.challenges.map((ch) => {
            const pct = Math.min(100, Math.round((ch.currentAmount / Math.max(1, ch.targetAmount)) * 100));
            return (
              <article key={ch.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {ch.mode} · {ch.status}{ch.rulesFrozen ? ' · Rules locked' : ''}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {ch.title}
                    </h2>
                    {ch.description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{ch.description}</p>}
                  </div>
                  {(profile.isDemoUser || ch.localOnly) && currentMember && ch.status === 'active' ? (
                    <button type="button" aria-label={`Edit challenge ${ch.title}`} onClick={() => openChallengeEditor(ch)} className="dq-button-secondary min-h-11 shrink-0 rounded-xl border px-3 text-sm">Edit</button>
                  ) : <Trophy className="h-5 w-5 text-amber-600 shrink-0" />}
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {ch.currentAmount.toLocaleString()} / {ch.targetAmount.toLocaleString()} {ch.unit}
                    </span>
                    <span className="font-mono text-slate-500">{pct}% · due {ch.deadline}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {/* Member breakdown */}
                <div className="space-y-2">
                  {family.members.map((m) => {
                    const contrib = ch.progressByMember[m.uid] || 0;
                    const mpct = Math.min(100, Math.round((contrib / Math.max(1, ch.targetAmount)) * 100));
                    return (
                      <div key={m.uid} className="flex items-center gap-2.5 text-xs">
                        <UserAvatar avatarId={m.avatarId} color={m.avatarColor} name={m.displayName} size="xs" />
                        <span className="w-16 truncate font-medium text-slate-700 dark:text-slate-300">{m.displayName}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${mpct}%`, backgroundColor: m.avatarColor }} />
                        </div>
                        <span className="font-mono tabular-nums text-slate-500 min-w-[82px] whitespace-nowrap shrink-0 text-right">
                          {contrib} {ch.unit === 'minutes' ? 'min' : ch.unit}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Milestones & Final Reward */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                  {(ch.milestones ?? []).map((ms) => (
                    <div key={ms.id} className="flex items-center justify-between gap-2">
                      <span className={ms.reached ? 'text-teal-700 dark:text-teal-400 font-medium' : 'text-slate-500'}>
                        {ms.target.toLocaleString()} {ch.unit}: {ms.reward}
                      </span>
                      {ms.reached && !ms.fulfilled ? (
                        <button
                          type="button"
                          onClick={() => onUpdateChallengeReward(ch.id, { milestoneId: ms.id, milestoneClaimed: true, milestoneFulfilled: true })}
                          className="rounded-lg border border-teal-300 dark:border-teal-700 px-2 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-300"
                        >
                          Mark fulfilled
                        </button>
                      ) : ms.fulfilled ? (
                        <span className="text-slate-400">Fulfilled</span>
                      ) : null}
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 pt-1 font-medium text-slate-800 dark:text-slate-200">
                    <span>Final reward: {ch.finalReward}</span>
                    {ch.status === 'completed' && !ch.rewardFulfilled && (
                      <button
                        type="button"
                        onClick={() => onUpdateChallengeReward(ch.id, { rewardClaimed: true, rewardFulfilled: true })}
                        className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Claim reward
                      </button>
                    )}
                    {ch.rewardFulfilled && <span className="text-teal-600">Claimed</span>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* SHARED LISTS (Groceries, Chores, Tasks) */}
      {tab === 'shared' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <form onSubmit={handleCreateSharedItem} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 flex flex-wrap gap-2">
              <input
                type="text"
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                placeholder="Add shared grocery, chore, or task…"
                className="flex-1 min-w-[180px] min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              />
              <select value={itemType} onChange={(e) => setItemType(e.target.value as SharedFamilyTask['listType'])} aria-label="List type" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm">
                <option value="grocery">Grocery</option>
                <option value="chore">Chore</option>
                <option value="task">Task</option>
                <option value="checklist">Checklist</option>
              </select>
              <select value={itemAssignee} onChange={(e) => setItemAssignee(e.target.value)} aria-label="Assign member" className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm">
                <option value="">Anyone</option>
                {family.members.map((m) => (
                  <option key={m.uid} value={m.uid}>{m.displayName}</option>
                ))}
              </select>
              <button type="submit" className="min-h-[42px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">
                Add
              </button>
            </form>

            <div className="space-y-2.5">
              {family.sharedTasks.map((item) => {
                const assignee = family.members.find((m) => m.uid === item.assignedTo);
                const done = item.status === 'done';
                return (
                  <div key={item.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onToggleSharedTask(item.id)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${done ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                        {done && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-sm font-medium truncate ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 capitalize">
                          {item.listType}{assignee ? ` · ${assignee.displayName}` : ''} · {item.xpValue} Points
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete "${item.title}"`}
                      onClick={() => onDeleteSharedTask(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent family activity feed */}
          <aside className="lg:col-span-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent activity
            </h2>
            <ul className="space-y-3">
              {family.activity.slice(0, 8).map((act) => (
                <li key={act.id} className="flex items-start gap-2.5 text-xs">
                  <UserAvatar avatarId={act.avatarId} color={act.avatarColor} name={act.memberName} size="xs" />
                  <p className="text-slate-600 dark:text-slate-300 leading-snug">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{act.memberName}</span> {act.message}
                  </p>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}

      {/* LEADERBOARD (with opt-out respected) */}
      {tab === 'leaderboard' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(['weekly', 'monthly', 'all'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setLbPeriod(p)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize ${
                    lbPeriod === p ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {p === 'all' ? 'All time' : p}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.optOutLeaderboard}
                onChange={(e) => onUpdateProfile({ optOutLeaderboard: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Opt out of rankings (cooperative only)</span>
            </label>
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] divide-y divide-slate-100 dark:divide-slate-800">
            {rankedMembers.map((m, idx) => {
              const score = lbPeriod === 'weekly' ? m.weeklyXp : lbPeriod === 'monthly' ? m.monthlyXp : m.totalXp;
              return (
                <div key={m.uid} className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 font-mono text-sm font-semibold tabular-nums text-slate-400">
                      {idx + 1}
                    </span>
                    <UserAvatar avatarId={m.avatarId} color={m.avatarColor} name={m.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {m.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Level {m.level} · {m.selectedTitle}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {score.toLocaleString()} Points
                  </span>
                </div>
              );
            })}
          </div>
          {family.members.some((m) => m.optOutLeaderboard) && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {family.members.filter((m) => m.optOutLeaderboard).length} member(s) participate cooperatively without appearing in rankings.
            </p>
          )}
        </div>
      )}

      {/* FAMILY RULES */}
      {tab === 'rules' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-6 space-y-5 max-w-2xl">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold">Family scoring rules</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Agreed rules apply transparently. Active challenges keep their starting rules frozen.
              </p>
            </div>
          </div>

          <div className="space-y-4 text-sm">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span>Allow partial-completion Points awards</span>
              <input
                type="checkbox"
                checked={family.rules.allowPartialXp}
                onChange={(e) => onUpdateRules({ allowPartialXp: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span>Allow focus session Points alongside task Points</span>
              <input
                type="checkbox"
                checked={family.rules.allowFocusXpWithTask}
                onChange={(e) => onUpdateRules({ allowFocusXpWithTask: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span>Enable missed required-habit penalties</span>
              <input
                type="checkbox"
                checked={family.rules.missedHabitPenaltyEnabled}
                onChange={(e) => onUpdateRules({ missedHabitPenaltyEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span>Daily Points limit (0 = unlimited)</span>
              <input
                type="number"
                min={0}
                max={2000}
                value={family.rules.dailyXpCap}
                onChange={(e) => onUpdateRules({ dailyXpCap: Math.max(0, Number(e.target.value) || 0) })}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm tabular-nums text-right"
              />
            </label>
          </div>
        </div>
      )}

      {/* New challenge modal */}
      <DialogSheet open={showChallengeModal} onClose={() => setShowChallengeModal(false)} label={editingChallenge ? 'Edit family challenge' : 'New family challenge'} className="max-w-md p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold">{editingChallenge ? 'Edit challenge' : 'Launch challenge'}</h2>
              <button type="button" aria-label="Close" onClick={() => setShowChallengeModal(false)} className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateChallenge} className="space-y-3">
              {!profile.isDemoUser && <p className="text-sm text-slate-600 dark:text-slate-300">New challenges and checkpoints are saved on this device.</p>}
              <label className="dq-field-label">Challenge name
                <input required data-initial-focus type="text" value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="e.g., Spring Reading Sprint" className="dq-field" />
              </label>
              <label className="dq-field-label">Description (optional)
                <textarea rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} className="dq-field py-2" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="dq-field-label min-w-0">Mode
                <select disabled={Boolean(editingChallenge)} value={cMode} onChange={(e) => setCMode(e.target.value as 'cooperative' | 'individual')} className="dq-field">
                  <option value="cooperative">Cooperative</option>
                  <option value="individual">Individual race</option>
                </select>
                </label>
                <label className="dq-field-label min-w-0">Measure
                <select disabled={Boolean(editingChallenge)} value={cType} onChange={(e) => setCType(e.target.value as FamilyChallenge['type'])} className="dq-field">
                  <option value="xp_race">Points race</option>
                  <option value="task_count">Task count</option>
                  <option value="focus_minutes">Focus minutes</option>
                </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="dq-field-label min-w-0">
                  {cType === 'focus_minutes' ? 'Focus minutes target' : cType === 'task_count' ? 'Tasks target' : 'Points target'}
                  <input required disabled={Boolean(editingChallenge)} type="number" min={10} max={1000000} value={cTarget} onChange={(e) => setCTarget(e.target.value)} placeholder={cType === 'xp_race' ? '2000' : cType === 'task_count' ? '20' : '120'} className="dq-field tabular-nums" />
                </label>
                <label className="dq-field-label min-w-0">Deadline
                  <input type="date" value={cDeadline} onChange={(e) => setCDeadline(e.target.value)} className="dq-field" />
                </label>
              </div>
              <label className="dq-field-label">Final reward (optional)
                <input type="text" value={cReward} onChange={(e) => setCReward(e.target.value)} placeholder="e.g., Family movie night" className="dq-field" />
              </label>
              <details className="space-y-2">
                <summary className="dq-field-label min-h-11 cursor-pointer content-center">Add a checkpoint (optional)</summary>
                <label className="dq-field-label">Progress at checkpoint ({editingChallenge?.unit || (cType === 'focus_minutes' ? 'minutes' : cType === 'task_count' ? 'tasks' : 'Points')})
                  <input type="number" min={1} value={checkpointTarget} onChange={event => setCheckpointTarget(event.target.value)} className="dq-field" />
                </label>
                <label className="dq-field-label">Checkpoint reward
                  <input maxLength={140} value={checkpointReward} onChange={event => setCheckpointReward(event.target.value)} placeholder="e.g., Pick a family game" className="dq-field" />
                </label>
              </details>
              {challengeError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{challengeError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowChallengeModal(false)} className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm">Cancel</button>
                <button type="submit" className="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800">{editingChallenge ? 'Save changes' : 'Launch'}</button>
              </div>
            </form>
      </DialogSheet>
    </div>
  );
};
