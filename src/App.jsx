import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ToastProvider } from './context/ToastContext.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { apiRequest } from './utils/api.js';
import AuthScreen from './components/AuthScreen.jsx';
import DashboardLayout from './components/DashboardLayout.jsx';
import OverviewPage from './components/OverviewPage.jsx';
import FinanceTrackerPage from './components/FinanceTrackerPage.jsx';
import TransactionHistoryPage from './components/TransactionHistoryPage.jsx';
import CorrectionsPage from './components/CorrectionsPage.jsx';
import CustomFieldsPage from './components/CustomFieldsPage.jsx';
import UserManagementPage from './components/UserManagementPage.jsx';
import AuditLogsPage from './components/AuditLogsPage.jsx';
import ProfilePage from './components/ProfilePage.jsx';

const EASE_SMOOTH = [0.16, 1, 0.3, 1];

function AppShell() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [pendingCorrectionsCount, setPendingCorrectionsCount] = useState(0);

  const loadPendingCount = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest('/api/corrections');
      const count = (res.corrections || []).filter((c) => c.status === 'Menunggu Koreksi Admin').length;
      setPendingCorrectionsCount(count);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadPendingCount();
  }, [loadPendingCount, refreshTrigger]);

  // Reset to overview when user logs out or switches role
  useEffect(() => {
    if (!user) {
      setActiveTab('overview');
      setPendingCorrectionsCount(0);
    }
  }, [user]);

  const bumpRefresh = () => {
    setRefreshTrigger((n) => n + 1);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-base-200 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, ease: EASE_SMOOTH }}
          className="flex flex-col items-center gap-3"
        >
          <span className="loading loading-spinner loading-lg text-primary" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Memuat sesi organisasi...</p>
        </motion.div>
      </div>
    );
  }

  return (
    <AnimatePresence mode="wait">
      {!user ? (
        <motion.div
          key="auth-screen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: EASE_SMOOTH }}
        >
          <AuthScreen />
        </motion.div>
      ) : (
        <motion.div
          key="dashboard-shell"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: EASE_SMOOTH }}
        >
          <DashboardLayout
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            pendingCorrectionsCount={pendingCorrectionsCount}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_SMOOTH }}
              >
                {activeTab === 'overview' && <OverviewPage onNavigate={setActiveTab} refreshTrigger={refreshTrigger} />}
                {activeTab === 'tracker' && <FinanceTrackerPage onCreated={bumpRefresh} />}
                {activeTab === 'history' && (
                  <TransactionHistoryPage refreshTrigger={refreshTrigger} onCorrectionSubmitted={bumpRefresh} />
                )}
                {activeTab === 'corrections' && (
                  <CorrectionsPage refreshTrigger={refreshTrigger} onResolved={bumpRefresh} />
                )}
                {activeTab === 'custom-fields' && user.role === 'Admin' && <CustomFieldsPage />}
                {activeTab === 'users' && user.role === 'Admin' && <UserManagementPage />}
                {activeTab === 'audit' && user.role === 'Admin' && <AuditLogsPage />}
                {activeTab === 'profile' && <ProfilePage />}
              </motion.div>
            </AnimatePresence>
          </DashboardLayout>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AppShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
