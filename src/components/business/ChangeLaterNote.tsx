import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Pencil } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';

/** Under a new business's name: says the name is not final, so nobody stalls on it. */
export function ChangeLaterNote() {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: isDark ? '#1e3a8a33' : '#eff6ff', borderColor: isDark ? '#1e40af' : '#bfdbfe' }]}>
      <Pencil size={14} color="#2563eb" />
      <Text style={[styles.text, { color: isDark ? '#bfdbfe' : '#1e40af' }]}>{t('business.changeLaterNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: -4,
    marginBottom: 16,
  },
  text: { flex: 1, fontSize: 13, lineHeight: 18 },
});
