/**
 * Data behind the dashboard detail screens (app/(app)/reports/metric.tsx).
 *
 * Every headline total comes from the same functions the dashboard card uses
 * (summarizeRevenue for revenue, getIncomeStatement for the month), so a detail
 * screen always opens on the number the user tapped. The per-product, per-sale and
 * per-customer rows are worked out here from the same sales; when they do not add
 * up exactly to the headline (courier refunds, rounding, legacy rows) the screen
 * shows the difference as its own line instead of hiding it.
 */
import { supabase } from '../config/supabase';
import { reportsService } from './reports';
import { summarizeRevenue, getSaleGrossRevenue, getSaleDeliveryCost, getCartDiscountFactor, RevenueSummary } from '../utils/saleMoney';
import { resolveReportCurrency, saleFactor, expenseFactor, conversionFactor, scaleSale } from '../utils/reportCurrency';

export type MetricKey =
  | 'todayRevenue'
  | 'monthlyRevenue'
  | 'cogs'
  | 'grossProfit'
  | 'expenses'
  | 'netProfit'
  | 'productsSold'
  | 'customers';

export interface MetricSaleRow {
  id: string;
  date: string;
  customerId: string | null;
  customerName: string | null;
  revenue: number;
  courierFee: number;
  cost: number;
  units: number;
  paymentStatus: string | null;
}

export interface MetricProductRow {
  productId: string;
  name: string;
  sold: number;
  returned: number;
  revenue: number;
  cost: number;
  /** cost per unit used for the sale; 0 when nothing was recorded */
  unitCost: number;
  missingCost: boolean;
}

export interface MetricCustomerRow {
  id: string;
  name: string;
  phone: string | null;
  walkIn: boolean;
  orders: number;
  spent: number;
}

export interface MetricExpenseRow {
  id: string;
  date: string | null;
  category: string;
  description: string;
  amount: number;
}

export interface MetricAdjustmentRow {
  id: string;
  date: string;
  productId: string | null;
  productName: string;
  reason: string;
  quantity: number;
  /** signed, in the reporting currency: negative = written off, positive = found */
  cost: number;
}

