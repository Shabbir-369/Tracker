import { PLAN } from '../plan';
import { formatDayMonth } from './calculations';
import type { EventRecord } from './types';

const STATUS_WORDS: Record<string, string> = {
  unseen: 'Not started',
  attempted: 'Attempted',
  solved_help: 'Solved with help',
  solved: 'Solved',
  done: 'Done',
  skipped: 'Skipped'
};

const FULL_MONTH_NAMES: Record<string, string> = {
  Jan: 'January',
  Feb: 'February',
  Mar: 'March',
  Apr: 'April',
  May: 'May',
  Jun: 'June',
  Jul: 'July',
  Aug: 'August'
};

const PROFILE_FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  passingYear: 'Passing year',
  theme: 'Theme',
  weekdayMinutes: 'Weekday minutes',
  weekendMinutes: 'Weekend minutes',
  juneAugWeekdayMinutes: 'Jun–Aug weekday minutes',
  juneAugWeekendMinutes: 'Jun–Aug weekend minutes'
};

function findProblemShortName(id: string): string | null {
  const p =
    PLAN.dsa.newProblems.find((x) => x.id === id) ??
    PLAN.dsa.augustResolves.find((x) => x.id === id);
  return p ? p.title : null;
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function statusWord(s: unknown): string {
  if (typeof s !== 'string') return 'Not started';
  return STATUS_WORDS[s] ?? s;
}

function monthNameForEdit(itemId: string): { label: string; originalTarget: number | null } | null {
  const row = PLAN.tables.monthlyTargets.rows.find((r) => r.id === itemId);
  if (!row) return null;
  const short = row.cells[0]?.text ?? '';
  const origMatch = /(\d+)/.exec(row.cells[1]?.text ?? '');
  return {
    label: FULL_MONTH_NAMES[short] ?? short,
    originalTarget: origMatch ? Number(origMatch[1]) : null
  };
}

/**
 * Plain-English summary of a History event (no raw JSON dumps in primary view).
 */
export function formatEventSummary(ev: EventRecord): string {
  const oldObj = asObj(ev.oldValue);
  const newObj = asObj(ev.newValue);
  const parts = ev.path.split('/').filter(Boolean);

  // Restore marker
  if (ev.source.startsWith('history.restore:')) {
    const inner = formatEventSummary({ ...ev, source: 'restore' });
    return `Restored ${inner}`;
  }

  // DSA / item progress
  if (parts[0] === 'progress' && parts[1]) {
    const probName = findProblemShortName(parts[1]);
    const label = probName ?? (parts[1].startsWith('dev-lec-') ? `Dev video ${parts[1].slice(8)}` : parts[1]);
    const oldSt = statusWord(oldObj?.status);
    const newSt = statusWord(newObj?.status);
    if (oldObj?.status !== newObj?.status) {
      return `${label}: ${oldSt} to ${newSt}`;
    }
    return `${label}: Updated log`;
  }

  // Plan edits (monthly targets, weekly reviews, row edits)
  if (parts[0] === 'edits' && parts[1]) {
    const month = monthNameForEdit(parts[1]);
    if (month && typeof newObj?.target === 'number') {
      const fromVal = typeof oldObj?.target === 'number' ? oldObj.target : month.originalTarget;
      return `${month.label} target: ${fromVal ?? 'default'} to ${newObj.target}`;
    }
    if (parts[1].startsWith('review-week-')) {
      const wk = Number(parts[1].slice(12));
      return `Week ${wk} Sunday review saved`;
    }
    if (ev.newValue === null) {
      return `Reset plan edit (${parts[1]})`;
    }
    return `Updated plan item (${parts[1]})`;
  }

  // Daily scores / summary
  if (parts[0] === 'days' && parts[1]) {
    const dateLabel = formatDayMonth(parts[1]);
    if (newObj?.mockScore !== oldObj?.mockScore && typeof newObj?.mockScore === 'number') {
      return `${dateLabel} scores: Mock score ${newObj.mockScore}/10`;
    }
    if (newObj?.aptitudeAccuracy !== oldObj?.aptitudeAccuracy && typeof newObj?.aptitudeAccuracy === 'number') {
      return `${dateLabel} scores: Aptitude ${newObj.aptitudeAccuracy}%`;
    }
    if (newObj?.fillerWpm !== oldObj?.fillerWpm && typeof newObj?.fillerWpm === 'number') {
      return `${dateLabel} scores: Filler words ${newObj.fillerWpm}/min`;
    }
    if (newObj?.completedCount !== oldObj?.completedCount) {
      return `${dateLabel}: ${Number(newObj?.completedCount ?? 0)} tasks completed`;
    }
    return `${dateLabel}: Daily summary updated`;
  }

  // Profile fields
  if (parts[0] === 'profile') {
    if (newObj && oldObj) {
      const changed = Object.keys(PROFILE_FIELD_LABELS).filter((k) => newObj[k] !== oldObj[k] && newObj[k] !== undefined);
      if (changed.length === 1) {
        const key = changed[0]!;
        const label = PROFILE_FIELD_LABELS[key]!;
        return `${label}: ${String(oldObj[key] ?? 'empty')} to ${String(newObj[key])}`;
      }
    }
    if (newObj?.restored === true) return 'Backup restored';
    return 'Profile settings updated';
  }

  // Tasks
  if (parts[0] === 'tasks' && parts[1]) {
    const dateLabel = formatDayMonth(parts[1]);
    if (ev.source === 'today.planMyDay') return `Planned day for ${dateLabel}`;
    if (ev.source === 'task.done') return `Completed task: ${String(newObj?.title ?? 'Task')}`;
    if (ev.source === 'task.undo') return `Unchecked task: ${String(newObj?.title ?? 'Task')}`;
    if (ev.source === 'task.skip') return `Skipped task: ${String(newObj?.title ?? 'Task')}`;
    if (ev.source === 'task.remove') return `Removed task: ${String(oldObj?.title ?? 'Task')}`;
    if (ev.source === 'today.addTask') return `Added task: ${String(newObj?.title ?? 'Task')}`;
    if (ev.source === 'task.move') return `Moved task: ${String(oldObj?.title ?? 'Task')}`;
    return `Updated tasks for ${dateLabel}`;
  }

  // Applications
  if (parts[0] === 'applications') {
    const company = String(newObj?.company ?? oldObj?.company ?? 'Application');
    if (ev.source === 'app.create') return `Added application: ${company}`;
    if (ev.source === 'app.delete') return `Deleted application: ${company}`;
    if (oldObj?.stage && newObj?.stage && oldObj.stage !== newObj.stage) {
      return `${company}: ${String(oldObj.stage)} to ${String(newObj.stage)}`;
    }
    return `Updated application: ${company}`;
  }

  // Timer
  if (parts[0] === 'timer') {
    const title = String(newObj?.title ?? oldObj?.title ?? 'timer');
    if (ev.source === 'timer.start') return `Started timer: ${title}`;
    if (ev.source === 'timer.pause') return `Paused timer: ${title}`;
    if (ev.source === 'timer.resume') return `Resumed timer: ${title}`;
    if (ev.source === 'timer.discard') return `Discarded timer: ${title}`;
    if (ev.source === 'timer.stop') return `Stopped timer: ${title}`;
    return `Updated timer: ${title}`;
  }

  return `${ev.source}: ${ev.path}`;
}

/**
 * Plain-English description for the Restore confirmation dialog.
 */
export function formatRestoreDescription(ev: EventRecord): string {
  const oldObj = asObj(ev.oldValue);
  const newObj = asObj(ev.newValue);
  const parts = ev.path.split('/').filter(Boolean);

  if (parts[0] === 'progress' && parts[1]) {
    const name = findProblemShortName(parts[1]) ?? parts[1];
    return `${name} will change from ${statusWord(newObj?.status)} back to ${statusWord(oldObj?.status)}. A new history entry will be added so you can undo this later.`;
  }

  if (parts[0] === 'edits' && parts[1]) {
    const month = monthNameForEdit(parts[1]);
    if (month && typeof newObj?.target === 'number') {
      const targetBack = typeof oldObj?.target === 'number' ? oldObj.target : month.originalTarget;
      return `${month.label} target will change from ${newObj.target} back to ${targetBack ?? 'the original plan value'}. A new history entry will be added.`;
    }
  }

  if (parts[0] === 'profile' && newObj && oldObj) {
    const changed = Object.keys(PROFILE_FIELD_LABELS).filter((k) => newObj[k] !== oldObj[k] && newObj[k] !== undefined);
    if (changed.length === 1) {
      const key = changed[0]!;
      return `${PROFILE_FIELD_LABELS[key]} will change from ${String(newObj[key])} back to ${String(oldObj[key] ?? 'empty')}. A new history entry will be added.`;
    }
  }

  return `This will undo "${formatEventSummary(ev)}" by saving the previous value as a new history entry so you can always go forward again.`;
}
