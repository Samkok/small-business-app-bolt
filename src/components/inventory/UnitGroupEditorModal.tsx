import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';
import { Button } from '@/src/components/ui/Button';
import Input from '@/src/components/ui/Input';
import { unitService, UnitGroup } from '@/src/services/units';
import {
  EMPTY_PACK_DRAFT,
  PackDraft,
  PackDraftEditor,
  packDraftName,
  packDraftProblem,
  packDraftToUnits,
} from '@/src/components/products/ProductWizardParts';

interface UnitGroupEditorModalProps {
  visible: boolean;
  businessId: string;
  onClose: () => void;
  onSaved: (group: UnitGroup) => void;
}

/**
 * A new pack size, asked as plain questions (the single item, the pack, how many; optionally a
 * bigger pack) instead of a list of units with conversion factors. The group name is made from
 * the answers ("Box of 24 Can") unless the owner types one.
 */
export function UnitGroupEditorModal({
  visible,
  businessId,
  onClose,
  onSaved,
}: UnitGroupEditorModalProps) {
  const { isDark } = useTheme();
  const { t } = useTranslation();
  const [groupName, setGroupName] = useState('');
  const [draft, setDraft] = useState<PackDraft>(EMPTY_PACK_DRAFT);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (visible) {
      setGroupName('');
      setDraft(EMPTY_PACK_DRAFT);
      setFormError('');
    }
  }, [visible]);

  const handleSave = async () => {
    const problem = packDraftProblem(draft);
    if (problem) {
      setFormError(t(problem));
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const { group } = await unitService.createUnitGroupWithUnits({
        business_id: businessId,
        name: groupName.trim() || packDraftName(draft),
        units: packDraftToUnits(draft),
      });
      onSaved(group);
      onClose();
    } catch (err: any) {
      setFormError(err?.message || t('productWizard.packSaveError'));
    } finally {
      setSaving(false);
    }
  };

  const cardText = isDark ? '#f9fafb' : '#111827';
  const cardMuted = isDark ? '#9ca3af' : '#6b7280';
  const complete = !packDraftProblem(draft);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={[styles.sheet, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: cardText }]}>{t('productWizard.newPackTitle')}</Text>
            <TouchableOpacity onPress={onClose}>
              <X size={22} color={cardText} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.sectionLabel, { color: cardMuted }]}>{t('productWizard.newPackIntro')}</Text>

          <ScrollView keyboardShouldPersistTaps="handled">
            <PackDraftEditor draft={draft} onChange={setDraft} isDark={isDark} />
            <Input
              label={t('productWizard.groupNameLabel')}
              value={groupName}
              onChangeText={setGroupName}
              placeholder={complete ? packDraftName(draft) : t('productWizard.groupNamePlaceholder')}
              hint={t('productWizard.groupNameHint')}
            />
            {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
          </ScrollView>

          <View style={styles.footer}>
            <Button title={t('common.cancel', 'Cancel')} variant="outline" onPress={onClose} style={styles.btn} />
            <Button title={t('productWizard.createPack')} loading={saving} onPress={handleSave} style={styles.btn} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: '700' },
  footer: { flexDirection: 'row', gap: 12, marginTop: 12 },
  btn: { flex: 1 },
  sectionLabel: { fontSize: 13, marginBottom: 8, lineHeight: 18 },
  errorText: { color: '#dc2626', fontSize: 13, marginTop: 8 },
});
