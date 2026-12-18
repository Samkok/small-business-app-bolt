import { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/context/AuthContext';
import { accountService, type DeleteAccountOptions } from '@/src/services/account';
import { useTranslation } from '@/src/locales';
import { clearRememberMeCredentials } from '@/src/lib/secureStorage';

export function useAccountDeletion() {
  const { t } = useTranslation();
  const router = useRouter();
  const { userProfile, signOut } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleAccountDeleted = async (options: DeleteAccountOptions) => {
    try {
      setIsDeleting(true);
      options.onProgress?.({ stage: 'signout', done: 0, total: 0 });

      // The account no longer exists, so forget the remembered email too.
      await clearRememberMeCredentials();
      await signOut();

      router.replace('/(auth)/signin');

      setTimeout(() => {
        Alert.alert(
          t('common.success'),
          t('deleteAccount.successMessage')
        );
      }, 500);
    } catch (error) {
      console.error('Error handling account deletion:', error);
      Alert.alert(t('common.error'), t('common.somethingWentWrong'));
    } finally {
      setIsDeleting(false);
    }
  };

  const deleteAccount = async (options: DeleteAccountOptions = {}) => {
    if (!userProfile) {
      throw new Error('User profile not found');
    }

    try {
      await accountService.deleteAccount(userProfile.user_id, options);
      await handleAccountDeleted(options);
    } catch (error: any) {
      console.error('Error deleting account:', error);
      throw error;
    }
  };

  return {
    deleteAccount,
    isDeleting,
  };
}
