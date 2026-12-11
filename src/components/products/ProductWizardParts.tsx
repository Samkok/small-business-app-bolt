import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react-native';
import Input from '@/src/components/ui/Input';

/** Adding a product: name, how it is sold, price (ProductForm), then stock (AddProductFlow). */
export const ADD_PRODUCT_STEPS = 4;

export type SellMode = 'single' | 'packs';

/** A pack size typed in the wizard: the single item's name and its packs, smallest pack first. */
export interface PackDraft {
  base: string;
  /** count = how many of the unit below fit in this pack */
  packs: Array<{ name: string; count: string }>;
}

export const EMPTY_PACK_DRAFT: PackDraft = { base: '', packs: [{ name: '', count: '' }] };

/** null when the draft is complete; otherwise the translation key of what is missing. */
export function packDraftProblem(draft: PackDraft): string | null {
  if (!draft.base.trim()) return 'productWizard.packErrorBase';
  for (const p of draft.packs) {
    if (!p.name.trim()) return 'productWizard.packErrorName';
    if (!((parseInt(p.count, 10) || 0) > 1)) return 'productWizard.packErrorCount';
  }
  return null;
}

/** Units for unitService.createUnitGroupWithUnits: largest first, factors in single items. */
export function packDraftToUnits(draft: PackDraft) {
  let factor = 1;
  const ascending = [{ name: draft.base.trim(), conversion_factor_to_base: 1 }];
  for (const p of draft.packs) {
    factor *= parseInt(p.count, 10) || 1;
    ascending.push({ name: p.name.trim(), conversion_factor_to_base: factor });
  }
  return ascending.reverse();
}

/** "Carton of 10 Box of 24 Can": the group name, readable in the unit group list. */
export function packDraftName(draft: PackDraft) {
  return [...draft.packs].reverse().map(p => `${p.name.trim()} of ${parseInt(p.count, 10)}`).join(' ')
    + ` ${draft.base.trim()}`;
}

/** "1 Box = 24 Can · 1 Carton = 240 Can" for a group's units. */
export function unitsSummary(units: Array<{ name: string; conversion_factor_to_base: number; is_base_unit: boolean }>) {
  const base = units.find(u => u.is_base_unit);
  if (!base) return '';
  return units
    .filter(u => !u.is_base_unit)
    .sort((a, b) => a.conversion_factor_to_base - b.conversion_factor_to_base)
    .map(u => `1 ${u.name} = ${u.conversion_factor_to_base} ${base.name}`)
    .join(' · ');
}

