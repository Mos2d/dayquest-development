import React, { useEffect, useRef, useState } from 'react';
import { DialogSheet } from './DialogSheet';
import { AlertCircle, Check, Compass, Loader2, Send, Sparkles, X } from 'lucide-react';
import { formatTimeDisplay } from '../lib/logic';
import { auth } from '../lib/firebase';
import { addDaysIso, getTodayIso } from '../data/seedData';
import { parseAiTaskDraft } from '../lib/aiTaskDraft';
import { classifyLocalRequest, unsupportedActionReply } from '../lib/assistantIntent';
import { parseManagementRequest, readManagementAction, type ManagementRequest } from '../lib/assistantManagement';
import { readAssistantProposal, validateAssistantBatch } from '../lib/assistantBatch';
import type { AiPlanResponse, AiSuggestedTask, AiTaskDraft, Task, UserPreferences } from '../types/dayquest';

interface Props {
  onPlan: () => void;
  open: boolean;
  onClose: () => void;
  tasks: Task[];
  preferences: UserPreferences;
  onApplyTasks: (tasks: AiSuggestedTask[]) => string | void;
  onReviewDrafts: (drafts: AiTaskDraft[], automatic: boolean) => string | void;
  onReviewManagement: (request: ManagementRequest) => string | void;
}

const SHORTCUTS = [
  { id: 'plan_day', label: 'Plan my day', prompt: 'Plan a realistic schedule for today with short breaks and no overlapping time slots.' },
  { id: 'plan_week', label: 'Plan my week', prompt: 'Help organize my key tasks and deadlines across this week cleanly.' },
  { id: 'whats_next', label: 'What should I do next?', prompt: 'Based on priority and time, suggest what I should tackle next.' },
  { id: 'breakdown', label: 'Break down a task', prompt: 'Break down studying for an upcoming exam into manageable 30-45 minute blocks.' },
  { id: 'reschedule', label: 'Reschedule unfinished', prompt: 'Suggest calm rescheduled times for my unfinished tasks.' },
  { id: 'suggest_xp', label: 'Suggest Points', prompt: 'Suggest fair Points values for my active tasks using the 0-100 effort scale.' },
];

