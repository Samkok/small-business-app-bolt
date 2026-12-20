import { supabase } from '@/src/config/supabase';

/**
 * True when the sale just recorded is the business's first (voided ones left out), so the
 * success screen can make it a moment. Gives up after a short wait and says false: the success
 * screen must never be held back by this.
 */
export async function isFirstSale(businessId: string, timeoutMs = 1200): Promise<boolean> {
  const check = (async () => {
    const { count, error } = await supabase
      .from('sales')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .neq('status', 'voided');
    if (error) return false;
    return count === 1;
  })().catch(() => false);
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
  return Promise.race([check, timeout]);
}