export function WizardHeader({ step, title, hint, isDark }: { step: number; title: string; hint?: string; isDark: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.progress}>
        {Array.from({ length: ADD_PRODUCT_STEPS }, (_, i) => (
          <View
            key={i}
            style={[styles.progressSegment, { backgroundColor: i < step ? '#2563eb' : (isDark ? '#374151' : '#e5e7eb') }]}
          />
        ))}
      </View>
      <Text style={styles.stepLabel}>{t('productFlow.step', { step, total: ADD_PRODUCT_STEPS })}</Text>
      <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>{title}</Text>
      {hint ? <Text style={[styles.hint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{hint}</Text> : null}
    </View>
  );
}

/** A big tappable choice with a radio dot. */
export function ChoiceCard({ title, hint, selected, onPress, isDark }: {
  title: string; hint?: string; selected: boolean; onPress: () => void; isDark: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.choice,
        {
          borderColor: selected ? '#2563eb' : (isDark ? '#374151' : '#e5e7eb'),
          backgroundColor: selected ? (isDark ? '#1e3a5f' : '#eff6ff') : (isDark ? '#1f2937' : '#ffffff'),
        },
      ]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      <View style={[styles.radio, { borderColor: selected ? '#2563eb' : (isDark ? '#6b7280' : '#9ca3af') }]}>
        {selected && <View style={styles.radioDot} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.choiceTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>{title}</Text>
        {hint ? <Text style={[styles.choiceHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{hint}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

/** Three plain questions instead of the unit group editor: one item, the pack, how many. */
export function PackDraftEditor({ draft, onChange, isDark }: { draft: PackDraft; onChange: (d: PackDraft) => void; isDark: boolean }) {
  const { t } = useTranslation();
  const base = draft.base.trim() || t('productWizard.itemFallback');
  const setPack = (i: number, patch: Partial<{ name: string; count: string }>) =>
    onChange({ ...draft, packs: draft.packs.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  return (
    <View style={[styles.packBox, { backgroundColor: isDark ? '#111827' : '#f8fafc', borderColor: isDark ? '#374151' : '#e2e8f0' }]}>
      <Input
        label={t('productWizard.baseLabel')}
        value={draft.base}
        onChangeText={(v: string) => onChange({ ...draft, base: v })}
        placeholder={t('productWizard.basePlaceholder')}
      />
      {draft.packs.map((p, i) => {
        const below = i === 0 ? base : (draft.packs[i - 1].name.trim() || t('productWizard.packFallback'));
        const name = p.name.trim() || t('productWizard.packFallback');
        return (
          <View key={i}>
            {i > 0 && (
              <View style={styles.biggerHeader}>
                <Text style={[styles.biggerTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>{t('productWizard.biggerPack')}</Text>
                <TouchableOpacity
                  onPress={() => onChange({ ...draft, packs: draft.packs.filter((_, j) => j !== i) })}
                  accessibilityLabel={t('productWizard.removeBiggerPack')}
                  style={{ padding: 6 }}
                >
                  <X size={18} color="#dc2626" />
                </TouchableOpacity>
              </View>
            )}
            <Input
              label={i === 0 ? t('productWizard.packLabel') : t('productWizard.biggerPackLabel')}
              value={p.name}
              onChangeText={(v: string) => setPack(i, { name: v })}
              placeholder={i === 0 ? t('productWizard.packPlaceholder') : t('productWizard.biggerPackPlaceholder')}
            />
            <Input
              label={t('productWizard.countLabel', { below, pack: name })}
              value={p.count}
              onChangeText={(v: string) => setPack(i, { count: v.replace(/[^\d]/g, '') })}
              placeholder={i === 0 ? '24' : '10'}
              keyboardType="number-pad"
            />
            {(parseInt(p.count, 10) || 0) > 1 && (
              <Text style={styles.packSentence}>1 {name} = {parseInt(p.count, 10)} {below}</Text>
            )}
          </View>
        );
      })}
      {draft.packs.length < 2 && (
        <TouchableOpacity
          style={styles.addBigger}
          onPress={() => onChange({ ...draft, packs: [...draft.packs, { name: '', count: '' }] })}
          accessibilityRole="button"
        >
          <Plus size={16} color="#2563eb" />
          <Text style={styles.addBiggerText}>{t('productWizard.addBiggerPack')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Margin under the price and cost: a plain number, or a warning when it looks wrong. */
export function MarginHint({ price, cost, isDark, unitName }: { price: string; cost: string; isDark: boolean; unitName?: string }) {
  const { t } = useTranslation();
  const pv = parseFloat(price);
  const cv = parseFloat(cost);
  if (!(pv > 0) || !(cv > 0)) return null;
  const margin = ((pv - cv) / pv) * 100;
  const warn = cv > pv ? t('productWizard.marginLoss')
    : margin > 95 ? t('productWizard.marginHigh') : null;
  return (
    <Text style={[styles.margin, { color: warn ? '#b45309' : (isDark ? '#9ca3af' : '#6b7280') }]}>
      {warn ?? t('productWizard.margin', { margin: margin.toFixed(1), profit: (pv - cv).toFixed(2), unit: unitName || t('productWizard.itemFallback') })}
    </Text>
  );
}

/** A quiet "+ Add ..." link that opens an optional field. */
export function OptionalLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.optionalLink} onPress={onPress} accessibilityRole="button">
      <Plus size={16} color="#2563eb" />
      <Text style={styles.optionalLinkText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  progressSegment: { flex: 1, height: 4, borderRadius: 2 },
  stepLabel: { fontSize: 12, fontWeight: '700', color: '#2563eb', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  title: { fontSize: 22, fontWeight: '700' },
  hint: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 12, padding: 16, marginBottom: 10 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#2563eb' },
  choiceTitle: { fontSize: 16, fontWeight: '700' },
  choiceHint: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  packBox: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 4, marginBottom: 10 },
  packSentence: { fontSize: 14, fontWeight: '700', color: '#059669', marginTop: -6, marginBottom: 12 },
  biggerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 4 },
  biggerTitle: { fontSize: 14, fontWeight: '700' },
  addBigger: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  addBiggerText: { color: '#2563eb', fontWeight: '600', fontSize: 14 },
  margin: { fontSize: 13, marginTop: -8, marginBottom: 12 },
  optionalLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10 },
  optionalLinkText: { color: '#2563eb', fontWeight: '600', fontSize: 15 },
});
