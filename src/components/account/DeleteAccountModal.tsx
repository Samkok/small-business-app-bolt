import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet, 
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useTranslation } from '@/src/locales';
import { useTheme } from '@/src/context/ThemeContext';
import { Button } from '@/src/components/ui/Button';
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Trash2,
  Check,
  Building
} from 'lucide-react-native';
import { AccountDeletePreview, type DeleteAccountOptions, type DeleteProgress, type DeleteStage } from '@/src/services/account';
import { getSignInProviders, getAppleAuthorizationCode } from '@/src/services/socialAuth';

const CONFIRM_WORD = 'DELETE';
const STAGES: DeleteStage[] = ['businesses', 'memberships', 'profile', 'account', 'signout'];

// Share of the bar each stage has finished when it starts (businesses fill 0 to 0.6 as they go)
function progressFraction(p: DeleteProgress | null): number {
  if (!p) return 0.03;
  switch (p.stage) {
    case 'businesses': return p.total > 0 ? 0.05 + 0.55 * (p.done / p.total) : 0.05;
    case 'memberships': return 0.65;
    case 'profile': return 0.75;
    case 'account': return 0.85;
    case 'signout': return 0.97;
  }
}
import { SheetModal } from '@/src/components/ui/SheetModal';

interface DeleteAccountModalProps {
  visible: boolean;
  userEmail: string;
  preview: AccountDeletePreview;
  onClose: () => void;
  /** Runs the deletion; reports progress and throws on failure (the modal shows the error). */
  onComplete: (options: DeleteAccountOptions) => Promise<void>;
}

type Step = 1 | 2 | 3 | 4;

