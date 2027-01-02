import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckSquare,
  Plus,
  Sparkles,
  Sun,
  Target,
  Timer,
  Users,
  NotebookTabs,
} from 'lucide-react';
import { useDayQuestStore } from './hooks/useDayQuestStore';
import { OfflineIndicator } from './hooks/usePWAInstall';
import { OnboardingView } from './components/OnboardingView';
import { TodayView } from './components/TodayView';
import { TasksView } from './components/TasksView';
import { CalendarView } from './components/CalendarView';
import { GoalsView } from './components/GoalsView';
import { DayPlanner } from './components/DayPlanner';
import { FamilyView } from './components/FamilyView';
import { TaskModal } from './components/TaskModal';
import { FocusModal } from './components/FocusModal';
import { AiAssistantModal } from './components/AiAssistantModal';
import { ProfileModal } from './components/ProfileModal';
import { PersonalView } from './components/PersonalView';
import { UserAvatar } from './components/AvatarBadgeArt';
import { computeLevelInfo } from './lib/logic';
import type { AiTaskDraft, NavTab, Task } from './types/dayquest';
import { DialogSheet } from './components/DialogSheet';
import { assistantPermission, taskFromAssistantDraft, validateAssistantBatch, type NewTask } from './lib/assistantBatch';
import { getTodayIso } from './data/seedData';
import { resolveManagementTask, type ManagementRequest } from './lib/assistantManagement';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', icon: Sun },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'family', label: 'Family', icon: Users },
  { id: 'personal', label: 'Lists & notes', icon: NotebookTabs },
];

