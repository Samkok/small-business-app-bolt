import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { haptic } from '@/src/lib/haptics';
import { successSheet } from '@/src/services/postSalePrompts';
import { useTheme } from '@/src/context/ThemeContext';
import { useCurrencyContext } from '@/src/context/CurrencyContext';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';
import { CheckCircle, Eye, Plus, X, ReceiptText, PartyPopper } from 'lucide-react-native';

interface PostSaleActionModalProps {
  visible: boolean;
  saleId: string;
  saleAmount: number;
  customerName: string;
  onDismiss: () => void;
  onViewSale: () => void;
  onNewSale: () => void;
  /** Opens the receipt (image, PDF, print). Hidden when not provided. */
  onReceipt?: () => void;
  /** Saved offline: there is no sale to open yet, and the receipt is provisional */
  offline?: boolean;
  /** The business's very first sale: shown as a win, the moment people remember */
  firstSale?: boolean;
}

export function PostSaleActionModal({
  visible,
  saleId,
  saleAmount,
  customerName,
  onDismiss,
  onViewSale,
  onNewSale,
  onReceipt,
  offline = false,
  firstSale = false,
}: PostSaleActionModalProps) {
  const { isDark } = useTheme();
  const { formatPrice } = useCurrencyContext();
  const { t } = useTranslation();
  const pop = useRef(new Animated.Value(0.6)).current;
  const celebrate = firstSale && !offline;

  // A success tap and a small pop the moment it shows; the permission questions wait until it closes
  useEffect(() => {
    if (!visible) return;
    successSheet.setOpen(true);
    haptic.success();
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
    return () => successSheet.setOpen(false);
  }, [visible, pop]);

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.overlay}>
        <Card style={[styles.modalCard, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={onDismiss}
          >
            <X size={24} color={isDark ? '#9ca3af' : '#6b7280'} />
          </TouchableOpacity>

          <View style={styles.successHeader}>
            <Animated.View
              style={[
                celebrate && styles.firstIcon,
                celebrate && { backgroundColor: isDark ? '#064e3b' : '#d1fae5' },
                { transform: [{ scale: pop }] },
              ]}
            >
              {celebrate ? <PartyPopper size={48} color="#059669" /> : <CheckCircle size={64} color="#10b981" />}
            </Animated.View>
            <Text style={[styles.successTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {offline ? t('postSale.savedOffline') : celebrate ? t('postSale.firstTitle') : t('postSale.completed')}
            </Text>
            {celebrate && (
              <Text style={[styles.firstMessage, { color: isDark ? '#d1d5db' : '#4b5563' }]}>
                {t('postSale.firstMessage')}
              </Text>
            )}
          </View>

          <View style={[styles.saleInfoCard, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}>
            <View style={styles.saleInfoRow}>
              <Text style={[styles.saleInfoLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                {t('postSale.amount')}
              </Text>
              <Text style={[styles.saleInfoValue, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {formatPrice(saleAmount)}
              </Text>
            </View>
            <View style={styles.saleInfoRow}>
              <Text style={[styles.saleInfoLabel, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                {t('postSale.customer')}
              </Text>
              <Text style={[styles.saleInfoValue, { color: isDark ? '#f9fafb' : '#111827' }]} numberOfLines={1}>
                {customerName}
              </Text>
            </View>
          </View>

          <View style={styles.actionsContainer}>
            <Button
              title={t('postSale.newSale')}
              onPress={onNewSale}
              icon={<Plus size={20} color="#ffffff" />}
              style={styles.primaryButton}
            />

            {onReceipt && (
              <TouchableOpacity
                style={[
                  styles.secondaryButton,
                  {
                    borderColor: isDark ? '#4b5563' : '#d1d5db',
                    backgroundColor: isDark ? '#374151' : '#ffffff',
                  }
                ]}
                onPress={onReceipt}
              >
                <ReceiptText size={20} color="#2563eb" />
                <Text style={styles.secondaryButtonText}>{offline ? t('postSale.provisionalReceipt') : t('postSale.receipt')}</Text>
              </TouchableOpacity>
            )}

            {!offline && !!saleId && (
              <TouchableOpacity
                style={[
                  styles.secondaryButton,
                  {
                    borderColor: isDark ? '#4b5563' : '#d1d5db',
                    backgroundColor: isDark ? '#374151' : '#ffffff',
                  }
                ]}
                onPress={onViewSale}
              >
                <Eye size={20} color="#2563eb" />
                <Text style={styles.secondaryButtonText}>{t('postSale.viewDetails')}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.tertiaryButton}
              onPress={onDismiss}
            >
              <Text style={[styles.tertiaryButtonText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                {t('postSale.dismiss')}
              </Text>
            </TouchableOpacity>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 4,
    zIndex: 10,
  },
  successHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  firstIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  firstMessage: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 8,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 16,
    textAlign: 'center',
  },
  saleInfoCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  saleInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  saleInfoLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  saleInfoValue: {
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
    marginLeft: 16,
  },
  actionsContainer: {
    gap: 12,
  },
  primaryButton: {
    width: '100%',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 2,
    gap: 8,
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2563eb',
  },
  tertiaryButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  tertiaryButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