export function DeleteAccountModal({
  visible,
  userEmail,
  preview,
  onClose,
  onComplete
}: DeleteAccountModalProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();

  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [agreeAllBusinesses, setAgreeAllBusinesses] = useState(false);
  const [agreeAllData, setAgreeAllData] = useState(false);
  const [agreeNoUndo, setAgreeNoUndo] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [providers, setProviders] = useState<string[]>([]);
  const [progress, setProgress] = useState<DeleteProgress | null>(null);
  const [confirming, setConfirming] = useState(false);

  // Apple and Google accounts may have no password and a hidden relay email: they confirm by typing DELETE
  const confirmByEmail = !!userEmail && providers.includes('email') && !/privaterelay\.appleid\.com$/i.test(userEmail);
  const usesApple = providers.includes('apple');
  const confirmTarget = confirmByEmail ? userEmail : CONFIRM_WORD;
  const confirmMatches = confirmByEmail ? emailInput.trim().toLowerCase() === userEmail.toLowerCase() : emailInput.trim().toUpperCase() === CONFIRM_WORD;

  useEffect(() => {
    if (visible) {
      setCurrentStep(1);
      setAgreeAllBusinesses(false);
      setAgreeAllData(false);
      setAgreeNoUndo(false);
      setEmailInput('');
      setEmailError(false);
      setDeletionError(null);
      setProgress(null);
      setConfirming(false);
      getSignInProviders().then(setProviders).catch(() => setProviders(['email']));
    }
  }, [visible]);

  const handleNextStep = () => {
    if (currentStep === 1 && agreeAllBusinesses && agreeAllData && agreeNoUndo) {
      setCurrentStep(2);
    }
  };

  const handleBack = () => {
    if (currentStep === 2) {
      setCurrentStep(1);
      setEmailInput('');
      setEmailError(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmMatches) {
      setEmailError(true);
      return;
    }
    if (confirming) return;
    setConfirming(true);
    let appleAuthorizationCode: string | undefined;
    if (usesApple && Platform.OS === 'ios') {
      // Apple asks the user to confirm; its code lets the server revoke the app's Apple sign-in
      const apple = await getAppleAuthorizationCode();
      if (apple.status === 'cancelled') {
        setConfirming(false);
        return;
      }
      if (apple.status === 'success') appleAuthorizationCode = apple.code;
    }
    setProgress(null);
    setCurrentStep(3);
    try {
      await onComplete({ onProgress: setProgress, appleAuthorizationCode });
      setCurrentStep(4);
    } catch (error: any) {
      console.error('[DeleteAccountModal] deletion failed:', error);
      setDeletionError(error?.message || t('deleteAccount.errorMessage'));
    } finally {
      setConfirming(false);
    }
  };

  const handleRetry = () => {
    setCurrentStep(1);
    setDeletionError(null);
  };

  const renderStep1 = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={[styles.warningIconContainer, { backgroundColor: '#fee2e2' }]}>
          <AlertTriangle size={32} color="#dc2626" />
        </View>
        <Text style={[styles.stepTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.step1Title')}
        </Text>
        <Text style={[styles.warningText, { color: '#dc2626' }]}>
          {t('deleteAccount.warningHeader')}
        </Text>
      </View>

      <View style={[styles.businessCountBox, { backgroundColor: isDark ? '#374151' : '#fff3cd', borderColor: '#ffc107', borderWidth: 2 }]}>
        <Text style={[styles.businessCountText, { color: isDark ? '#ffc107' : '#856404' }]}>
          {t('deleteAccount.businessesCount', { count: preview.totalBusinessesCount })}
        </Text>
      </View>

      {preview.ownedBusinesses.length > 0 && (
        <View style={styles.businessesSection}>
          <Text style={[styles.businessesHeader, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('deleteAccount.ownedBusinessesHeader')}
          </Text>
          <ScrollView style={styles.businessesList} nestedScrollEnabled>
            {preview.ownedBusinesses.map((business) => (
              <View
                key={business.id}
                style={[styles.businessCard, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
              >
                <Building size={16} color={isDark ? '#9ca3af' : '#6b7280'} />
                <Text style={[styles.businessName, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  {business.business_name}
                </Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={[styles.dataPreviewBox, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}>
        <Text style={[styles.dataPreviewTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.allDataWarning')}
        </Text>
        <View style={styles.dataStats}>
          <Text style={[styles.dataStat, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('deleteAccount.totalSales')}: {preview.totalSalesCount}
          </Text>
          <Text style={[styles.dataStat, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('deleteAccount.totalExpenses')}: {preview.totalExpensesCount}
          </Text>
          <Text style={[styles.dataStat, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('deleteAccount.totalCustomers')}: {preview.totalCustomersCount}
          </Text>
          <Text style={[styles.dataStat, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('deleteAccount.totalProducts')}: {preview.totalProductsCount}
          </Text>
        </View>
      </View>

      <View style={styles.consequencesContainer}>
        <Text style={[styles.consequencesTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.consequences')}
        </Text>

        {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
          <View key={num} style={styles.consequenceItem}>
            <View style={styles.bulletPoint}>
              <View style={[styles.bullet, { backgroundColor: '#dc2626' }]} />
            </View>
            <Text style={[styles.consequenceText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              {num === 1
                ? t('deleteAccount.consequence1', { count: preview.totalBusinessesCount })
                : t(`deleteAccount.consequence${num}`)}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.checkboxContainer}>
        <TouchableOpacity
          style={styles.checkboxRow}
          onPress={() => setAgreeAllBusinesses(!agreeAllBusinesses)}
        >
          <View style={[
            styles.checkbox,
            {
              borderColor: isDark ? '#4b5563' : '#d1d5db',
              backgroundColor: agreeAllBusinesses ? '#2563eb' : 'transparent'
            }
          ]}>
            {agreeAllBusinesses && <Check size={16} color="#ffffff" />}
          </View>
          <Text style={[styles.checkboxLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('deleteAccount.agreeAllBusinesses')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.checkboxRow}
          onPress={() => setAgreeAllData(!agreeAllData)}
        >
          <View style={[
            styles.checkbox,
            {
              borderColor: isDark ? '#4b5563' : '#d1d5db',
              backgroundColor: agreeAllData ? '#2563eb' : 'transparent'
            }
          ]}>
            {agreeAllData && <Check size={16} color="#ffffff" />}
          </View>
          <Text style={[styles.checkboxLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('deleteAccount.agreeAllData')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.checkboxRow}
          onPress={() => setAgreeNoUndo(!agreeNoUndo)}
        >
          <View style={[
            styles.checkbox,
            {
              borderColor: isDark ? '#4b5563' : '#d1d5db',
              backgroundColor: agreeNoUndo ? '#2563eb' : 'transparent'
            }
          ]}>
            {agreeNoUndo && <Check size={16} color="#ffffff" />}
          </View>
          <Text style={[styles.checkboxLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('deleteAccount.agreeNoUndo')}
          </Text>
        </TouchableOpacity>
      </View>

      {(!agreeAllBusinesses || !agreeAllData || !agreeNoUndo) && (
        <Text style={[styles.helperText, { color: '#dc2626' }]}>
          {t('deleteAccount.allCheckboxRequired')}
        </Text>
      )}

      <View style={styles.buttonsContainer}>
        <Button
          title={t('common.cancel')}
          variant="outline"
          onPress={onClose}
          style={styles.button}
        />
        <Button
          title={t('deleteAccount.nextStep')}
          onPress={handleNextStep}
          disabled={!agreeAllBusinesses || !agreeAllData || !agreeNoUndo}
          style={styles.button}
        />
      </View>
    </ScrollView>
  );

  const renderStep2 = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={[styles.warningIconContainer, { backgroundColor: '#fee2e2' }]}>
          <Trash2 size={32} color="#dc2626" />
        </View>
        <Text style={[styles.stepTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.step2Title')}
        </Text>
      </View>

      <Text style={[styles.instructionText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
        {confirmByEmail ? t('deleteAccount.typeEmail') : t('deleteAccount.typeWord', { word: CONFIRM_WORD })}
      </Text>

      <View style={styles.emailSection}>
        <Text style={[styles.currentEmailLabel, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
          {confirmByEmail ? t('deleteAccount.currentEmail') : t('deleteAccount.typeThis')}
        </Text>
        <View style={[styles.emailHighlight, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}>
          <Text style={[styles.emailText, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {confirmTarget}
          </Text>
        </View>
        {usesApple && Platform.OS === 'ios' ? (
          <Text style={[styles.appleNote, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
            {t('deleteAccount.appleConfirmNote')}
          </Text>
        ) : null}
      </View>

      <View style={styles.inputContainer}>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: isDark ? '#374151' : '#ffffff',
              borderColor: emailError ? '#dc2626' : (isDark ? '#4b5563' : '#d1d5db'),
              color: isDark ? '#f9fafb' : '#111827',
            }
          ]}
          placeholder={confirmByEmail ? t('deleteAccount.enterEmail') : CONFIRM_WORD}
          placeholderTextColor={isDark ? '#9ca3af' : '#6b7280'}
          value={emailInput}
          onChangeText={(text) => {
            setEmailInput(text);
            setEmailError(false);
          }}
          autoCapitalize={confirmByEmail ? 'none' : 'characters'}
          autoCorrect={false}
          keyboardType={confirmByEmail ? 'email-address' : 'default'}
        />
        {emailError && (
          <Text style={[styles.errorText, { color: '#dc2626' }]}>
            {confirmByEmail ? t('deleteAccount.emailMismatch') : t('deleteAccount.wordMismatch', { word: CONFIRM_WORD })}
          </Text>
        )}
      </View>

      <Button
        title={t('deleteAccount.deleteAccountButton')}
        variant="danger"
        onPress={handleConfirmDelete}
        loading={confirming && currentStep === 2}
        disabled={!confirmMatches || confirming}
        style={styles.deleteButton}
      />

      <View style={styles.buttonsContainer}>
        <Button
          title={t('deleteAccount.back')}
          variant="outline"
          onPress={handleBack}
          style={styles.button}
        />
        <Button
          title={t('common.cancel')}
          variant="outline"
          onPress={onClose}
          style={styles.button}
        />
      </View>
    </ScrollView>
  );

  const stageLabel = (stage: DeleteStage): string => {
    if (stage === 'businesses') {
      const total = progress?.stage === 'businesses' ? progress.total : preview?.ownedBusinesses?.length ?? 0;
      return total > 0 ? t('deleteAccount.progress.businesses', { count: total }) : t('deleteAccount.progress.businessesNone');
    }
    return t(`deleteAccount.progress.${stage}`);
  };

  const renderStep3 = () => {
    const currentIndex = progress ? STAGES.indexOf(progress.stage) : 0;
    const fraction = progressFraction(progress);
    return (
      <View style={styles.stepContainer}>
        <View style={styles.header}>
          <View style={[styles.warningIconContainer, { backgroundColor: isDark ? '#374151' : '#fee2e2' }]}>
            <Trash2 size={32} color="#dc2626" />
          </View>
          <Text style={[styles.stepTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('deleteAccount.step3Title')}
          </Text>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: isDark ? '#374151' : '#fee2e2' }]}>
          <View style={[styles.progressFill, { width: `${Math.round(fraction * 100)}%` }]} />
        </View>

        <View style={styles.stageList}>
          {STAGES.map((stage, index) => {
            const done = index < currentIndex;
            const active = index === currentIndex;
            const color = done ? '#10b981' : active ? (isDark ? '#f9fafb' : '#111827') : (isDark ? '#6b7280' : '#9ca3af');
            const counter = active && stage === 'businesses' && progress && progress.total > 0
              ? ` (${Math.min(progress.done + 1, progress.total)}/${progress.total})`
              : '';
            return (
              <View key={stage} style={styles.stageRow}>
                <View style={styles.stageIcon}>
                  {done ? (
                    <Check size={18} color="#10b981" />
                  ) : active ? (
                    <ActivityIndicator size="small" color="#dc2626" />
                  ) : (
                    <View style={[styles.stageDot, { backgroundColor: color }]} />
                  )}
                </View>
                <Text style={[styles.stageText, { color, fontWeight: active ? '600' : '400' }]}>
                  {stageLabel(stage)}{counter}
                </Text>
              </View>
            );
          })}
        </View>

        <Text style={[styles.progressText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
          {t('deleteAccount.keepOpen')}
        </Text>
      </View>
    );
  };

  const renderStep4Success = () => (
    <View style={styles.stepContainer}>
      <View style={styles.header}>
        <View style={[styles.successIconContainer, { backgroundColor: '#d1fae5' }]}>
          <CheckCircle2 size={48} color="#10b981" />
        </View>
        <Text style={[styles.stepTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.step4Success')}
        </Text>
        <Text style={[styles.successMessage, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          {t('deleteAccount.successMessage')}
        </Text>
      </View>
    </View>
  );

  const renderStep4Error = () => (
    <View style={styles.stepContainer}>
      <View style={styles.header}>
        <View style={[styles.errorIconContainer, { backgroundColor: '#fee2e2' }]}>
          <XCircle size={48} color="#dc2626" />
        </View>
        <Text style={[styles.stepTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {t('deleteAccount.step4Error')}
        </Text>
        <Text style={[styles.errorMessage, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          {deletionError || t('deleteAccount.errorMessage')}
        </Text>
      </View>

      <View style={styles.buttonsContainer}>
        <Button
          title={t('common.cancel')}
          variant="outline"
          onPress={onClose}
          style={styles.button}
        />
        <Button
          title={t('common.retry')}
          onPress={handleRetry}
          style={styles.button}
        />
      </View>
    </View>
  );

  const renderCurrentStep = () => {
    if (deletionError) return renderStep4Error();

    switch (currentStep) {
      case 1:
        return renderStep1();
      case 2:
        return renderStep2();
      case 3:
        return renderStep3();
      case 4:
        return renderStep4Success();
      default:
        return renderStep1();
    }
  };

  return (
    <SheetModal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={currentStep === 3 ? undefined : onClose}
    >
      <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
        <View style={[styles.modal, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
          {renderCurrentStep()}
        </View>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
  },
  modal: {
    flex: 1,
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  stepContainer: {
    paddingBottom: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  warningIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  errorIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  warningText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  businessCountBox: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  businessCountText: {
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  businessesSection: {
    marginBottom: 16,
  },
  businessesHeader: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  businessesList: {
    maxHeight: 120,
  },
  businessCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  businessName: {
    fontSize: 14,
    marginLeft: 8,
    flex: 1,
  },
  dataPreviewBox: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  dataPreviewTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  dataStats: {
    gap: 4,
  },
  dataStat: {
    fontSize: 13,
  },
  consequencesContainer: {
    marginBottom: 24,
  },
  consequencesTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  consequenceItem: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  bulletPoint: {
    marginRight: 12,
    marginTop: 4,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  consequenceText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  checkboxContainer: {
    marginBottom: 16,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  helperText: {
    fontSize: 12,
    marginBottom: 16,
    textAlign: 'center',
  },
  deleteButton: {
    marginTop: 24,
    marginBottom: 12,
  },
  buttonsContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
  },
  instructionText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  emailSection: {
    marginBottom: 24,
  },
  currentEmailLabel: {
    fontSize: 12,
    marginBottom: 8,
  },
  emailHighlight: {
    padding: 16,
    borderRadius: 8,
  },
  emailText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  inputContainer: {
    marginBottom: 24,
  },
  input: {
    height: 48,
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  errorText: {
    fontSize: 12,
    marginTop: 8,
  },
  appleNote: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
    textAlign: 'center',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 20,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#dc2626',
  },
  stageList: {
    gap: 12,
    marginBottom: 20,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stageIcon: {
    width: 24,
    alignItems: 'center',
  },
  stageDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stageText: {
    fontSize: 15,
    flexShrink: 1,
  },
  progressContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  progressText: {
    fontSize: 14,
    textAlign: 'center',
  },
  successMessage: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  errorMessage: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
});