export interface MetricDetail {
  start: string;
  end: string;
  revenue: RevenueSummary;
  salesCount: number;
  salesWithCourierFee: number;
  /** month only: the income statement the dashboard card reads */
  statement: Awaited<ReturnType<typeof reportsService.getIncomeStatement>> | null;
  cogs: { sold: number; returned: number };
  sales: MetricSaleRow[];
  products: MetricProductRow[];
  days: { date: string; orders: number; revenue: number }[];
  payment: { paid: { orders: number; amount: number }; cod: { orders: number; amount: number }; none: { orders: number; amount: number } };
  customers: MetricCustomerRow[];
  /** live sales with no customer attached */
  salesWithoutCustomer: number;
  expenses: MetricExpenseRow[];
  adjustments: MetricAdjustmentRow[];
  unitsSold: number;
  unitsReturned: number;
  missingCostUnits: number;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

const localDay = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const metricDetailService = {
  /**
   * Everything the detail screens need for one period. `withMonthTotals` loads the
   * income statement (COGS, stock changes, expenses); today's revenue does not need it.
   */
  async getDetail(
    businessId: string,
    start: string,
    end: string,
    currencyId: string | undefined,
    withMonthTotals: boolean
  ): Promise<MetricDetail> {
    const rc = await resolveReportCurrency(businessId, currencyId);

    const salesQuery = supabase
      .from('sales')
      .select(`
        id,
        sale_date,
        status,
        total_amount,
        delivery_cost,
        subtotal_before_discount,
        sale_discount_amount,
        currency_id,
        exchange_rate_at_sale,
        payment_status,
        customer_id,
        customers(name, phone, is_quick, is_system_customer),
        carts(
          delivery_cost,
          discount_type,
          discount_value,
          cart_items(product_id, quantity, unit_price, subtotal, cost_per_unit, products(name, cost_per_unit))
        ),
        sale_actions!left(action_type, amount, adjusted_amount, loss_amount, items_metadata)
      `)
      .eq('business_id', businessId)
      .in('status', ['completed', 'partially_returned'])
      .gte('sale_date', start)
      .lte('sale_date', end)
      .order('sale_date', { ascending: false });

    const [salesRes, statement, expensesRes, adjustmentsRes] = await Promise.all([
      salesQuery,
      withMonthTotals ? reportsService.getIncomeStatement(businessId, start, end, currencyId) : Promise.resolve(null),
      withMonthTotals
        ? supabase
            .from('expenses')
            .select('id, amount, currency_id, description, expense_date, expense_categories(name)')
            .eq('business_id', businessId)
            .gte('expense_date', start)
            .lte('expense_date', end)
            .order('expense_date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      withMonthTotals
        ? supabase
            .from('stock_adjustments')
            .select('id, product_id, quantity, total_cost, reason, currency_id, adjustment_date, products(name)')
            .eq('business_id', businessId)
            .gte('adjustment_date', start)
            .lte('adjustment_date', end)
            .order('adjustment_date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (salesRes.error) throw salesRes.error;
    if (expensesRes.error) throw expensesRes.error;
    if (adjustmentsRes.error) throw adjustmentsRes.error;

    const sales = (salesRes.data || []).map((s: any) => scaleSale(s, saleFactor(rc, s)));
    const revenue = summarizeRevenue(sales);

    const products = new Map<string, MetricProductRow>();
    const days = new Map<string, { date: string; orders: number; revenue: number }>();
    const customers = new Map<string, MetricCustomerRow>();
    const payment = { paid: { orders: 0, amount: 0 }, cod: { orders: 0, amount: 0 }, none: { orders: 0, amount: 0 } };
    const saleRows: MetricSaleRow[] = [];
    let salesWithCourierFee = 0;
    let salesWithoutCustomer = 0;
    let cogsSold = 0;
    let cogsReturned = 0;
    let unitsSold = 0;
    let unitsReturned = 0;
    let missingCostUnits = 0;

    for (const sale of sales as any[]) {
      const saleRevenue = getSaleGrossRevenue(sale);
      const courierFee = getSaleDeliveryCost(sale);
      if (courierFee > 0) salesWithCourierFee += 1;
      const items: any[] = sale.carts?.cart_items || [];
      const discountFactor = getCartDiscountFactor(sale);

      // Returned units and refunds per product, from the sale's return actions
      const returnedQty: Record<string, number> = {};
      const refundByProduct: Record<string, number> = {};
      for (const a of sale.sale_actions || []) {
        if (a.action_type !== 'return' || !Array.isArray(a.items_metadata)) continue;
        for (const m of a.items_metadata) {
          const pid = m?.productId ?? m?.product_id;
          if (!pid) continue;
          returnedQty[pid] = (returnedQty[pid] || 0) + num(m.quantity);
          refundByProduct[pid] = (refundByProduct[pid] || 0) + num(m.adjustedAmount ?? m.originalAmount);
        }
      }

      let saleCost = 0;
      let saleUnits = 0;
      for (const ci of items) {
        const pid = ci.product_id as string;
        const qty = num(ci.quantity);
        // Same rule as calculate_cogs: the cost frozen on the line, else the product's current cost
        const unitCost = num(ci.cost_per_unit) > 0 ? num(ci.cost_per_unit) : num(ci.products?.cost_per_unit);
        const lineSubtotal = ci.subtotal !== null && ci.subtotal !== undefined ? num(ci.subtotal) : num(ci.unit_price) * qty;
        const back = Math.min(returnedQty[pid] || 0, qty);
        returnedQty[pid] = (returnedQty[pid] || 0) - back;

        const row = products.get(pid) || {
          productId: pid,
          name: ci.products?.name || 'Unknown product',
          sold: 0,
          returned: 0,
          revenue: 0,
          cost: 0,
          unitCost,
          missingCost: false,
        };
        row.sold += qty;
        row.returned += back;
        row.revenue += lineSubtotal * discountFactor;
        row.cost += (qty - back) * unitCost;
        if (unitCost > 0) row.unitCost = unitCost;
        if (unitCost <= 0 && qty - back > 0) {
          row.missingCost = true;
          missingCostUnits += qty - back;
        }
        products.set(pid, row);

        cogsSold += qty * unitCost;
        cogsReturned += back * unitCost;
        saleCost += (qty - back) * unitCost;
        saleUnits += qty;
        unitsSold += qty;
        unitsReturned += back;
      }
      for (const [pid, refund] of Object.entries(refundByProduct)) {
        const row = products.get(pid);
        if (row) row.revenue -= refund;
      }

      const dayKey = localDay(sale.sale_date);
      const day = days.get(dayKey) || { date: dayKey, orders: 0, revenue: 0 };
      day.orders += 1;
      day.revenue += saleRevenue;
      days.set(dayKey, day);

      const bucket = sale.payment_status === 'paid' ? payment.paid : sale.payment_status === 'cod' ? payment.cod : payment.none;
      bucket.orders += 1;
      bucket.amount += saleRevenue;

      const customer = sale.customers;
      if (sale.customer_id) {
        const c = customers.get(sale.customer_id) || {
          id: sale.customer_id,
          name: customer?.name || 'Customer',
          phone: customer?.phone || null,
          walkIn: !!(customer?.is_quick || customer?.is_system_customer),
          orders: 0,
          spent: 0,
        };
        c.orders += 1;
        c.spent += saleRevenue;
        customers.set(sale.customer_id, c);
      } else {
        salesWithoutCustomer += 1;
      }

      saleRows.push({
        id: sale.id,
        date: sale.sale_date,
        customerId: sale.customer_id || null,
        customerName: customer?.name || null,
        revenue: saleRevenue,
        courierFee,
        cost: saleCost,
        units: saleUnits,
        paymentStatus: sale.payment_status || null,
      });
    }

    const expenses: MetricExpenseRow[] = ((expensesRes.data || []) as any[]).map(e => ({
      id: e.id,
      date: e.expense_date,
      category: e.expense_categories?.name || 'Uncategorized',
      description: e.description || '',
      amount: num(e.amount) * expenseFactor(rc, e),
    }));

    const adjustments: MetricAdjustmentRow[] = ((adjustmentsRes.data || []) as any[]).map(a => {
      const qty = num(a.quantity);
      const cost = Math.abs(num(a.total_cost)) * conversionFactor(rc, a.currency_id || rc.defaultId);
      return {
        id: a.id,
        date: a.adjustment_date,
        productId: a.product_id || null,
        productName: a.products?.name || 'Unknown product',
        reason: a.reason,
        quantity: qty,
        cost: qty < 0 ? -cost : cost,
      };
    });

    return {
      start,
      end,
      revenue,
      salesCount: sales.length,
      salesWithCourierFee,
      statement,
      cogs: { sold: cogsSold, returned: cogsReturned },
      sales: saleRows,
      products: Array.from(products.values()),
      days: Array.from(days.values()).sort((a, b) => b.date.localeCompare(a.date)),
      payment,
      customers: Array.from(customers.values()).sort((a, b) => b.spent - a.spent),
      salesWithoutCustomer,
      expenses,
      adjustments,
      unitsSold,
      unitsReturned,
      missingCostUnits,
    };
  },
};
