import { startOfMonth, endOfMonth } from 'date-fns';

/**
 * The periods the dashboard reports on, in one place so a dashboard card and the
 * detail screen it opens always count exactly the same sales.
 */
export function todayRange(now: Date = new Date()): { start: string; end: string } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  end.setMilliseconds(-1);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** month is 1-12. Falls back to the current month when either part is missing. */
export function monthRange(year?: number, month?: number): { start: string; end: string } {
  const target = year && month ? new Date(year, month - 1, 1) : new Date();
  const end = endOfMonth(target);
  end.setHours(23, 59, 59, 999);
  return { start: startOfMonth(target).toISOString(), end: end.toISOString() };
}
