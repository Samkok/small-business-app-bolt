import { differenceInCalendarDays, format } from 'date-fns';
import type { TFunction } from 'i18next';

/**
 * How a stock order (inventory batch) is named and described everywhere it is shown:
 * "Order of 28 Nov" instead of an id, and "On the way · 5 days" / "Received 2 Dec"
 * instead of Pending / Completed.
 */

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy');
}

export function batchTitle(t: TFunction, batch: { purchase_date?: string | null; created_at?: string | null }): string {
  return t('receiveBatch.orderOf', { date: shortDate(batch.purchase_date || batch.created_at) });
}

export function batchStatusLabel(
  t: TFunction,
  batch: { status: string; purchase_date?: string | null; arrival_date?: string | null },
  now: Date = new Date()
): string {
  if (batch.status === 'completed') {
    return batch.arrival_date
      ? t('receiveBatch.receivedOn', { date: shortDate(batch.arrival_date) })
      : t('receiveBatch.received');
  }
  const days = batch.purchase_date ? Math.max(0, differenceInCalendarDays(now, new Date(batch.purchase_date))) : 0;
  return days === 0 ? t('receiveBatch.onTheWayToday') : t('receiveBatch.onTheWayDays', { count: days });
}

/** Units in the smallest unit (bottles, not boxes), the same count stock moves by. */
export function batchBaseQuantity(imports: Array<{ quantity: number; units?: { conversion_factor_to_base?: number | null } | null }>): number {
  return imports.reduce((sum, line) => {
    const factor = Number(line.units?.conversion_factor_to_base) > 0 ? Number(line.units!.conversion_factor_to_base) : 1;
    return sum + Math.round(Number(line.quantity || 0) * factor);
  }, 0);
}

export const BATCH_STATUS_COLORS = {
  pending: { fg: '#b45309', bgLight: '#fef3c7', bgDark: '#78350f55' },
  completed: { fg: '#059669', bgLight: '#d1fae5', bgDark: '#064e3b88' },
};

/** The message after an order is marked as arrived: how much went into stock and where stock now stands. */
export function receivedMessage(
  t: TFunction,
  result: { totalBaseQty: number; rows: Array<{ name: string; stockAfter: number }> }
): string {
  const shown = result.rows.slice(0, 3).map(r => t('receiveBatch.nowStock', { name: r.name, stock: r.stockAfter }));
  const rest = result.rows.length - shown.length;
  const list = shown.join(', ') + (rest > 0 ? `, ${t('receiveBatch.andMore', { count: rest })}` : '');
  return `${t('receiveBatch.doneMessage', { count: result.totalBaseQty })}\n${list}`;
}
