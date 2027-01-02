import { DialogSheet } from './DialogSheet';
import { ChevronDown } from 'lucide-react';
import { Reveal } from './Reveal';
import type { Category, HabitSettings } from '../types/dayquest';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface Props {
  open: boolean;
  draft: HabitSettings;
  categories: Category[];
  onChange: (patch: Partial<HabitSettings>) => void;
  onClose: () => void;
  onSave: () => void;
}

export function HabitSettingsSheet({ open, draft, categories, onChange, onClose, onSave }: Props) {
  const scheduledDays = draft.daysOfWeek.filter(day => !draft.restDays.includes(day));
  const noScheduledDays = draft.scheduleType === 'custom_days' && scheduledDays.length === 0;

  return (
    <DialogSheet open={open} onClose={onClose} label="Edit habit" className="max-w-lg p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Edit habit</h2>
      <form className="mt-4 space-y-4" onSubmit={event => {
        event.preventDefault();
        if (draft.title.trim() && draft.unit.trim() && !noScheduledDays) onSave();
      }}>
        <label className="dq-field-label">Habit name
          <input data-initial-focus required maxLength={120} className="dq-field" value={draft.title} onChange={event => onChange({ title: event.target.value })} />
        </label>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3">
          <label className="dq-field-label">Daily target
            <input required type="number" min={1} className="dq-field" value={draft.dailyTarget || ''} onChange={event => onChange({ dailyTarget: Number(event.target.value) })} />
          </label>
          <label className="dq-field-label">Unit
            <input required maxLength={30} className="dq-field" value={draft.unit} onChange={event => onChange({ unit: event.target.value })} />
          </label>
        </div>
        <div>
        <div className="grid grid-cols-2 gap-3">
          <label className="dq-field-label">Category
            <select className="dq-field" value={draft.categoryId} onChange={event => onChange({ categoryId: event.target.value })}>
              {!categories.some(category => category.id === draft.categoryId) && <option value={draft.categoryId}>Uncategorized</option>}
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="dq-field-label">Schedule
            <select className="dq-field" value={draft.scheduleType} onChange={event => onChange({ scheduleType: event.target.value as HabitSettings['scheduleType'] })}>
              <option value="daily">Daily</option>
              <option value="weekly_target">Weekly target</option>
              <option value="custom_days">Specific days</option>
            </select>
          </label>
        </div>
        <Reveal open={draft.scheduleType === 'weekly_target'}>
          <label className="dq-field-label p-1">Weekly target (days)
            <input required disabled={draft.scheduleType !== 'weekly_target'} type="number" min={1} max={7} className="dq-field" value={draft.weeklyTarget || ''} onChange={event => onChange({ weeklyTarget: Number(event.target.value) })} />
          </label>
        </Reveal>
        <Reveal open={draft.scheduleType === 'custom_days'}>
          <fieldset className="flex flex-wrap gap-x-3 px-1">
            <legend className="dq-field-label">Habit days</legend>
            {DAYS.map((day, index) => (
              <label key={day} className="text-sm">
                <input type="checkbox" checked={draft.daysOfWeek.includes(index)} onChange={event => onChange({
                  daysOfWeek: event.target.checked ? [...draft.daysOfWeek, index].sort() : draft.daysOfWeek.filter(value => value !== index),
                })} />{day}
              </label>
            ))}
          </fieldset>
        </Reveal>
        </div>
        <details>
          <summary className="dq-button-secondary flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-sm font-semibold">
            Rest days, streaks &amp; Points <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          </summary>
          <div className="space-y-3 pt-3">
          <fieldset className="flex flex-wrap gap-x-3">
            <legend className="dq-field-label">Rest days</legend>
            {DAYS.map((day, index) => (
              <label key={day} className="text-sm">
                <input type="checkbox" aria-label={`${day} rest day`} checked={draft.restDays.includes(index)} onChange={event => onChange({
                  restDays: event.target.checked ? [...draft.restDays, index].sort() : draft.restDays.filter(value => value !== index),
                })} />{day}
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="dq-field-label">Grace days
              <input type="number" min={0} max={7} className="dq-field" value={draft.graceDays} onChange={event => onChange({ graceDays: Number(event.target.value) })} />
            </label>
            <label className="dq-field-label">Points reward
              <input type="number" min={0} max={1000} disabled={draft.isPrivateReligious} className="dq-field" value={draft.xpReward} onChange={event => onChange({ xpReward: Number(event.target.value) })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-x-4 text-sm">
            <label><input type="checkbox" checked={draft.required} onChange={event => onChange({ required: event.target.checked })} />Required habit</label>
            <label><input type="checkbox" checked={Boolean(draft.isPrivateReligious)} onChange={event => onChange({ isPrivateReligious: event.target.checked })} />Private, no Points</label>
          </div>
          {draft.required && !draft.isPrivateReligious && <label className="dq-field-label">Points deducted if missed
            <input type="number" min={0} max={1000} className="dq-field" value={draft.missedPenaltyXp} onChange={event => onChange({ missedPenaltyXp: Number(event.target.value) })} />
          </label>}
          </div>
        </details>
        <label className="text-sm"><input type="checkbox" checked={draft.paused} onChange={event => onChange({ paused: event.target.checked })} />Pause habit</label>
        {noScheduledDays && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Choose at least one habit day that isn’t a rest day.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="min-h-11 rounded-xl px-4 text-sm" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={noScheduledDays} className="dq-button-primary min-h-11 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50">Save changes</button>
        </div>
      </form>
    </DialogSheet>
  );
}
