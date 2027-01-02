import React, { useState } from 'react';
import { DialogSheet } from './DialogSheet';
import { AlertCircle, Check, Compass, Loader2, Send, Sparkles, X } from 'lucide-react';
import { formatTimeDisplay } from '../lib/logic';
import { auth } from '../lib/firebase';
import { getTodayIso } from '../data/seedData';
import type { AiPlanResponse, AiSuggestedTask, AiTaskDraft, Task, UserPreferences } from '../types/dayquest';

interface Props {
  onPlan: () => void;
  open: boolean;
  onClose: () => void;
  tasks: Task[];
  preferences: UserPreferences;
  onApplyTasks: (tasks: AiSuggestedTask[]) => void;
  onCreateTaskDraft: (draft: AiTaskDraft) => void;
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
  onCreateTaskDraft,
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiPlanResponse | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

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

  const parseTaskDraft = (text: string): AiTaskDraft | null => {
    const normalized = text.trim();
    const command = normalized.replace(/^(please\s+)?(create|add|make)\s+(a\s+|a\s+new\s+)?(personal\s+|shared\s+family\s+)?task\s*(to\s+|about\s+)?/i, '');
    const title = command.replace(/\s+(tomorrow|today|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|for\s+\d+\s+minutes?).*$/i, '').trim();
    if (!/\b(task|todo|to)\b/i.test(normalized) || title.length < 2) return null;
    const minutes = normalized.match(/(\d+)\s*(?:minutes?|mins?)/i)?.[1];
    const dueDate = /tomorrow/i.test(normalized) ? new Date(Date.now() + 86400000).toISOString().slice(0, 10) : /today/i.test(normalized) ? today : undefined;
    const timeMatch = normalized.match(/(?:at\s+)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    let startTime: string | undefined;
    if (timeMatch) {
      let hour = Number(timeMatch[1]);
      const minute = Number(timeMatch[2] || 0);
      const meridiem = timeMatch[3]?.toLowerCase();
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    }
    return { title: title.slice(0, 140), dueDate, estimatedMinutes: minutes ? Number(minutes) : 30, startTime, visibility: /family|shared/i.test(normalized) ? 'family' : 'private' };
  };

  const handleAsk = async (mode: string, customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text) return;
    setConversation((prev) => [...prev, { role: 'user' as const, text }].slice(-6));
    const draft = parseTaskDraft(text);
    if (draft) {
      setConversation((prev) => [...prev, { role: 'assistant' as const, text: 'I prepared a task draft. Review the fields and confirm it in the task editor.' }].slice(-6));
      onCreateTaskDraft(draft);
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
    onApplyTasks(chosen);
    onClose();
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
              Private devotional items and emails are never shared with AI.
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk('chat');
          }}
          className="space-y-2"
        >
          <textarea
            rows={3}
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
              <span>{loading ? 'Planning…' : 'Ask Gemini'}</span>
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
