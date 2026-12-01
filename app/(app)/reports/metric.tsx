import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { ArrowLeft, AlertTriangle, ChevronRight, FileText } from 'lucide-react-native';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { Card } from '@/src/components/ui/Card';
import { SkeletonLoader } from '@/src/components/ui/SkeletonLoader';
import { metricDetailService, MetricDetail, MetricKey, MetricProductRow } from '@/src/services/metricDetails';
import { todayRange, monthRange } from '@/src/utils/reportPeriods';

const METRICS: MetricKey[] = ['todayRevenue', 'monthlyRevenue', 'cogs', 'grossProfit', 'expenses', 'netProfit', 'productsSold', 'customers'];
const TITLE_KEYS: Record<MetricKey, string> = {
  todayRevenue: 'financials.todayRevenue',
  monthlyRevenue: 'financials.monthlyRevenue',
  cogs: 'dashboard.monthlyCOGS',
  grossProfit: 'financials.grossProfit',
  expenses: 'expenses.totalExpenses',
  netProfit: 'financials.netProfit',
  productsSold: 'dashboard.totalProductsSold',
  customers: 'dashboard.monthlyCustomer',
};
const CENT = 0.005;

type Palette = { text: string; sub: string; border: string; card: string; blue: string };
const Ctx = React.createContext<{ c: Palette; fmt: (n: number) => string }>({
  c: { text: '#111827', sub: '#6b7280', border: '#e5e7eb', card: '#ffffff', blue: '#2563eb' },
  fmt: n => String(n),
});

