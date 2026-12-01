import { Redirect } from 'expo-router';
import { useAuth } from '@/src/context/AuthContext';
import { DashboardSkeleton } from '@/src/components/dashboard/DashboardSkeleton';

export default function RootIndex() {
  const { session, loading } = useAuth();

  if (loading) {
    // Most launches end on the dashboard, so the wait already looks like it
    return <DashboardSkeleton withTabBar />;
  }

  if (session) {
    return <Redirect href="/(app)/(tabs)" />;
  }

  return <Redirect href="/(auth)/signin" />;
}