export const AiAssistantModal: React.FC<Props> = ({
  open,
  onClose,
  onPlan,
  tasks,
  preferences,
  onApplyTasks,
  onReviewDrafts,
  onReviewManagement,
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiPlanResponse | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [pending, setPending] = useState<{
    request: string; question: string; offlineDate?: string; answers: Array<{ question: string; answer: string }>;
  } | null>(null);
  const [ready, setReady] = useState<{ drafts: AiTaskDraft[]; automatic: boolean } | null>(null);
  const requestController = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!open) requestController.current?.abort();
    return () => requestController.current?.abort();
  }, [open]);

  const today = getTodayIso();

  // Never send private religious task details or emails to AI
  const sanitizedTasks = tasks
    .filter((t) => !t.isPrivateReligious && t.status !== 'archived')
    .slice(0, 20)
    .map((t) => ({
      title: t.title,
      category: t.categoryId,
      estimatedMinutes: t.estimatedMinutes,
      priority: t.priority,
      dueDate: t.dueDate,
      status: t.status,
    }));

  const runRulesFallback = onPlan;

  const reply = (text: string) => setConversation(prev => [...prev, { role: 'assistant' as const, text }].slice(-6));

  const handleDraftRequest = async (text: string, signal: AbortSignal) => {
    const request = pending?.request ?? text;
    const answers = pending ? [...pending.answers, { question: pending.question, answer: text }] : [];
    const ask = (question: string, offlineDate?: string) => {
      if (!offlineDate && answers.length >= 3) {
        setPending(null);
        setError('Please restate the request with the exact titles, dates, and times.');
        return;
      }
      setPending({ request, question, offlineDate, answers: offlineDate ? [] : answers });
      setPrompt('');
      reply(question);
    };
    let rawDrafts: unknown;
    let automatic = false;
    let unsupported = '';
    const user = auth.currentUser;
    if (user) {
      const response = await fetch('/api/ai/assist', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ mode: 'draft_tasks', todayDate: today, prompt: pending
          ? JSON.stringify({ request, clarifications: answers }) : text }),
      });
      const data = await response.json();
      if (signal.aborted || auth.currentUser?.uid !== user.uid) return;
      if (!response.ok) throw new Error(data.error || 'The assistant is unavailable.');
      const proposal = readAssistantProposal(data);
      if (proposal.question) {
        ask(proposal.question);
        return;
      }
      if (proposal.management.length) {
        if (proposal.management.length !== 1 || proposal.drafts.length || proposal.unsupported) {
          reply('Please send edits, deletions, and list creation one at a time, separately from task creation.');
          return;
        }
        const action = readManagementAction(proposal.management[0]);
        setPending(null);
        setPrompt('');
        const error = action ? onReviewManagement(action) : 'I need the exact task title or the name of the new list.';
        if (error) reply(error);
        return;
      }
      rawDrafts = proposal.drafts;
      unsupported = proposal.unsupported;
      automatic = !pending && !unsupported;
      if (!proposal.drafts.length && !unsupported) {
        if (!proposal.message && ['create_task', 'unsupported'].includes(classifyLocalRequest(request))) {
          ask('I couldn’t turn that request into a change yet. Could you confirm the task title and the change you want?');
          return;
        }
        setPending(null);
        setPrompt('');
        reply(proposal.message || 'I didn’t find a new task to draft. What would you like to do?');
        return;
      }
    } else {
      const explicitDate = /\b\d{4}-\d{2}-\d{2}\b/;
      const localText = pending?.offlineDate ? request.replace(pending.offlineDate, () => text) : text;
      if (pending?.offlineDate && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        ask('Please enter a valid date as YYYY-MM-DD.', pending.offlineDate);
        return;
      }
      const drafts: AiTaskDraft[] = [];
      for (const part of localText.split(/\s*(?:[;\n]|\band\s+(?=(?:create|add|remind)\b))\s*/i).filter(Boolean)) {
        if (classifyLocalRequest(part) !== 'create_task') {
          unsupported = unsupportedActionReply;
          continue;
        }
        const date = part.match(explicitDate)?.[0];
        const draft = parseAiTaskDraft(date ? part.replace(new RegExp('\\s+(?:on\\s+)?' + date), '') : part, today);
        if (!draft) {
          setError('In demo mode, start each task with “Create a task to…” and separate requests with semicolons.');
          return;
        }
        if ((/\bat\s+\d/i.test(part) && !draft.startTime)
            || (/\bat\s+\d.*\bon\s+\S/i.test(part) && !date && !draft.dueDate)) {
          setError('I couldn’t read the schedule. Try a time like 5 PM and a date like YYYY-MM-DD.');
          return;
        }
        const dates = draft.dueDates ?? [date ?? draft.dueDate];
        const expanded = dates.map(dueDate => ({ ...draft, dueDate, dueDates: undefined }));
        const checked = validateAssistantBatch(expanded, today);
        if ('question' in checked && date) {
          ask(checked.question + ' Use YYYY-MM-DD.', pending?.offlineDate ?? date);
          return;
        }
        drafts.push(...expanded);
      }
      rawDrafts = drafts;
    }
    if (unsupported && Array.isArray(rawDrafts) && !rawDrafts.length) {
      setPending(null);
      setPrompt('');
      reply(unsupported);
      return;
    }
    const checked = validateAssistantBatch(rawDrafts, today);
    if ('question' in checked) {
      if (user) ask(checked.question);
      else setError(checked.question);
      return;
    }
    setPending(null);
    setPrompt('');
    if (unsupported) reply(unsupported);
    if (checked.pastDate || pending || unsupported) {
      if (checked.pastDate) reply('Some dates are in the past. Check them before applying any changes.');
      const confirmedAutomatic = Boolean(user && pending && !checked.pastDate && !unsupported
        && preferences.aiPermissions?.personalTasks === 'automatic'
        && checked.drafts.every(draft => draft.visibility === 'private'));
      setReady({ drafts: checked.drafts, automatic: confirmedAutomatic });
      return;
    }
    const error = onReviewDrafts(checked.drafts, automatic);
    if (error) setError(error);
  };

  const handleAsk = async (mode: string, customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || loading) return;
    setConversation((prev) => [...prev, { role: 'user' as const, text }].slice(-6));
    if (mode === 'chat') {
      setError('');
      setResult(null);
      setReady(null);
      const intent = classifyLocalRequest(text);
      const management = !auth.currentUser && !pending && !/[;\n]|\band\s+(?:create|add|delete|remove|edit|move|rename)\b/i.test(text)
        ? parseManagementRequest(text, today) : undefined;
      if (management) {
        setPrompt('');
        const error = onReviewManagement(management);
        if (error) reply(error);
        return;
      }
      if (intent === 'task_query' && !pending && !/[;\n]|\band\b/i.test(text)) {
        const tomorrow = /\btomorrow\b/i.test(text);
        const date = tomorrow ? addDaysIso(1) : today;
        const when = tomorrow ? 'tomorrow' : 'today';
        const due = tasks.filter(task => task.dueDate === date && task.status !== 'archived');
        const names = due.slice(0, 6).map(task => task.title).join('; ');
        reply(due.length ? 'You have ' + due.length + (due.length === 1 ? ' task ' : ' tasks ') + when + ': ' + names
          + (due.length > 6 ? '; and ' + (due.length - 6) + ' more.' : '.')
          : 'You have no tasks dated ' + when + '.');
        setPrompt('');
        return;
      }
      if (intent === 'unsupported' && !auth.currentUser && !/[;\n]|\band\b/i.test(text)) {
        setPending(null);
        setPrompt('');
        reply(unsupportedActionReply + ' Demo mode has limited language support. Try “Move [task title] to tomorrow at 5 PM.”');
        return;
      }
      if (intent === 'chat' && !pending && !auth.currentUser && !/[;\n]/.test(text)) {
        setPrompt('');
        reply('In demo mode, I can draft tasks or tell you what tasks you have today or tomorrow.');
        return;
      }
      setLoading(true);
      const controller = new AbortController();
      requestController.current = controller;
      try {
        await handleDraftRequest(text, controller.signal);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not reach the assistant.');
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!auth.currentUser) {
      setError('Sign in with Google to use Gemini AI, or use the free offline rules-based planner below.');
      setResult(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode,
          prompt: text,
          todayDate: today,
          availabilityStart: preferences.availabilityStart,
          availabilityEnd: preferences.availabilityEnd,
          tasks: sanitizedTasks,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error || 'AI service unavailable. Use the built-in rules-based planner below.');
        setResult(null);
      } else {
        setResult({
          summary: data.summary,
          conflicts: data.conflicts || [],
          suggestedTasks: data.suggestedTasks || [],
          source: 'gemini',
          model: data.model,
          cached: data.cached,
        });
        setSelectedIndices(new Set((data.suggestedTasks || []).map((_: unknown, i: number) => i)));
      }
    } catch {
      setError('Could not reach the AI server. You can use the built-in rules-based planner anytime.');
    } finally {
      setLoading(false);
    }
  };

  const toggleIdx = (i: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  const handleApply = () => {
    if (!result) return;
    const chosen = result.suggestedTasks.filter((_, i) => selectedIndices.has(i));
    if (chosen.length === 0) return;
    const error = onApplyTasks(chosen);
    if (error) setError(error);
    else onClose();
  };

  return (
    <DialogSheet open={open} onClose={onClose} label="DayQuest Assistant" className="max-w-xl p-5 sm:p-6 space-y-4">
        <div className="mx-auto h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <span>DayQuest Assistant</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {auth.currentUser ? 'Private devotional items and emails are never shared with AI.' : 'Demo mode · Limited language support. Gemini is not connected.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close assistant"
            data-initial-focus
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* One-tap shortcuts */}
        <div className="flex flex-wrap gap-1.5">
          {SHORTCUTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setPrompt(s.prompt);
                if (s.id === 'plan_day' || s.id === 'reschedule') onPlan();
                else handleAsk(s.id, s.prompt);
              }}
              className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-900/20 transition-colors"
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Natural language prompt input */}
        {conversation.length > 0 && <div aria-label="Conversation" className="max-h-32 overflow-y-auto space-y-2 rounded-2xl bg-slate-50 dark:bg-slate-900/50 p-3 text-xs">
          {conversation.map((message, index) => <p key={index} className={message.role === 'user' ? 'text-slate-700 dark:text-slate-200' : 'text-teal-800 dark:text-teal-300'}><strong>{message.role === 'user' ? 'You' : 'Assistant'}:</strong> {message.text}</p>)}
        </div>}
        {ready && <button type="button" className="dq-button-primary min-h-11 rounded-xl px-4" onClick={() => {
          const error = onReviewDrafts(ready.drafts, ready.automatic);
          if (error) setError(error);
          else setReady(null);
        }}>{ready.automatic ? 'Use clarification and create ' + ready.drafts.length + (ready.drafts.length === 1 ? ' task' : ' tasks') : 'Review changes'}</button>}
        {pending && <button type="button" className="dq-button-secondary min-h-11 rounded-xl px-4" onClick={() => {
          setPending(null); setPrompt(''); setError(''); setConversation([]);
        }}>Start over</button>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk('chat');
          }}
          className="space-y-2"
        >
          <textarea
            rows={3}
            maxLength={1200}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Ask the assistant"
            placeholder="What would you like help with?"
            className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={runRulesFallback}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Rules-based planner (Free offline)</span>
            </button>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span>{loading ? 'Thinking…' : 'Send'}</span>
            </button>
          </div>
        </form>

        {/* Honest error message with offline planner option */}
        {error && (
          <div role="alert" className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3.5 text-xs text-amber-800 dark:text-amber-200 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
            <button
              type="button"
              onClick={runRulesFallback}
              className="font-semibold underline hover:no-underline"
            >
              Build schedule with offline rules-based planner instead
            </button>
          </div>
        )}

        {/* Editable preview of proposed plan */}
        {result && (
          <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <h3 className="dq-field-label">Suggestions</h3>
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{result.summary}</p>

            {result.conflicts.length > 0 && (
              <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-300">
                {result.conflicts.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
            )}

            {result.suggestedTasks.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-medium text-slate-500">Select items to add to your plan:</p>
                {result.suggestedTasks.map((t, i) => {
                  const selected = selectedIndices.has(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => toggleIdx(i)}
                      className={`w-full text-left flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                        selected
                          ? 'border-teal-600 bg-white dark:bg-[#161B22]'
                          : 'border-slate-200 dark:border-slate-800 opacity-60'
                      }`}
                    >
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${selected ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{t.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                          {t.dueDate}
                          {t.startTime ? ` · ${formatTimeDisplay(t.startTime)}${t.endTime ? `–${formatTimeDisplay(t.endTime)}` : ''}` : ''}
                          {` · ~${t.estimatedMinutes}m · ${t.xpValue} Points`}
                        </p>
                      </div>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={selectedIndices.size === 0}
                  className="w-full min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Add {selectedIndices.size} selected {selectedIndices.size === 1 ? 'task' : 'tasks'}
                </button>
              </div>
            )}
          </div>
        )}
    </DialogSheet>
  );
};