function Line({ label, value, sign, total, color, hint }: { label: string; value: number; sign?: '+' | '−'; total?: boolean; color?: string; hint?: string }) {
  const { c, fmt } = React.useContext(Ctx);
  return (
    <View style={[styles.line, total && { borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, paddingTop: 10 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[total ? styles.lineLabelTotal : styles.lineLabel, { color: total ? c.text : c.sub }]}>{label}</Text>
        {hint ? <Text style={[styles.lineHint, { color: c.sub }]}>{hint}</Text> : null}
      </View>
      <Text style={[total ? styles.lineValueTotal : styles.lineValue, { color: color || c.text }]}>
        {sign ? `${sign} ` : ''}{fmt(Math.abs(value))}
      </Text>
    </View>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  const { c } = React.useContext(Ctx);
  return (
    <View style={{ marginBottom: 6 }}>
      <Text style={[styles.cardTitle, { color: c.text }]}>{title}</Text>
      {hint ? <Text style={[styles.cardHint, { color: c.sub }]}>{hint}</Text> : null}
    </View>
  );
}

function ListRow({ title, subtitle, value, valueColor, valueSub, onPress }: { title: string; subtitle?: string; value: string; valueColor?: string; valueSub?: string; onPress?: () => void }) {
  const { c } = React.useContext(Ctx);
  return (
    <TouchableOpacity style={[styles.listRow, { borderTopColor: c.border }]} onPress={onPress} disabled={!onPress} activeOpacity={0.6}>
      <View style={{ flex: 1, marginRight: 10 }}>
        <Text style={[styles.listTitle, { color: c.text }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={[styles.listSub, { color: c.sub }]} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.listValue, { color: valueColor || c.text }]}>{value}</Text>
        {valueSub ? <Text style={[styles.listSub, { color: c.sub }]}>{valueSub}</Text> : null}
      </View>
      {onPress ? <ChevronRight size={16} color={c.sub} style={{ marginLeft: 4 }} /> : null}
    </TouchableOpacity>
  );
}

function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = React.useContext(Ctx);
  return (
    <TouchableOpacity style={[styles.linkButton, { borderColor: c.border, backgroundColor: c.card }]} onPress={onPress}>
      <FileText size={18} color={c.blue} />
      <Text style={[styles.linkText, { color: c.blue }]}>{label}</Text>
      <ChevronRight size={18} color={c.blue} />
    </TouchableOpacity>
  );
}

/** Placeholder shaped like the page that is loading, per metric. */
const SKELETON_LAYOUT: Record<MetricKey, { lines: number; tiles?: boolean; rows: number; link?: boolean }> = {
  todayRevenue: { lines: 2, tiles: true, rows: 3 },
  monthlyRevenue: { lines: 2, tiles: true, rows: 4 },
  cogs: { lines: 2, rows: 4 },
  grossProfit: { lines: 4, rows: 4 },
  expenses: { lines: 3, rows: 4 },
  netProfit: { lines: 6, rows: 0, link: true },
  productsSold: { lines: 0, rows: 6 },
  customers: { lines: 0, rows: 6 },
};

function MetricSkeleton({ metric, cardStyle }: { metric: MetricKey; cardStyle: any }) {
  const { c } = React.useContext(Ctx);
  const layout = SKELETON_LAYOUT[metric];
  const lineRow = (key: number, total = false) => (
    <View key={key} style={[styles.line, total && { borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, paddingTop: 10 }]}>
      <SkeletonLoader height={total ? 16 : 14} width={total ? '40%' : '50%'} />
      <View style={{ flex: 1 }} />
      <SkeletonLoader height={total ? 16 : 14} width={total ? 80 : 64} />
    </View>
  );
  return (
    <>
      <View style={cardStyle}>
        <SkeletonLoader height={12} width="35%" />
        <SkeletonLoader height={34} width="55%" style={{ marginTop: 8 }} />
        <SkeletonLoader height={13} width="30%" style={{ marginTop: 8 }} />
        <View style={{ borderTopWidth: 1, borderTopColor: c.border, marginTop: 12, paddingTop: 12, gap: 6 }}>
          <SkeletonLoader height={13} width="100%" />
          <SkeletonLoader height={13} width="85%" />
        </View>
      </View>

      {layout.lines > 0 && (
        <View style={cardStyle}>
          <SkeletonLoader height={15} width="45%" style={{ marginBottom: 10 }} />
          {Array.from({ length: layout.lines }, (_, i) => lineRow(i))}
          {lineRow(layout.lines, true)}
          {layout.tiles && (
            <View style={styles.tiles}>
              {[0, 1].map(i => (
                <View key={i} style={[styles.tile, { backgroundColor: c.border + '55' }]}>
                  <SkeletonLoader height={17} width="70%" />
                  <SkeletonLoader height={12} width="55%" style={{ marginTop: 6 }} />
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {layout.link && <SkeletonLoader height={50} width="100%" borderRadius={12} style={{ marginBottom: 12 }} />}

      {layout.rows > 0 && (
        <View style={cardStyle}>
          <SkeletonLoader height={15} width="35%" style={{ marginBottom: 10 }} />
          {Array.from({ length: layout.rows }, (_, i) => (
            <View key={i} style={[styles.listRow, { borderTopColor: c.border }]}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <SkeletonLoader height={14} width={i % 2 ? '55%' : '70%'} />
                <SkeletonLoader height={12} width="40%" style={{ marginTop: 6 }} />
              </View>
              <SkeletonLoader height={14} width={60} />
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/**
 * Opened from a dashboard card: the card's number, how it is worked out, and the rows
 * behind it. ?metric=<MetricKey>&year=&month=&currencyId= (year/month as on the dashboard).
 */
export default function MetricDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ metric?: string; year?: string; month?: string; currencyId?: string }>();
  const metric: MetricKey = METRICS.includes(params.metric as MetricKey) ? (params.metric as MetricKey) : 'monthlyRevenue';
  const year = params.year ? parseInt(params.year, 10) : undefined;
  const month = params.month ? parseInt(params.month, 10) : undefined;
  const currencyId = params.currencyId || undefined;
  const isToday = metric === 'todayRevenue';

  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { currentBusiness } = useAuth();
  const { formatPrice } = useCurrencyContext();
  const fmt = (n: number) => formatPrice(n, currencyId);

  const c = {
    bg: isDark ? '#111827' : '#f9fafb',
    text: isDark ? '#f9fafb' : '#111827',
    sub: isDark ? '#9ca3af' : '#6b7280',
    card: isDark ? '#1f2937' : '#ffffff',
    border: isDark ? '#374151' : '#e5e7eb',
    chip: isDark ? '#374151' : '#f3f4f6',
    green: '#059669',
    red: '#dc2626',
    blue: '#2563eb',
    amber: '#d97706',
  };

  const range = useMemo(() => (isToday ? todayRange() : monthRange(year, month)), [isToday, year, month]);
  const periodLabel = isToday
    ? `${t('metricDetail.today')} · ${format(new Date(range.start), 'd MMM yyyy')}`
    : format(new Date(range.start), 'MMMM yyyy');

  const [data, setData] = useState<MetricDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (!currentBusiness?.id) { setLoading(false); return; }
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      setData(await metricDetailService.getDetail(currentBusiness.id, range.start, range.end, currencyId, !isToday));
      setError(null);
    } catch (e) {
      console.error('Error loading metric detail:', e);
      setError(t('metricDetail.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentBusiness?.id, range.start, range.end, currencyId, isToday, t]);

  useEffect(() => { load(); }, [load]);

  // ---- derived figures -------------------------------------------------------
  const st = data?.statement;
  const revenue = data?.revenue.grossRevenue ?? 0;
  const refunds = data?.revenue.refunds ?? 0;
  const cogs = st ? st.cogs.total : 0;
  const writeOffs = st ? st.inventory.writeOffs : 0;
  const found = st ? st.inventory.found : 0;
  const grossProfit = st ? st.grossProfit : 0;
  const courierFees = st ? st.expenses.deliveryFees : 0;
  const operating = st ? st.expenses.operating : 0;
  const totalExpenses = st ? st.expenses.total : 0;
  const netProfit = st ? st.netIncome : 0;
  const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

  const productRevenueSum = (data?.products || []).reduce((s, p) => s + p.revenue, 0);
  const productCostSum = (data?.products || []).reduce((s, p) => s + p.cost, 0);
  const revenueGap = revenue - productRevenueSum;
  const cogsGap = cogs - productCostSum;
  const missingCostProducts = (data?.products || []).filter(p => p.missingCost);

  const hero: { value: string; meta?: string; color?: string } = (() => {
    if (!data) return { value: '' };
    switch (metric) {
      case 'todayRevenue':
      case 'monthlyRevenue':
        return { value: fmt(revenue), meta: t('metricDetail.salesCount', { count: data.salesCount }) };
      case 'cogs':
        return { value: fmt(cogs), meta: t('metricDetail.shareOfRevenue', { pct: pct(cogs, revenue).toFixed(1) }) };
      case 'grossProfit':
        return { value: fmt(grossProfit), meta: t('metricDetail.margin', { pct: pct(grossProfit, revenue).toFixed(1) }), color: grossProfit >= 0 ? c.green : c.red };
      case 'expenses':
        return { value: fmt(totalExpenses), meta: t('metricDetail.shareOfRevenue', { pct: pct(totalExpenses, revenue).toFixed(1) }) };
      case 'netProfit':
        return { value: fmt(netProfit), meta: t('metricDetail.margin', { pct: pct(netProfit, revenue).toFixed(1) }), color: netProfit >= 0 ? c.green : c.red };
      case 'productsSold':
        return {
          value: String(data.unitsSold),
          meta: data.unitsReturned > 0
            ? `${t('metricDetail.salesCount', { count: data.salesCount })} · ${t('metricDetail.returnedCount', { count: data.unitsReturned })}`
            : t('metricDetail.salesCount', { count: data.salesCount }),
        };
      case 'customers':
        return {
          value: String(data.customers.length),
          meta: data.salesWithoutCustomer > 0 ? t('metricDetail.salesWithoutCustomer', { count: data.salesWithoutCustomer }) : undefined,
        };
    }
  })();

  // ---- small building blocks ---------------------------------------------------
  const cardStyle = StyleSheet.flatten([styles.card, { backgroundColor: c.card, borderColor: c.border }]);

  const openProduct = (id: string | null) => id && router.push(`/inventory/product-details?productId=${id}` as any);
  const openSale = (id: string) => router.push(`/(app)/(tabs)/sales/details/${id}` as any);

  const missingCostCard = () =>
    missingCostProducts.length === 0 ? null : (
      <Card style={StyleSheet.flatten([styles.card, { backgroundColor: isDark ? '#451a03' : '#fffbeb', borderColor: isDark ? '#92400e' : '#fde68a' }])}>
        <View style={styles.warnHeader}>
          <AlertTriangle size={18} color={c.amber} />
          <Text style={[styles.cardTitle, { color: c.text, marginLeft: 8, flex: 1 }]}>
            {t('metricDetail.missingCostTitle', { count: data?.missingCostUnits ?? 0 })}
          </Text>
        </View>
        <Text style={[styles.cardHint, { color: c.sub, marginBottom: 4 }]}>{t('metricDetail.missingCostBody')}</Text>
        {missingCostProducts.map(p => (
          <ListRow key={p.productId} title={p.name} value={t('metricDetail.soldCount', { count: p.sold - p.returned })} onPress={() => openProduct(p.productId)} />
        ))}
      </Card>
    );

  const productSub = (p: MetricProductRow) =>
    p.returned > 0
      ? `${t('metricDetail.soldCount', { count: p.sold })} · ${t('metricDetail.returnedCount', { count: p.returned })}`
      : t('metricDetail.soldCount', { count: p.sold });

  const revenueBreakdown = () => (
    <Card style={cardStyle}>
      <SectionTitle title={t('metricDetail.howWorkedOut')} />
      <Line label={t('metricDetail.salesAtCustomerPrice', { count: data!.salesCount })} value={revenue + refunds} />
      {refunds > CENT && <Line label={t('metricDetail.refunds')} value={refunds} sign="−" />}
      <Line label={t('metricDetail.revenue')} value={revenue} total />
      <View style={styles.tiles}>
        <View style={[styles.tile, { backgroundColor: c.chip }]}>
          <Text style={[styles.tileValue, { color: c.green }]} numberOfLines={1} adjustsFontSizeToFit>{fmt(data!.payment.paid.amount)}</Text>
          <Text style={[styles.tileLabel, { color: c.sub }]}>{t('metricDetail.paid')} · {t('metricDetail.ordersCount', { count: data!.payment.paid.orders })}</Text>
        </View>
        <View style={[styles.tile, { backgroundColor: c.chip }]}>
          <Text style={[styles.tileValue, { color: c.amber }]} numberOfLines={1} adjustsFontSizeToFit>{fmt(data!.payment.cod.amount)}</Text>
          <Text style={[styles.tileLabel, { color: c.sub }]}>{t('metricDetail.cod')} · {t('metricDetail.ordersCount', { count: data!.payment.cod.orders })}</Text>
        </View>
      </View>
      {data!.payment.none.orders > 0 && (
        <Text style={[styles.cardHint, { color: c.sub }]}>
          {t('metricDetail.noPaymentStatus', { count: data!.payment.none.orders, amount: fmt(data!.payment.none.amount) })}
        </Text>
      )}
    </Card>
  );

  const productsCard = (mode: 'revenue' | 'cost' | 'profit' | 'units') => {
    const rows = [...(data?.products || [])].sort((a, b) => {
      if (mode === 'cost') return b.cost - a.cost;
      if (mode === 'profit') return (b.revenue - b.cost) - (a.revenue - a.cost);
      if (mode === 'units') return (b.sold - b.returned) - (a.sold - a.returned);
      return b.revenue - a.revenue;
    });
    if (rows.length === 0) return null;
    const gap = mode === 'revenue' ? revenueGap : mode === 'cost' ? cogsGap : mode === 'profit' ? revenueGap - cogsGap : 0;
    return (
      <Card style={cardStyle}>
        <SectionTitle title={t('metricDetail.byProduct')} hint={mode === 'profit' ? t('metricDetail.byProductProfitHint') : undefined} />
        {rows.map(p => {
          const profit = p.revenue - p.cost;
          if (mode === 'cost') {
            return (
              <ListRow
                key={p.productId}
                title={p.name}
                subtitle={p.missingCost ? t('metricDetail.noCost') : `${p.sold - p.returned} × ${fmt(p.unitCost)}`}
                value={fmt(p.cost)}
                valueColor={p.missingCost ? c.amber : undefined}
                onPress={() => openProduct(p.productId)}
              />
            );
          }
          if (mode === 'profit') {
            return (
              <ListRow
                key={p.productId}
                title={p.name}
                subtitle={`${fmt(p.revenue)} − ${fmt(p.cost)}`}
                value={fmt(profit)}
                valueColor={profit >= 0 ? c.green : c.red}
                valueSub={t('metricDetail.margin', { pct: pct(profit, p.revenue).toFixed(0) })}
                onPress={() => openProduct(p.productId)}
              />
            );
          }
          if (mode === 'units') {
            return (
              <ListRow key={p.productId} title={p.name} subtitle={fmt(p.revenue)} value={String(p.sold)}
                valueSub={p.returned > 0 ? t('metricDetail.returnedCount', { count: p.returned }) : undefined}
                onPress={() => openProduct(p.productId)} />
            );
          }
          return <ListRow key={p.productId} title={p.name} subtitle={productSub(p)} value={fmt(p.revenue)} onPress={() => openProduct(p.productId)} />;
        })}
        {Math.abs(gap) >= CENT && (
          <ListRow title={t('metricDetail.other')} subtitle={t('metricDetail.otherHint')} value={fmt(gap)} />
        )}
      </Card>
    );
  };

  const salesList = () =>
    data!.sales.length === 0 ? null : (
      <Card style={cardStyle}>
        <SectionTitle title={t('metricDetail.sales')} />
        {data!.sales.map(s => (
          <ListRow
            key={s.id}
            title={s.customerName || t('metricDetail.noCustomer')}
            subtitle={`${format(new Date(s.date), 'HH:mm')} · ${t('metricDetail.itemsCount', { count: s.units })}${s.paymentStatus === 'cod' ? ` · ${t('metricDetail.cod')}` : ''}`}
            value={fmt(s.revenue)}
            onPress={() => openSale(s.id)}
          />
        ))}
      </Card>
    );

  const daysList = () =>
    data!.days.length === 0 ? null : (
      <Card style={cardStyle}>
        <SectionTitle title={t('metricDetail.byDay')} />
        {data!.days.map(d => (
          <ListRow key={d.date} title={format(new Date(`${d.date}T00:00:00`), 'EEE d MMM')} subtitle={t('metricDetail.ordersCount', { count: d.orders })} value={fmt(d.revenue)} />
        ))}
      </Card>
    );

  const adjustmentsList = () =>
    data!.adjustments.length === 0 ? null : (
      <Card style={cardStyle}>
        <SectionTitle title={t('metricDetail.stockChanges')} hint={t('metricDetail.stockChangesHint')} />
        {data!.adjustments.map(a => (
          <ListRow
            key={a.id}
            title={a.productName}
            subtitle={`${t(`metricDetail.reasons.${a.reason}`, { defaultValue: a.reason })} · ${format(new Date(a.date), 'd MMM')} · ${a.quantity > 0 ? '+' : ''}${a.quantity}`}
            value={`${a.cost >= 0 ? '+' : '−'} ${fmt(Math.abs(a.cost))}`}
            valueColor={a.cost >= 0 ? c.green : c.red}
            onPress={() => openProduct(a.productId)}
          />
        ))}
      </Card>
    );

  const profitLines = (throughNet: boolean) => (
    <>
      <Line label={t('metricDetail.revenue')} value={revenue} />
      <Line label={t('metricDetail.cogs')} value={cogs} sign="−" />
      {writeOffs > CENT && <Line label={t('metricDetail.stockWrittenOff')} value={writeOffs} sign="−" />}
      {found > CENT && <Line label={t('metricDetail.stockFound')} value={found} sign="+" hint={t('metricDetail.stockFoundHint')} />}
      <Line label={t('metricDetail.grossProfit')} value={grossProfit} total={!throughNet} color={throughNet ? undefined : grossProfit >= 0 ? c.green : c.red} />
      {throughNet && (
        <>
          <Line label={t('metricDetail.operatingExpenses')} value={operating} sign="−" />
          {courierFees > CENT && <Line label={t('metricDetail.courierFees')} value={courierFees} sign="−" />}
          <Line label={t('metricDetail.netProfit')} value={netProfit} total color={netProfit >= 0 ? c.green : c.red} />
        </>
      )}
    </>
  );

  const openStatement = () =>
    router.push(`/reports/income-statement?startDate=${range.start}&endDate=${range.end}${currencyId ? `&currencyId=${currencyId}` : ''}` as any);

  // ---- per-metric body -----------------------------------------------------------
  const body = () => {
    if (!data) return null;
    const empty = data.salesCount === 0 && data.expenses.length === 0 && data.adjustments.length === 0;
    if (empty) {
      return (
        <Card style={cardStyle}>
          <Text style={[styles.emptyText, { color: c.sub }]}>{t('metricDetail.empty')}</Text>
        </Card>
      );
    }
    switch (metric) {
      case 'todayRevenue':
        return (<>{revenueBreakdown()}{salesList()}{productsCard('revenue')}</>);
      case 'monthlyRevenue':
        return (<>{revenueBreakdown()}{productsCard('revenue')}{daysList()}</>);
      case 'cogs': {
        const computed = data.cogs.sold - data.cogs.returned;
        return (
          <>
            <Card style={cardStyle}>
              <SectionTitle title={t('metricDetail.howWorkedOut')} />
              <Line label={t('metricDetail.costOfItemsSold', { count: data.unitsSold })} value={data.cogs.sold} />
              {data.cogs.returned > CENT && <Line label={t('metricDetail.costOfReturned', { count: data.unitsReturned })} value={data.cogs.returned} sign="−" />}
              {Math.abs(cogs - computed) >= CENT && <Line label={t('metricDetail.other')} value={cogs - computed} sign={cogs - computed >= 0 ? '+' : '−'} />}
              <Line label={t('metricDetail.cogs')} value={cogs} total />
            </Card>
            {missingCostCard()}
            {productsCard('cost')}
          </>
        );
      }
      case 'grossProfit':
        return (
          <>
            <Card style={cardStyle}>
              <SectionTitle title={t('metricDetail.howWorkedOut')} />
              {profitLines(false)}
            </Card>
            {missingCostCard()}
            {productsCard('profit')}
            {adjustmentsList()}
            <Text style={[styles.footnote, { color: c.sub }]}>{t('metricDetail.grossProfitNote')}</Text>
          </>
        );
      case 'expenses':
        return (
          <>
            <Card style={cardStyle}>
              <SectionTitle title={t('metricDetail.howWorkedOut')} />
              {(st?.expenses.categories || []).map(cat => <Line key={cat.category} label={cat.category} value={cat.total} />)}
              {courierFees > CENT && (
                <Line label={t('metricDetail.courierFees')} value={courierFees} hint={t('metricDetail.courierFeesOn', { count: data.salesWithCourierFee })} />
              )}
              <Line label={t('metricDetail.totalExpenses')} value={totalExpenses} total />
            </Card>
            {data.expenses.length > 0 && (
              <Card style={cardStyle}>
                <SectionTitle title={t('metricDetail.expensesList')} />
                {data.expenses.map(e => (
                  <ListRow
                    key={e.id}
                    title={e.description || e.category}
                    subtitle={`${e.category}${e.date ? ` · ${format(new Date(e.date), 'd MMM')}` : ''}`}
                    value={fmt(e.amount)}
                  />
                ))}
              </Card>
            )}
            {courierFees > CENT && <Text style={[styles.footnote, { color: c.sub }]}>{t('metricDetail.courierFeesNote')}</Text>}
          </>
        );
      case 'netProfit':
        return (
          <>
            <Card style={cardStyle}>
              <SectionTitle title={t('metricDetail.howWorkedOut')} />
              {profitLines(true)}
            </Card>
            {missingCostCard()}
            <LinkButton label={t('metricDetail.fullStatement')} onPress={openStatement} />
          </>
        );
      case 'productsSold':
        return (<>{productsCard('units')}</>);
      case 'customers':
        return data.customers.length === 0 ? (
          <Card style={cardStyle}><Text style={[styles.emptyText, { color: c.sub }]}>{t('metricDetail.noCustomers')}</Text></Card>
        ) : (
          <Card style={cardStyle}>
            <SectionTitle title={t('metricDetail.customersList')} />
            {data.customers.map(cu => (
              <ListRow
                key={cu.id}
                title={cu.walkIn ? `${cu.name} · ${t('metricDetail.walkIn')}` : cu.name}
                subtitle={[cu.phone, t('metricDetail.ordersCount', { count: cu.orders })].filter(Boolean).join(' · ')}
                value={fmt(cu.spent)}
                onPress={() => router.push(`/customer-orders/${cu.id}` as any)}
              />
            ))}
          </Card>
        );
    }
  };

  return (
    <Ctx.Provider value={{ c, fmt }}>
    <View style={[styles.container, { backgroundColor: c.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerButton} onPress={() => router.back()}>
          <ArrowLeft size={24} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{t(TITLE_KEYS[metric])}</Text>
        <View style={styles.headerButton}><View style={{ width: 24 }} /></View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >
        {loading ? (
          <MetricSkeleton metric={metric} cardStyle={cardStyle} />
        ) : error || !data ? (
          <Card style={cardStyle}>
            <Text style={[styles.emptyText, { color: c.red }]}>{error || t('metricDetail.loadError')}</Text>
          </Card>
        ) : (
          <>
            <Card style={cardStyle}>
              <Text style={[styles.heroLabel, { color: c.sub }]}>{periodLabel}</Text>
              <Text style={[styles.heroValue, { color: hero.color || c.text }]} numberOfLines={1} adjustsFontSizeToFit>{hero.value}</Text>
              {hero.meta ? <Text style={[styles.heroMeta, { color: c.sub }]}>{hero.meta}</Text> : null}
              <Text style={[styles.explain, { color: c.sub, borderTopColor: c.border }]}>{t(`metricDetail.explain.${metric}`)}</Text>
            </Card>
            {body()}
          </>
        )}
      </ScrollView>
    </View>
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 60, paddingBottom: 8 },
  headerButton: { padding: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
  content: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 40 },
  card: { padding: 16, borderWidth: 1, borderRadius: 12, marginBottom: 12 },
  heroLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  heroValue: { fontSize: 32, fontWeight: '800', marginTop: 2 },
  heroMeta: { fontSize: 13, marginTop: 2 },
  explain: { fontSize: 13, lineHeight: 19, marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardHint: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  line: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 12 },
  lineLabel: { fontSize: 14 },
  lineLabelTotal: { fontSize: 15, fontWeight: '700' },
  lineHint: { fontSize: 11, marginTop: 1 },
  lineValue: { fontSize: 14, fontWeight: '600' },
  lineValueTotal: { fontSize: 16, fontWeight: '800' },
  tiles: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 4 },
  tile: { flex: 1, padding: 12, borderRadius: 10 },
  tileValue: { fontSize: 17, fontWeight: '700' },
  tileLabel: { fontSize: 12, marginTop: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1 },
  listTitle: { fontSize: 14, fontWeight: '600' },
  listSub: { fontSize: 12, marginTop: 2 },
  listValue: { fontSize: 14, fontWeight: '700' },
  warnHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  linkButton: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 12 },
  linkText: { flex: 1, fontSize: 15, fontWeight: '600' },
  footnote: { fontSize: 12, lineHeight: 17, paddingHorizontal: 4, marginBottom: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', paddingVertical: 16 },
});