export default function App() {
  const store = useDayQuestStore();
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [goalsStart, setGoalsStart] = useState<'goals' | 'habits'>('goals');
  const [calendarStart, setCalendarStart] = useState<'day' | 'week' | 'month'>('week');
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);
  const navigateTab = (tab: NavTab) => {
    if (tab !== activeTab) {
      setGoalsStart('goals');
      setCalendarStart('week');
      setActiveTab(tab);
    }
  };
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [scheduleTask, setScheduleTask] = useState(false);
  const [defaultTaskDate, setDefaultTaskDate] = useState<string | undefined>(undefined);
  const [focusOpen, setFocusOpen] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [review, setReview] = useState<{
    owner: string; index: number; drafts: AiTaskDraft[]; answers: Array<NewTask | null | undefined>;
  } | null>(null);
  const [reviewError, setReviewError] = useState('');
  const [management, setManagement] = useState<
    | { owner: string; kind: 'create_list'; title: string }
    | { owner: string; kind: 'modify_task' | 'delete_task'; snapshot: Task; draft: Task }
    | null
  >(null);
  const [managementError, setManagementError] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const notificationTrigger = useRef<HTMLButtonElement>(null);

  const closeNotifications = () => {
    setNotifOpen(false);
    notificationTrigger.current?.focus();
  };

  if (!store.profile) {
    return (
      <OnboardingView
        onStartDemo={(name, avatarId, avatarColor) => store.startDemoMode(name, avatarId, avatarColor)}
        onGoogleLogin={store.loginWithGoogle}
      />
    );
  }

  const levelInfo = computeLevelInfo(store.profile.totalXp);

  const openQuickAdd = (dateIso?: string) => {
    setEditingTask(null);
    setScheduleTask(false);
    setDefaultTaskDate(dateIso);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: Task, schedule = false) => {
    setEditingTask(task);
    setScheduleTask(schedule);
    setDefaultTaskDate(task.dueDate || undefined);
    setTaskModalOpen(true);
  };

  const openFocusForTask = (taskId?: string) => {
    if (taskId) {
      store.updateTimer({ selectedTaskId: taskId });
    }
    setFocusOpen(true);
  };

  const handleSaveTask = (
    data: Omit<Task, 'id' | 'ownerId' | 'xpAwarded' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    if (editingId) {
      store.updateTask(editingId, data);
    } else {
      store.addTask(data);
    }
  };

  const owner = store.profile.uid;
  const hasFamily = Boolean(store.profile.familyId && store.family);
  const activeManagement = management?.owner === owner ? management : null;
  const closeManagement = () => {
    setManagement(null);
    setManagementError('');
  };
  const beginManagementReview = (request: ManagementRequest) => {
    const permission = request.kind === 'create_list' ? 'listsNotes' : 'modifyItems';
    if (store.preferences.aiPermissions?.[permission] === 'never') return 'That action is blocked by your AI permissions.';
    if (request.kind === 'create_list') {
      if (!store.personalDataAvailable) return 'Lists & notes couldn’t sync. Reload DayQuest before creating a list.';
      if (request.title.trim().length > 100) return 'Use a list name of 100 characters or fewer.';
      setManagement({ owner, kind: request.kind, title: request.title.trim() });
    } else {
      const result = resolveManagementTask(request, store.tasks, owner, getTodayIso());
      if ('error' in result) return result.error;
      setManagement({ owner, kind: request.kind, snapshot: result.targetTask, draft: result.draft });
    }
    setManagementError('');
    setAiOpen(false);
  };
  const checkTaskChange = (snapshot: Task) => {
    if (store.preferences.aiPermissions?.modifyItems === 'never') return 'That action is blocked by your AI permissions.';
    const latest = store.tasks.find(task => task.id === snapshot.id && task.ownerId === owner);
    if (!latest || latest !== snapshot) return 'This task changed after the preview opened. Cancel and ask again.';
  };
  const beginReview = (drafts: AiTaskDraft[], allowAutomatic: boolean) => {
    const permission = assistantPermission(drafts, store.preferences, hasFamily);
    if (permission === 'blocked') return 'One or more tasks are blocked by your AI permissions or family access.';
    setAiOpen(false);
    if (permission === 'automatic' && allowAutomatic) {
      store.addTasks(drafts.map(draft => taskFromAssistantDraft(draft, getTodayIso())));
      return;
    }
    setReviewError('');
    setReview({ owner, index: 0, drafts, answers: [] });
  };
  const activeReview = review?.owner === owner ? review : null;
  const step = activeReview?.drafts[activeReview.index];
  const answer = activeReview?.answers[activeReview.index];
  const approved = activeReview?.answers.filter((entry): entry is NewTask => Boolean(entry)) ?? [];
  const advance = (value: NewTask | null) => {
    setReview(current => {
      if (!current) return current;
      const answers = [...current.answers];
      answers[current.index] = value;
      return { ...current, answers, index: current.index + 1 };
    });
  };
  const back = () => {
    setReviewError('');
    setReview(current => current ? { ...current, index: Math.max(0, current.index - 1) } : null);
  };
  const applyReview = () => {
    if (!activeReview || !approved.length) return;
    const validation = validateAssistantBatch(approved, getTodayIso());
    if ('question' in validation || assistantPermission(approved, store.preferences, hasFamily) === 'blocked') {
      setReviewError('question' in validation ? validation.question : 'Your current AI permissions or family access block these changes.');
      return;
    }
    setReview(null);
    store.addTasks(approved);
  };

  return (
    <div className="dq-shell text-slate-900 dark:bg-[#0D1117] dark:text-slate-100 flex">
      {/* Desktop sidebar rail */}
      <aside className="dq-sidebar hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col border-r sticky top-0 h-screen p-5 justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              DayQuest
            </span>
          </div>

          <nav aria-label="Main navigation" className="space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateTab(id)}
                  className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-900/25 text-teal-800 dark:text-teal-200'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => openQuickAdd()}
              className="dq-button-primary w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>Add task</span>
            </button>
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="dq-button-secondary w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors"
            >
              <Sparkles className="h-4 w-4" />
              <span>Assistant</span>
            </button>
            <button
              type="button"
              onClick={() => setFocusOpen(true)}
              className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Timer className="h-4 w-4" />
              <span>Focus timer</span>
            </button>
          </div>
        </div>

        {/* Profile footer button */}
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <UserAvatar
            avatarId={store.profile.avatarId}
            color={store.profile.avatarColor}
            name={store.profile.displayName}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate text-slate-900 dark:text-slate-100">
              {store.profile.displayName}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Level {levelInfo.level} · {store.profile.totalXp} Points
            </p>
          </div>
        </button>
      </aside>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact sticky top header (<= 56px tall for mobile sticky cap) */}
        <header className="dq-topbar sticky top-0 z-30 h-14 flex items-center justify-between gap-4 border-b backdrop-blur-md px-4 sm:px-6 lg:px-8 pt-safe">
          <div className="flex items-center gap-3 min-w-0">
            <span className="md:hidden font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              DayQuest
            </span>
            <span className="hidden md:inline text-sm font-medium text-slate-500 dark:text-slate-400 capitalize whitespace-nowrap">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 relative" onKeyDown={(event) => {
            if (event.key === 'Escape' && notifOpen) closeNotifications();
          }}>
            <button
              type="button"
              aria-label="Open AI assistant"
              onClick={() => setAiOpen(true)}
              className="dq-icon-button dq-button-secondary md:hidden flex items-center justify-center rounded-xl"
            >
              <Sparkles className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Open focus timer"
              onClick={() => setFocusOpen(true)}
              className="md:hidden flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Timer className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Notifications"
              ref={notificationTrigger}
              aria-expanded={notifOpen}
              aria-controls="notification-panel"
              onClick={() => {
                setNotifOpen((v) => !v);
                if (!notifOpen) store.markAllNotificationsRead();
              }}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Bell className="h-5 w-5" />
              {store.unreadNotifications > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-600" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Open profile and settings"
              onClick={() => setProfileOpen(true)}
              className="md:hidden flex h-10 w-10 items-center justify-center rounded-xl"
            >
              <UserAvatar
                avatarId={store.profile.avatarId}
                color={store.profile.avatarColor}
                name={store.profile.displayName}
                size="xs"
              />
            </button>

            {/* Notifications popover */}
              <div id="notification-panel" inert={!notifOpen} data-open={notifOpen} className="dq-reminders absolute right-0 top-12 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B22] p-4 shadow-xl z-40">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-display text-sm font-semibold">Reminders</span>
                  <button type="button" onClick={closeNotifications} className="min-h-11 px-2 text-sm text-slate-600 hover:text-slate-800 dark:text-slate-300">
                    Close
                  </button>
                </div>
                {store.notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">All caught up — no new reminders.</p>
                ) : (
                  <ul className="mt-2 max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {store.notifications.slice(0, 8).map((n) => (
                      <li key={n.id} className="py-2.5 text-xs">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{n.title}</p>
                        <p className="text-slate-500 mt-0.5">{n.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
          </div>
        </header>

        {/* Scrollable main workspace */}
        <main className="dq-main flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-36 md:pb-24">
          {store.syncMessage && (
            <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              {store.syncMessage}
            </div>
          )}
          {activeTab === 'today' && (
            <TodayView
              profile={store.profile}
              tasks={store.tasks}
              habits={store.habits}
              categories={store.categories}
              xpTransactions={store.xpTransactions}
              onToggleTask={store.toggleTaskComplete}
              onUpdateProgress={store.updateTaskProgress}
              onEditTask={openEditTask}
              onScheduleTask={task => openEditTask(task, true)}
              onQuickAdd={() => openQuickAdd()}
              onOpenTasks={() => navigateTab('tasks')}
              onOpenCalendar={day => { setCalendarStart(day ? 'day' : 'month'); setActiveTab('calendar'); }}
              onOpenHabits={() => { setGoalsStart('habits'); setActiveTab('goals'); }}
              onOpenFocus={openFocusForTask}
              onOpenAi={() => setPlanning(true)}
              onIncrementHabit={store.incrementHabit}
              onUpdateHabitDetails={store.updateHabitDetails}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              tasks={store.tasks}
              categories={store.categories}
              onToggleTask={store.toggleTaskComplete}
              onUpdateProgress={store.updateTaskProgress}
              onToggleSubtask={store.toggleSubtask}
              onEditTask={openEditTask}
              onDuplicateTask={store.duplicateTask}
              onDeleteTask={store.deleteTask}
              onQuickAdd={() => openQuickAdd()}
              onAddCategory={store.addCategory}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              initialMode={calendarStart}
              tasks={store.tasks}
              goals={store.goals}
              categories={store.categories}
              availabilityStart={store.preferences.availabilityStart}
              availabilityEnd={store.preferences.availabilityEnd}
              onUpdateAvailability={(start, end) =>
                store.updatePreferences({ availabilityStart: start, availabilityEnd: end })
              }
              onUpdateTask={store.updateTask}
              onEditTask={openEditTask}
              onQuickAddForDate={(dateIso) => openQuickAdd(dateIso)}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              initialTab={goalsStart}
              goals={store.goals}
              habits={store.habits}
              categories={store.categories}
              onAddGoal={store.addGoal}
              onUpdateGoalProgress={store.updateGoalProgress}
              onUpdateGoal={store.updateGoal}
              onToggleMilestone={store.toggleMilestone}
              onDeleteGoal={store.deleteGoal}
              onAddHabit={store.addHabit}
              onIncrementHabit={store.incrementHabit}
              onToggleHabitPause={store.toggleHabitPause}
              onDeleteHabit={store.deleteHabit}
            />
          )}

          {activeTab === 'family' && (
            <FamilyView
              profile={store.profile}
              family={store.family}
              onCreateFamily={store.createFamily}
              onJoinFamily={store.joinFamilyByCode}
              onLeaveFamily={store.leaveFamily}
              onTransferOwnership={store.transferFamilyOwnership}
              onDeleteFamily={store.deleteFamily}
              onAddSharedTask={store.addSharedTask}
              onToggleSharedTask={store.toggleSharedTask}
              onDeleteSharedTask={store.deleteSharedTask}
              onAddChallenge={store.addChallenge}
              onUpdateLocalChallenge={store.updateLocalChallenge}
              onUpdateChallengeReward={store.updateChallengeReward}
              onUpdateRules={store.updateFamilyRules}
              onUpdateProfile={store.updateProfile}
            />
          )}
          {activeTab === 'personal' && (store.personalDataAvailable ? (
            <PersonalView
              lists={store.personalLists}
              notes={store.personalNotes}
              onAddList={store.addPersonalList}
              onUpdateList={store.updatePersonalList}
              onDeleteList={store.deletePersonalList}
              onAddEntry={store.addPersonalListEntry}
              onUpdateEntry={store.updatePersonalListEntry}
              onDeleteEntry={store.deletePersonalListEntry}
              onAddNote={store.addPersonalNote}
              onUpdateNote={store.updatePersonalNote}
              onDeleteNote={store.deletePersonalNote}
            />
          ) : (
            <section className="dq-card space-y-3 p-4" aria-label="Lists & notes unavailable">
              <p role="status">Lists &amp; notes couldn’t sync. Reload to try again.</p>
              <button type="button" className="dq-button-secondary min-h-11 rounded-xl px-4" onClick={() => window.location.reload()}>Reload DayQuest</button>
            </section>
          ))}
        </main>
      </div>

      {/* Fixed 5-tab mobile bottom navigation bar (<= 64px height) */}
      <nav
        aria-label="Mobile navigation"
        className="dq-mobile-nav md:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 items-center h-16 pb-safe border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => navigateTab(id)}
              className={`flex flex-col items-center justify-center min-h-[48px] gap-0.5 transition-colors ${
                active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-[21px] w-[21px]" />
              <span className="text-[10px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Persistent planner shortcut, above the navigation on mobile. */}
      <button
        type="button"
        aria-label="Open AI assistant"
        onClick={() => setAiOpen(true)}
        className="dq-fab fixed right-4 bottom-[5.25rem] md:bottom-6 md:right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-teal-700 text-white ring-4 ring-white/80 dark:ring-[#0D1117]/80"
      >
        <Sparkles className="h-5 w-5" />
      </button>

      {/* Modals & drawers */}
      <DayPlanner open={planning} tasks={store.tasks} preferences={store.preferences} close={() => setPlanning(false)} update={store.updateTask} save={store.updatePreferences}/>
      {!step && activeManagement?.kind !== 'modify_task' && <TaskModal
        tasks={store.tasks}
        preferences={store.preferences}
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        editingTask={editingTask}
        scheduleTask={scheduleTask}
        categories={store.categories}
        goals={store.goals}
        defaultDate={defaultTaskDate}
        defaultVisibility={store.profile.familyId ? 'family' : 'private'}
        onSave={handleSaveTask}
        onDelete={store.deleteTask}
      />}
      {activeManagement?.kind === 'modify_task' && (
        <TaskModal open onClose={closeManagement} tasks={store.tasks} preferences={store.preferences}
          categories={store.categories} goals={store.goals} editingTask={activeManagement.draft}
          onSave={(data) => {
            const error = checkTaskChange(activeManagement.snapshot);
            if (error) return error;
            if (data.visibility !== 'private') return 'Assistant edits must keep this task private.';
            store.updateTask(activeManagement.snapshot.id, data);
          }}
        />
      )}
      <DialogSheet open={activeManagement?.kind === 'create_list' || activeManagement?.kind === 'delete_task'}
        onClose={closeManagement} label={activeManagement?.kind === 'create_list' ? 'New list' : 'Confirm task deletion'}
        className="max-w-lg p-5">
        {activeManagement?.kind === 'create_list' && (
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            if (!store.personalDataAvailable) {
              setManagementError('Lists & notes couldn’t sync. Reload DayQuest before creating a list.');
              return;
            }
            if (store.preferences.aiPermissions?.listsNotes === 'never') {
              setManagementError('List creation is blocked by your AI permissions.');
              return;
            }
            if (!activeManagement.title.trim()) {
              setManagementError('Enter a list name.');
              return;
            }
            store.addPersonalList(activeManagement.title);
            closeManagement();
            navigateTab('personal');
          }}>
            <h2 className="font-display text-lg font-semibold">New list</h2>
            <label className="dq-field-label block">List name
              <input data-initial-focus required maxLength={100} className="dq-field mt-1 w-full"
                value={activeManagement.title} onChange={event => setManagement({ ...activeManagement, title: event.target.value })} />
            </label>
            {managementError && <p role="alert">{managementError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="dq-button-secondary min-h-11 rounded-xl px-4" onClick={closeManagement}>Cancel</button>
              <button className="dq-button-primary min-h-11 rounded-xl px-4">Create list</button>
            </div>
          </form>
        )}
        {activeManagement?.kind === 'delete_task' && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-semibold">Delete task?</h2>
            <p>“{activeManagement.snapshot.title}”{activeManagement.snapshot.dueDate && ' · ' + activeManagement.snapshot.dueDate}</p>
            {managementError && <p role="alert">{managementError}</p>}
            <div className="flex justify-end gap-2">
              <button data-initial-focus type="button" className="dq-button-secondary min-h-11 rounded-xl px-4" onClick={closeManagement}>Cancel</button>
              <button type="button" className="min-h-11 rounded-xl bg-rose-700 px-4 text-white" onClick={() => {
                const error = checkTaskChange(activeManagement.snapshot);
                if (error) setManagementError(error);
                else { store.deleteTask(activeManagement.snapshot.id); closeManagement(); }
              }}>Delete task</button>
            </div>
          </div>
        )}
      </DialogSheet>
      {step && activeReview && (
        <TaskModal key={activeReview.index} open onClose={() => setReview(null)}
          tasks={store.tasks} preferences={store.preferences} categories={store.categories} goals={store.goals}
          editingTask={null}
          aiDraft={step} onSave={advance}
          review={{ position: activeReview.index + 1, total: activeReview.drafts.length, value: answer ?? undefined, back, skip: () => advance(null) }}
        />
      )}
      <DialogSheet open={Boolean(activeReview && !step)} onClose={() => setReview(null)}
        label="Apply changes" className="max-w-lg p-5 space-y-4">
        <h2 tabIndex={-1} data-initial-focus className="font-display text-lg font-semibold">Apply changes</h2>
        <p className="text-sm">{approved.length ? 'Nothing has been saved yet.' : 'All changes were skipped.'}</p>
        {reviewError && <p role="alert">{reviewError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={back} className="dq-button-secondary min-h-11 rounded-xl px-4">Back</button>
          <button type="button" onClick={() => setReview(null)} className="dq-button-secondary min-h-11 rounded-xl px-4">Cancel</button>
          {approved.length > 0 && <button type="button" onClick={applyReview} className="dq-button-primary min-h-11 rounded-xl px-4">
            Apply {approved.length} {approved.length === 1 ? 'change' : 'changes'}
          </button>}
        </div>
      </DialogSheet>

      <FocusModal
        open={focusOpen}
        onClose={() => setFocusOpen(false)}
        timer={store.timer}
        tasks={store.tasks}
        sessions={store.focusSessions}
        onUpdateTimer={store.updateTimer}
        onCompleteSession={store.completeFocusSession}
      />

      <AiAssistantModal
        onPlan={() => { setAiOpen(false); setPlanning(true); }}
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        tasks={store.tasks}
        preferences={store.preferences}
        onApplyTasks={(tasks) => {
          if (store.preferences.aiPermissions?.personalTasks === 'never') return 'AI task creation is blocked in Settings.';
          store.applyAiSuggestedTasks(tasks);
        }}
        onReviewDrafts={beginReview}
        onReviewManagement={beginManagementReview}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        profile={store.profile}
        preferences={store.preferences}
        xpTransactions={store.xpTransactions}
        focusSessions={store.focusSessions}
        goals={store.goals}
        habits={store.habits}
        family={store.family}
        hasDemoData={store.hasDemoData}
        onUpdateProfile={store.updateProfile}
        onUpdatePreferences={store.updatePreferences}
        onClearSampleData={store.clearSampleData}
        onExportData={store.exportUserDataJson}
        onDeleteAllData={store.deleteAllData}
        onLogout={store.logout}
      />

      {/* Toast feedback */}
      {store.toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-center shadow-xl animate-dq-pop"
        >
          <p className="text-sm font-medium text-white whitespace-nowrap">{store.toast.title}</p>
          {store.toast.subtitle && (
            <p className="text-xs text-slate-300 whitespace-nowrap">{store.toast.subtitle}</p>
          )}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
