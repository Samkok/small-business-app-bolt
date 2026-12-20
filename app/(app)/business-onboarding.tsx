import React, { useState, useEffect, useRef } from 'react';
import { analytics } from '@/src/services/analytics';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  ScrollView,
  Alert,
  RefreshControl,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { Card } from '@/src/components/ui/Card';
import Input from '@/src/components/ui/Input';
import { Button } from '@/src/components/ui/Button';
import { ImageUpload } from '@/src/components/ui/ImageUpload';
import { FormSuccessMessage } from '@/src/components/ui/FormSuccessMessage';
import { storageService } from '@/src/services/storage';
import { Building2, Briefcase, LogOut, UserPlus } from 'lucide-react-native';
import { useSubscription } from '@/src/context/SubscriptionContext';
import { ChangeLaterNote } from '@/src/components/business/ChangeLaterNote';
import { businessNameSchema } from '@/src/lib/validation';
import { FieldStatus } from '@/src/hooks/useFormValidation';
import { supabase } from '@/src/config/supabase';
import { subscriptionService } from '@/src/services/subscriptionService';

export default function BusinessOnboardingScreen() {
  const [businessName, setBusinessName] = useState('');
  const [businessNameError, setBusinessNameError] = useState<string | null>(null);
  const [businessNameStatus, setBusinessNameStatus] = useState<FieldStatus>('idle');
  const [businessNameTouched, setBusinessNameTouched] = useState(false);
  const [businessImageUrl, setBusinessImageUrl] = useState('');
  const [imageFile, setImageFile] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [createSuccess, setCreateSuccess] = useState(false);
  const successAnim = useRef(new Animated.Value(0)).current;

  const router = useRouter();
  const { t } = useTranslation();
  const subscription = useSubscription();
  const { isDark } = useTheme();
  const { createBusiness, userProfile, signOut, userBusinesses, currentBusiness, refreshUserBusinesses, user } = useAuth();
  const hasRedirectedRef = useRef(false);

  const validateBusinessName = (value: string) => {
    if (!value.trim()) {
      setBusinessNameError(t('onboarding.nameRequired'));
      setBusinessNameStatus('error');
      return false;
    }
    const result = businessNameSchema.safeParse(value);
    if (!result.success) {
      setBusinessNameError(result.error.errors[0]?.message || 'Invalid business name');
      setBusinessNameStatus('error');
      return false;
    }
    setBusinessNameError(null);
    setBusinessNameStatus('valid');
    return true;
  };

  const handleBusinessNameChange = (value: string) => {
    setBusinessName(value);
    if (businessNameTouched) {
      validateBusinessName(value);
    }
  };

  const handleBusinessNameBlur = () => {
    setBusinessNameTouched(true);
    if (businessName) {
      validateBusinessName(businessName);
    }
  };

  const handleImageSelect = (file: any) => {
    if (Platform.OS === 'web') {
      setImageFile(file);
      setBusinessImageUrl(URL.createObjectURL(file));
    } else {
      setImageFile(file);
      setBusinessImageUrl(file.uri);
    }
  };

  const handleImageRemove = () => {
    setImageFile(null);
    setBusinessImageUrl('');
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [businesses] = await Promise.all([
        refreshUserBusinesses(),
        subscription.refreshTierInfo(),
        subscription.refreshSubscriptionStatus()
      ]);

      if (businesses.length > 0) {
        Alert.alert(
          'Welcome!',
          businesses.length === 1
            ? `You've been added to ${businesses[0].business_name}`
            : `You've been added to ${businesses.length} businesses`,
          [
            {
              text: 'OK',
              onPress: () => {
                router.replace('/(app)/business-selection');
              }
            }
          ]
        );
      }
    } catch (error) {
      console.error('BusinessOnboarding: Error refreshing businesses:', error);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (hasRedirectedRef.current) return;
    if (userBusinesses.length > 0 && currentBusiness) {
      hasRedirectedRef.current = true;
      Alert.alert(
        'Welcome!',
        `You've been added to ${currentBusiness.business_name}`,
        [{ text: 'OK', onPress: () => { router.replace('/(app)/(tabs)'); } }]
      );
    }
  }, [userBusinesses, currentBusiness, router]);

  const handleCreateBusiness = async () => {
    if (!validateBusinessName(businessName)) {
      setBusinessNameTouched(true);
      return;
    }

    if (!user?.id) return;

    // Server-side check for business creation (counts only active businesses)
    const canCreate = await subscriptionService.canCreateBusiness(user.id);
    if (!canCreate) {
      Alert.alert(
        'Business Limit Reached',
        `You've reached your active business limit. Upgrade your plan to create more businesses.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => subscription.showPaywall() }
        ]
      );
      return;
    }

    setLoading(true);
    try {
      const { error, business } = await createBusiness(businessName.trim());

      if (!error && business) analytics.track(analytics.events.businessCreated, { business_id: business.id, role: 'owner' });

      if (error) {
        if (error.message?.includes('BUSINESS_LIMIT_REACHED') || error.message?.includes('maximum number of businesses')) {
          Alert.alert(
            'Business Limit Reached',
            'You\'ve reached your business limit. Please upgrade your plan to create more businesses.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Upgrade', onPress: () => subscription.showPaywall() }
            ]
          );
        } else {
          Alert.alert('Error', error.message || 'Failed to create business');
        }
        setLoading(false);
        return;
      }

      setCreateSuccess(true);
      Animated.spring(successAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 80,
        friction: 8,
      }).start();

      if (imageFile && business) {
        setImageLoading(true);
        try {
          await storageService.updateBusinessImage(null, imageFile, business.id);
        } catch (imageError) {
          console.error('Error uploading image:', imageError);
        } finally {
          setImageLoading(false);
        }
      }

      await subscription.refreshTierInfo();

      setTimeout(() => {
        router.replace('/(app)/(tabs)');
      }, 800);
    } catch (error) {
      console.error('Error creating business:', error);
      Alert.alert('Error', 'An unexpected error occurred. Please try again.');
      setLoading(false);
    }
  };

  const handleBackToLogin = async () => {
    Alert.alert(
      t('common.signOut', 'Sign Out'),
      t('onboarding.signOutConfirm', 'Are you sure you want to sign out and return to login?'),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.signOut', 'Sign Out'),
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/(auth)/signin');
          }
        }
      ]
    );
  };

  const handleJoinBusiness = () => {
    Alert.alert(
      t('onboarding.joinBusinessTitle', 'Waiting for an Invite?'),
      t('onboarding.joinBusinessMessage', 'Ask your business admin to add you as a team member using your email address. Once added, pull down to refresh and the business will appear automatically.'),
      [{ text: t('common.ok', 'OK') }]
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={isDark ? '#f9fafb' : '#111827'}
            colors={['#2563eb']}
          />
        }
      >
        <View style={styles.header}>
          <View style={[styles.iconContainer, { backgroundColor: '#2563eb20' }]}>
            <Building2 size={48} color="#2563eb" />
          </View>
          <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
            {t('onboarding.welcome', 'Welcome to BizManage')}
          </Text>
          <Text style={[styles.subtitle, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            {t('onboarding.greeting', { name: userProfile?.full_name || '' })}
          </Text>
        </View>

        {/* Most people arriving here own a shop, so creating the business comes first; joining
            someone else's team and signing out are small links underneath. */}
        <Card style={styles.card}>
          <FormSuccessMessage
            visible={createSuccess}
            message={t('onboarding.created')}
          />

          {!createSuccess && (
            <>
              <View style={styles.infoSection}>
                <Briefcase size={24} color="#2563eb" style={styles.infoIcon} />
                <View style={styles.infoText}>
                  <Text style={[styles.infoTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {t('onboarding.createTitle')}
                  </Text>
                  <Text style={[styles.infoDescription, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                    {t('onboarding.createDescription')}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: isDark ? '#374151' : '#e5e7eb' }]} />

              <Input
                label={t('onboarding.nameLabel')}
                value={businessName}
                onChangeText={handleBusinessNameChange}
                onBlur={handleBusinessNameBlur}
                placeholder={t('onboarding.namePlaceholder')}
                autoCapitalize="words"
                required
                error={businessNameTouched ? businessNameError || undefined : undefined}
                validationStatus={businessNameTouched ? businessNameStatus : 'idle'}
                hint={t('onboarding.nameHint')}
                successMessage={t('onboarding.nameGood')}
              />
              <ChangeLaterNote />

              <ImageUpload
                value={businessImageUrl}
                onImageSelect={handleImageSelect}
                onImageRemove={handleImageRemove}
                loading={imageLoading}
                placeholder={t('onboarding.logoPlaceholder')}
                label={t('onboarding.logoLabel')}
              />

              <Button
                title={t('onboarding.createButton')}
                onPress={handleCreateBusiness}
                loading={loading}
                disabled={refreshing || loading}
                style={styles.createButton}
              />

              <Text style={[styles.footerText, styles.laterNote, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                {t('onboarding.laterNote')}
              </Text>
            </>
          )}
        </Card>

        {!createSuccess && (
          <View style={styles.alternativeActions}>
            <TouchableOpacity style={styles.linkRow} onPress={handleJoinBusiness} accessibilityRole="button">
              <UserPlus size={18} color={isDark ? '#9ca3af' : '#6b7280'} />
              <Text style={[styles.linkText, { color: isDark ? '#d1d5db' : '#4b5563' }]}>
                {t('onboarding.joinLink')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkRow} onPress={handleBackToLogin} accessibilityRole="button">
              <LogOut size={18} color={isDark ? '#9ca3af' : '#6b7280'} />
              <Text style={[styles.linkText, { color: isDark ? '#d1d5db' : '#4b5563' }]}>
                {t('common.signOut', 'Sign Out')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 80,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  card: {
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
    padding: 24,
  },
  infoSection: {
    flexDirection: 'row',
    marginBottom: 24,
  },
  infoIcon: {
    marginRight: 12,
    marginTop: 2,
  },
  infoText: {
    flex: 1,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  infoDescription: {
    fontSize: 14,
    lineHeight: 20,
  },
  divider: {
    height: 1,
    marginBottom: 24,
  },
  createButton: {
    marginTop: 8,
  },
  alternativeActions: {
    marginTop: 20,
    alignItems: 'center',
    gap: 4,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '500',
  },
  laterNote: {
    marginTop: 16,
  },
  footerText: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});
