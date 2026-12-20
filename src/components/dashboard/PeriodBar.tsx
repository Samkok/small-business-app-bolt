import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Calendar, ChevronDown } from 'lucide-react-native';
import { useTheme } from '@/src/context/ThemeContext';
import MonthPicker from '@/src/components/ui/MonthPicker';
import { CurrencyDropdown } from '@/src/components/ui/CurrencyDropdown';

interface Currency {
  id: string;
  code: string;
  symbol: string;
}

interface PeriodBarProps {
  selectedMonth: Date;
  onMonthChange: (month: Date) => void;
  currencies: Currency[];
  selectedCurrencyId: string | null;
  onCurrencyChange: (id: string) => void;
}

const LOCALES: Record<string, string> = { en: 'en-US', km: 'km-KH', zh: 'zh-CN' };

function monthLabel(date: Date, language: string): string {
  try {
    return date.toLocaleDateString(LOCALES[language] ?? 'en-US', { month: 'long', year: 'numeric' });
  } catch {
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
}

/**
 * Full-width bar on the dashboard that says which month the figures below cover, opens the
 * month picker, and holds the currency switch when the business has more than one currency.
 * Same card look as the Online menu row.
 */
export function PeriodBar({ selectedMonth, onMonthChange, currencies, selectedCurrencyId, onCurrencyChange }: PeriodBarProps) {
  const { t, i18n } = useTranslation();
  const { isDark } = useTheme();
  const colors = {
    bg: isDark ? '#1f2937' : '#ffffff',
    text: isDark ? '#f9fafb' : '#111827',
    subtext: isDark ? '#9ca3af' : '#6b7280',
    border: isDark ? '#374151' : '#e5e7eb',
  };

  const now = new Date();
  const isThisMonth = selectedMonth.getFullYear() === now.getFullYear() && selectedMonth.getMonth() === now.getMonth();
  const label = monthLabel(selectedMonth, i18n.language);
  const subtitle = isThisMonth ? t('dashboard.period.thisMonth') : t('dashboard.period.pastMonth');

  return (
    <View style={[styles.row, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <MonthPicker
        selectedMonth={selectedMonth}
        onMonthChange={onMonthChange}
        maxDate={now}
        containerStyle={styles.monthContainer}
        renderTrigger={open => (
          <TouchableOpacity
            style={styles.monthArea}
            onPress={open}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${label}. ${subtitle}. ${t('dashboard.period.change')}`}
          >
            <View style={styles.iconWrap}>
              <Calendar size={20} color="#2563eb" />
            </View>
            <View style={styles.textArea}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{label}</Text>
                <ChevronDown size={18} color={colors.subtext} />
              </View>
              <Text style={[styles.subtitle, { color: colors.subtext }]} numberOfLines={1}>{subtitle}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
      {!isThisMonth && (
        <TouchableOpacity
          style={styles.todayPill}
          onPress={() => onMonthChange(new Date())}
          accessibilityRole="button"
        >
          <Text style={styles.todayPillText}>{t('dashboard.period.backToThisMonth')}</Text>
        </TouchableOpacity>
      )}
      {currencies.length > 1 && (
        <CurrencyDropdown
          currencies={currencies}
          selectedCurrencyId={selectedCurrencyId}
          onSelect={onCurrencyChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    marginBottom: 16,
  },
  monthContainer: { flex: 1 },
  monthArea: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#2563eb1a', alignItems: 'center', justifyContent: 'center' },
  textArea: { flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  subtitle: { fontSize: 12, marginTop: 2 },
  todayPill: { backgroundColor: '#2563eb1a', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  todayPillText: { color: '#2563eb', fontSize: 12, fontWeight: '600' },
});
