import { useEffect, useState } from 'react';
import { DialogSheet } from './DialogSheet';
import { buildRulesBasedPlan, parseTimeToMinutes } from '../lib/logic';
import { getTodayIso } from '../data/seedData';
import type { Task, UserPreferences } from '../types/dayquest';

export function nextMinute() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() + 1;
}

export function DayPlanner({ open, tasks, preferences, close, update, save }: {
  open: boolean;
  tasks: Task[];
  preferences: UserPreferences;
  close: () => void;
  update: (id: string, patch: Partial<Task>) => void;
  save: (patch: Partial<UserPreferences>) => void;
}) {
  const [start, setStart] = useState(preferences.availabilityStart);
  const [end, setEnd] = useState(preferences.availabilityEnd);
  const [gap, setGap] = useState(preferences.planningBreak ?? 10);
  const [remember, setRemember] = useState(false);
  const [edits, edit] = useState<Record<string,string>>({});
  const [skipped, skip] = useState(new Set<string>());
  const [earliest, refresh] = useState(nextMinute);
  const [revised, setRevised] = useState(false);
  const today = getTodayIso();
  const plan = buildRulesBasedPlan({ tasks, todayDate: today, availabilityStart: start,
    availabilityEnd: end, breakMinutes: gap, earliest, edits, skipped });
  useEffect(() => {
    if (!open) return;
    setStart(preferences.availabilityStart);
    setEnd(preferences.availabilityEnd);
    setGap(preferences.planningBreak ?? 10);
    setRemember(false);
    edit({});
    skip(new Set());
    refresh(nextMinute());
    setRevised(false);
  }, [open, preferences.availabilityStart, preferences.availabilityEnd, preferences.planningBreak]);
  const changed = start !== preferences.availabilityStart || end !== preferences.availabilityEnd ||
    gap !== (preferences.planningBreak ?? 10);
  const field = 'dq-field';
  function apply() {
    if (today !== getTodayIso() || plan.suggestedTasks.some(t => (parseTimeToMinutes(t.startTime) ?? 0) < nextMinute())) {
      setRevised(true);
      refresh(nextMinute());
      return;
    }
    for (const slot of plan.suggestedTasks) {
      update(slot.id, { startTime: slot.startTime, endTime: slot.endTime, dueDate: today });
    }
    if (remember && changed) save({ availabilityStart: start, availabilityEnd: end, planningBreak: gap });
    close();
  }
  return <DialogSheet open={open} onClose={close} label="Plan my day" className="max-w-lg">
    <header className="flex items-center justify-between p-5">
      <h2 className="text-xl font-bold">Plan my day</h2>
      <button data-initial-focus onClick={close} className="min-h-11 rounded-xl px-3 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
    </header>
    <div className="space-y-4 px-5 pb-4 text-sm">
      <details className="rounded-2xl bg-teal-50 p-3 text-teal-950 dark:bg-teal-950 dark:text-teal-100">
        <summary className="cursor-pointer font-medium">{start} – {end} · {gap} min breaks · Edit</summary>
        <p className="mt-2">Set your waking hours. Add work, classes or routines as fixed times.</p>
        <div className="my-3 grid grid-cols-2 gap-2">
          <label>Available from<input className={field+' block w-full'} type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
          <label>Finish by<input className={field+' block w-full'} type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
        </div>
        <label className="dq-field-label w-fit">Breaks <select className={field} value={gap} onChange={e=>setGap(Number(e.target.value))}>
          {[0,5,10,15,30].map(n=><option key={n} value={n}>{n} min</option>)}
        </select></label>
        {changed && <label className="mt-3 block"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Remember on this device</label>}
      </details>
      {plan.invalid ? <p role="alert">Choose a finish after your start.</p> :
        !plan.candidates.length ? <p>No flexible tasks due. Add a task with today’s date and no time.</p> :
        <p>{plan.summary}. Earlier deadlines first, then priority. Existing times stay put.</p>}
      {revised && <p role="status">Time moved on. Check the updated times before confirming.</p>}
      {plan.fixed.length > 0 && <details><summary className="cursor-pointer">{plan.fixed.length} existing blocks</summary>
        {plan.fixed.map(t=><p key={t.id}>{t.startTime} {t.title}</p>)}</details>}
      {plan.conflicts.map((msg,i)=><p key={i} role="status">{msg}</p>)}
      {plan.candidates.map(t=>{
        const slot = plan.suggestedTasks.find(s=>s.id===t.id);
        const off = skipped.has(t.id);
        return <div key={t.id} className="border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-teal-700" checked={!off} onChange={()=>{
                const next = new Set(skipped);
                if(off) next.delete(t.id); else next.add(t.id);
                skip(next);
              }}/>
              <span className="break-words min-w-0">{t.title}
                <small className="block">{t.estimatedMinutes || 30} min · {t.priority}{t.dueDate < today && ' · Moves to today'}</small>
              </span>
            </label>
            {!off && <input type="time" aria-label={'Start '+t.title} className="dq-field max-w-32"
              value={edits[t.id] ?? slot?.startTime ?? ''} onChange={e=>edit({...edits,[t.id]:e.target.value})}/>}
          </div>
          {slot && <p className="text-right text-xs">Ends {slot.endTime}</p>}
          {!off && !slot && !plan.invalid && <p role="status" className="text-amber-700 dark:text-amber-300">{plan.errors[t.id] || 'No gap long enough · stays unscheduled'}</p>}
        </div>;
      })}
      {Object.keys(edits).length > 0 && <button onClick={()=>edit({})}>Reset times</button>}
    </div>
    <footer className="sticky bottom-0 bg-inherit p-4">
      <button disabled={!plan.suggestedTasks.length || !!Object.keys(plan.errors).length} onClick={apply}
        className="w-full rounded-xl bg-teal-700 p-3 font-semibold text-white disabled:opacity-50">Schedule {plan.suggestedTasks.length} · No AI needed</button>
    </footer>
  </DialogSheet>;
}
