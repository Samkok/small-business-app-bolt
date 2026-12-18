import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  RefreshControl
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { Card } from '@/src/components/ui/Card';
import { Button } from '@/src/components/ui/Button';
import Input from '@/src/components/ui/Input';
import { ChangeLaterNote } from '@/src/components/business/ChangeLaterNote';
import { LoadingSpinner } from '@/src/components/ui/LoadingSpinner';
import { OptimizedImage } from '@/src/components/ui/OptimizedImage';
import { Briefcase, Plus, ChevronRight, ChevronLeft, LogOut, Building, RefreshCw, Sliders } from 'lucide-react-native';
import { useSubscription } from '@/src/context/SubscriptionContext';
import { ManageBusinessSubscription } from '@/src/components/subscription/ManageBusinessSubscription';
import { supabase } from '@/src/config/supabase';
import { subscriptionService } from '@/src/services/subscriptionService';
import { teamMemberService, MyInvitation } from '@/src/services/teamMembers';

export default function BusinessSelectionScreen() {
  const [showCreateBusinessModal, setShowCreateBusinessModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);
  const [newBusinessName, setNewBusinessName] = useState('');
  const [creatingBusiness, setCreatingBusiness] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [businessesWithAccess, setBusinessesWithAccess] = useState<any[]>([]);
  const [loadingBusinesses, setLoadingBusinesses] = useState(true);
  const [invitations, setInvitations] = useState<MyInvitation[]>([]);
  const [respondingTo, setRespondingTo] = useState<string | null>(null);

  const router = useRouter();
  const { t } = useTranslation();
  const subscription = useSubscription();
  const { isDark } = useTheme();
  const { user, userProfile, userBusinesses, currentBusiness, switchBusiness, createBusiness, signOut, refreshUserBusinesses, getUserRole } = useAuth();

  // Fetch accurate business data with access_state from database
  useEffect(() => {
    const fetchBusinessData = async () => {
      if (!user?.id) {
        setLoadingBusinesses(false);
        return;
      }

      if (!userBusinesses.length) {
        return;
      }

      setLoadingBusinesses(true);
      try {
        const { data, error } = await supabase
          .from('businesses')
          .select('id, business_name, business_image_url, owner_user_id, access_state, created_at')
          .in('id', userBusinesses.map(b => b.id))
          .order('created_at', { ascending: true });

        if (error) throw error;

        setBusinessesWithAccess(data || []);
      } catch (error) {
        setBusinessesWithAccess(userBusinesses);
      } finally {
        setLoadingBusinesses(false);
      }
    };

    fetchBusinessData();
  }, [user?.id, userBusinesses]);

  const loadInvitations = async () => {
    if (!user?.id) { setInvitations([]); return; }
    setInvitations(await teamMemberService.getMyInvitations());
  };

  useEffect(() => {
    loadInvitations();
  }, [user?.id]);

  const handleRespondToInvitation = async (invitation: MyInvitation, accept: boolean) => {
    setRespondingTo(invitation.id);
    try {
      await teamMemberService.respondToInvitation(invitation.id, accept);
      setInvitations(prev => prev.filter(i => i.id !== invitation.id));
      if (accept) {
        await refreshUserBusinesses();
        Alert.alert('Welcome', `You are now a member of ${invitation.business_name || 'the business'}.`);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Could not respond to the invitation');
      loadInvitations();
    } finally {
      setRespondingTo(null);
    }
  };

  const handleSelectBusiness = async (businessId: string) => {
    await switchBusiness(businessId);
    await subscription.refreshTierInfo();
    await subscription.refreshSalesCount();
    router.replace('/(app)/(tabs)');
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshUserBusinesses(),
        subscription.refreshTierInfo(),
        subscription.refreshSubscriptionStatus(),
        loadInvitations(),
      ]);

      if (user?.id && userBusinesses.length) {
        const { data, error } = await supabase
          .from('businesses')
          .select('id, business_name, business_image_url, owner_user_id, access_state, created_at')
          .in('id', userBusinesses.map(b => b.id))
          .order('created_at', { ascending: true });

        if (!error && data) {
          setBusinessesWithAccess(data);
        }
      }
    } catch (error) {
      console.error('Error refreshing businesses:', error);
    } finally {
      setRefreshing(false);
    }
  };

  const handleManageComplete = async () => {
    await Promise.all([
      refreshUserBusinesses(),
      subscription.refreshTierInfo()
    ]);
  };

  const getActiveOwnedBusinessCount = () => {
    if (!user?.id) return 0;
    return businessesWithAccess.filter(
      b => b.owner_user_id === user.id && b.access_state === 'active'
    ).length;
  };

  const handleOpenCreateModal = async () => {
    const activeCount = getActiveOwnedBusinessCount();
    const maxAllowed = subscription.tierInfo.maxOwnedBusinesses;

    if (maxAllowed !== null && activeCount >= maxAllowed) {
      const hasDisabledBusinesses = businessesWithAccess.some(
        b => b.owner_user_id === user?.id && b.access_state === 'owner_disabled'
      );

      if (hasDisabledBusinesses) {
        // User has disabled businesses -- they can re-enable one after disabling another, or just create
        // Actually the server counts only active, so creation is allowed if active < max
        // This case shouldn't be reached because activeCount < maxAllowed when there are disabled ones
      }

      Alert.alert(
        'Business Limit Reached',
        `You have ${activeCount} active business${activeCount === 1 ? '' : 'es'} (limit: ${maxAllowed}). You can disable an existing business to free up a slot, or upgrade your plan.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Manage Businesses', onPress: () => setShowManageModal(true) },
          { text: 'Upgrade', onPress: () => subscription.showPaywall() }
        ]
      );
      return;
    }

    setShowCreateBusinessModal(true);
  };

  const handleCreateBusiness = async () => {
    if (!newBusinessName.trim()) {
      Alert.alert('Error', 'Please enter a business name');
      return;
    }

    if (!user?.id) return;

    // Server-side check for business creation
    const canCreate = await subscriptionService.canCreateBusiness(user.id);
    if (!canCreate) {
      Alert.alert(
        'Business Limit Reached',
        'You cannot create more businesses. Disable an existing business first or upgrade your plan.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Manage Businesses', onPress: () => { setShowCreateBusinessModal(false); setShowManageModal(true); } },
          { text: 'Upgrade', onPress: () => subscription.showPaywall() }
        ]
      );
      return;
    }

    setCreatingBusiness(true);
    try {
      const { error, business } = await createBusiness(newBusinessName.trim());

      if (error) {
        if (error.message?.includes('BUSINESS_LIMIT_REACHED') || error.message?.includes('maximum number of businesses')) {
          Alert.alert(
            'Business Limit Reached',
            'You\'ve reached your business limit. Please disable an existing business or upgrade your plan.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Manage Businesses', onPress: () => { setShowCreateBusinessModal(false); setShowManageModal(true); } },
              { text: 'Upgrade', onPress: () => subscription.showPaywall() }
            ]
          );
        } else {
          Alert.alert('Error', error.message || 'Failed to create business');
        }
      } else {
        setShowCreateBusinessModal(false);
        setNewBusinessName('');

        await subscription.refreshTierInfo();

        if (userBusinesses.length === 0) {
          router.replace('/(app)/(tabs)');
        }
      }
    } catch (error) {
      console.error('Error creating business:', error);
      Alert.alert('Error', 'An unexpected error occurred');
    } finally {
      setCreatingBusiness(false);
    }
  };

  const renderBusinessItem = ({ item }: { item: any }) => {
    const isOwner = item.owner_user_id === user?.id;
    const accessState = item.access_state || 'active';

    const getStatusLabel = () => {
      if (accessState === 'active') return 'Active';
      if (accessState === 'owner_disabled') return 'Disabled';
      return 'Read Only';
    };

    const getStatusColors = () => {
      if (accessState === 'active') {
        return {
          bg: isDark ? '#065f46' : '#d1fae5',
          text: isDark ? '#6ee7b7' : '#047857',
        };
      }
      if (accessState === 'owner_disabled') {
        return {
          bg: isDark ? '#374151' : '#f3f4f6',
          text: isDark ? '#9ca3af' : '#6b7280',
        };
      }
      return {
        bg: isDark ? '#78350f' : '#fef3c7',
        text: isDark ? '#fbbf24' : '#92400e',
      };
    };

    const statusColors = getStatusColors();

    return (
      <TouchableOpacity
        style={[
          styles.businessCard,
          currentBusiness?.id === item.id && styles.selectedBusinessCard,
          { backgroundColor: isDark ? '#374151' : '#ffffff' }
        ]}
        onPress={() => handleSelectBusiness(item.id)}
      >
        <View style={styles.businessInfo}>
          <View style={styles.businessIconContainer}>
            {item.business_image_url ? (
              <OptimizedImage
                source={{ uri: item.business_image_url }}
                style={styles.businessImage}
                resizeMode="cover"
                alt={item.business_name}
              />
            ) : (
              <View style={[styles.businessIcon, { backgroundColor: '#2563eb20' }]}>
                <Briefcase size={24} color="#2563eb" />
              </View>
            )}
          </View>
          <View style={styles.businessDetails}>
            <View style={styles.businessNameRow}>
              <Text style={[styles.businessName, { color: isDark ? '#f9fafb' : '#111827' }]}>
                {item.business_name}
              </Text>
              {isOwner && (
                <View style={[styles.ownerBadge, { backgroundColor: isDark ? '#1e3a8a' : '#dbeafe' }]}>
                  <Text style={[styles.ownerBadgeText, { color: isDark ? '#93c5fd' : '#1e40af' }]}>
                    Owner
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.businessRole, { color: '#2563eb' }]}>
              {getUserRole(item.id) === 'admin' ? 'Admin' : 'Staff'}
            </Text>
            <View style={[styles.statusBadge, { backgroundColor: statusColors.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusColors.text }]}>
                {getStatusLabel()}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.businessArrow}>
          <ChevronRight size={20} color={isDark ? '#9ca3af' : '#6b7280'} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={24} color={isDark ? '#f9fafb' : '#111827'} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
          Select Business
        </Text>
        <TouchableOpacity
          style={styles.refreshButton}
          onPress={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw
            size={20}
            color={isDark ? '#f9fafb' : '#111827'}
            style={refreshing ? styles.refreshingIcon : undefined}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.welcomeSection}>
        <Text style={[styles.welcomeText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          Welcome back,
        </Text>
        <Text style={[styles.userName, { color: isDark ? '#f9fafb' : '#111827' }]}>
          {userProfile?.full_name || 'User'}
        </Text>
        <Text style={[styles.selectPrompt, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
          Please select a business to continue
        </Text>
        {subscription.tierInfo.maxOwnedBusinesses !== null && (
          <View style={[
            styles.limitBadge,
            {
              backgroundColor: getActiveOwnedBusinessCount() >= (subscription.tierInfo.maxOwnedBusinesses || 0)
                ? (isDark ? '#7f1d1d' : '#fee2e2')
                : (isDark ? '#065f46' : '#d1fae5')
            }
          ]}>
            <Text style={[
              styles.limitBadgeText,
              {
                color: getActiveOwnedBusinessCount() >= (subscription.tierInfo.maxOwnedBusinesses || 0)
                  ? (isDark ? '#fca5a5' : '#991b1b')
                  : (isDark ? '#6ee7b7' : '#047857')
              }
            ]}>
              {getActiveOwnedBusinessCount()} / {subscription.tierInfo.maxOwnedBusinesses === 999999 ? '\u221E' : subscription.tierInfo.maxOwnedBusinesses} active businesses
            </Text>
          </View>
        )}
      </View>

      <FlatList
        data={businessesWithAccess}
        renderItem={renderBusinessItem}
        keyExtractor={(item) => item.id}
        style={styles.businessList}
        contentContainerStyle={styles.businessListContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={isDark ? '#f9fafb' : '#111827'}
            colors={['#2563eb']}
          />
        }
        ListHeaderComponent={invitations.length > 0 ? (
          <View style={styles.invitesSection}>
            <Text style={[styles.invitesTitle, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              Invitations
            </Text>
            {invitations.map(invitation => (
              <Card key={invitation.id} style={styles.inviteCard}>
                <Text style={[styles.inviteBusiness, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  {invitation.business_name || 'A business'}
                </Text>
                <Text style={[styles.inviteText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
                  {invitation.invited_by_name || 'A business admin'} invited you to join as {invitation.role}.
                </Text>
                <View style={styles.inviteActions}>
                  <Button
                    title={respondingTo === invitation.id ? '...' : 'Accept'}
                    onPress={() => handleRespondToInvitation(invitation, true)}
                    disabled={respondingTo !== null}
                    style={styles.inviteButton}
                  />
                  <TouchableOpacity
                    style={[styles.declineButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
                    onPress={() => handleRespondToInvitation(invitation, false)}
                    disabled={respondingTo !== null}
                  >
                    <Text style={[styles.declineText, { color: isDark ? '#f9fafb' : '#111827' }]}>Decline</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            ))}
          </View>
        ) : null}
        ListEmptyComponent={() => loadingBusinesses ? (
          <View style={styles.emptyState}>
            <LoadingSpinner />
          </View>
        ) : (
          <Card style={styles.emptyState}>
            <Building size={48} color={isDark ? '#6b7280' : '#9ca3af'} />
            <Text style={[styles.emptyTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              No Businesses Yet
            </Text>
            <Text style={[styles.emptyText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              Create your first business to get started
            </Text>
          </Card>
        )}
      />

      <View style={styles.footer}>
        <Button
          title="Create New Business"
          onPress={handleOpenCreateModal}
          style={styles.createButton}
        />
        {businessesWithAccess.filter(b => b.owner_user_id === user?.id).length > 1 && (
          <TouchableOpacity
            style={[
              styles.manageButton,
              {
                backgroundColor: isDark ? '#374151' : '#f3f4f6',
                borderColor: isDark ? '#4b5563' : '#d1d5db',
              }
            ]}
            onPress={() => setShowManageModal(true)}
          >
            <Sliders size={16} color={isDark ? '#d1d5db' : '#6b7280'} />
            <Text style={[styles.manageButtonText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
              Manage Business Subscription
            </Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.signOutButton}
          onPress={() => {
            Alert.alert(
              'Sign Out',
              'Are you sure you want to sign out?',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign Out', style: 'destructive', onPress: signOut },
              ]
            );
          }}
        >
          <LogOut size={16} color={isDark ? '#d1d5db' : '#6b7280'} />
          <Text style={[styles.signOutText, { color: isDark ? '#d1d5db' : '#6b7280' }]}>
            Sign Out
          </Text>
        </TouchableOpacity>
      </View>

      {/* Create Business Modal */}
      <Modal
        visible={showCreateBusinessModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowCreateBusinessModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Card style={styles.modalContent}>
            <Text style={[styles.modalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Create New Business
            </Text>
            
            <Input
              label={t('onboarding.nameLabel')}
              value={newBusinessName}
              onChangeText={setNewBusinessName}
              placeholder={t('onboarding.namePlaceholder')}
              autoCapitalize="words"
              required
            />
            <ChangeLaterNote />
            
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => {
                  setShowCreateBusinessModal(false);
                  setNewBusinessName('');
                }}
                style={styles.modalButton}
              />
              <Button
                title="Create"
                onPress={handleCreateBusiness}
                loading={creatingBusiness}
                style={styles.modalButton}
              />
            </View>
          </Card>
        </KeyboardAvoidingView>
      </Modal>

      {/* Manage Business Subscription Modal */}
      <ManageBusinessSubscription
        visible={showManageModal}
        onClose={() => setShowManageModal(false)}
        onComplete={handleManageComplete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    flex: 1,
    textAlign: 'center',
  },
  refreshButton: {
    padding: 8,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshingIcon: {
    transform: [{ rotate: '180deg' }],
  },
  welcomeSection: {
    alignItems: 'center',
    marginBottom: 32,
    paddingHorizontal: 16,
  },
  welcomeText: {
    fontSize: 16,
  },
  userName: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  selectPrompt: {
    fontSize: 14,
    marginBottom: 8,
  },
  limitBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
  },
  limitBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  businessList: {
    flex: 1,
  },
  businessListContent: {
    paddingHorizontal: 16,
  },
  invitesSection: {
    marginBottom: 12,
  },
  invitesTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginLeft: 4,
  },
  inviteCard: {
    padding: 16,
    marginBottom: 8,
  },
  inviteBusiness: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  inviteText: {
    fontSize: 14,
    marginBottom: 12,
  },
  inviteActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  inviteButton: {
    flex: 1,
  },
  declineButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
  },
  declineText: {
    fontSize: 14,
    fontWeight: '600',
  },
  businessCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  selectedBusinessCard: {
    borderWidth: 2,
    borderColor: '#2563eb',
  },
  businessInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  businessArrow: {
    padding: 8,
    marginLeft: 8,
  },
  businessIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    marginRight: 12,
  },
  businessImage: {
    width: '100%',
    height: '100%',
  },
  businessIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  businessDetails: {
    flex: 1,
  },
  businessNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  businessName: {
    fontSize: 16,
    fontWeight: '600',
  },
  ownerBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ownerBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  businessRole: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 6,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    marginTop: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  createButton: {
    marginBottom: 16,
  },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
    gap: 8,
  },
  manageButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  signOutText: {
    fontSize: 14,
    marginLeft: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 12,
  },
  modalButton: {
    flex: 1,
  },
});
