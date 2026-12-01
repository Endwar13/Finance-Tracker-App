import {
  LayoutDashboard,
  PlusCircle,
  TableProperties,
  AlertOctagon,
  SlidersHorizontal,
  Users,
  ShieldAlert,
  UserCircle,
  LogOut,
  Menu,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export default function DashboardLayout({ activeTab, onSelectTab, pendingCorrectionsCount, children }) {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const canCreateTx = user?.role === 'Admin' || user?.role === 'User';

  const navItems = [
    { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard, visible: true },
    { id: 'tracker', label: 'Catat Transaksi', icon: PlusCircle, visible: canCreateTx },
    { id: 'history', label: 'Riwayat Transaksi', icon: TableProperties, visible: true },
    {
      id: 'corrections',
      label: 'Laporan Koreksi',
      icon: AlertOctagon,
      visible: true,
      count: pendingCorrectionsCount,
    },
    { id: 'custom-fields', label: 'Skema Field Dinamis', icon: SlidersHorizontal, visible: isAdmin },
    { id: 'users', label: 'Kelola Pengguna', icon: Users, visible: isAdmin },
    { id: 'audit', label: 'Audit & Keamanan', icon: ShieldAlert, visible: isAdmin },
    { id: 'profile', label: 'Profil & Google', icon: UserCircle, visible: true },
  ].filter((item) => item.visible);

  const activeTitle = navItems.find((i) => i.id === activeTab)?.label || 'Ringkasan';

  const handleNavClick = (id) => {
    onSelectTab(id);
    const drawerCheckbox = document.getElementById('kasledger-drawer');
    if (drawerCheckbox && drawerCheckbox.checked) {
      drawerCheckbox.checked = false;
    }
  };

  return (
    <div className="drawer lg:drawer-open min-h-screen bg-base-200">
      <input id="kasledger-drawer" type="checkbox" className="drawer-toggle" />

      <div className="drawer-content flex flex-col min-w-0">
        {/* Clean Top Navigation Bar */}
        <header className="sticky top-0 z-20 bg-base-100 border-b border-base-300 px-4 sm:px-6 py-3 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <label
              htmlFor="kasledger-drawer"
              aria-label="Buka menu navigasi"
              className="btn btn-ghost btn-sm btn-square lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </label>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.organization_name}</p>
              <h1 className="font-display text-base sm:text-lg font-bold text-base-content truncate leading-tight">
                {activeTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {user?.username} · {user?.role}
            </span>
            <ThemeToggle />
            {canCreateTx ? (
              <button
                type="button"
                className="btn btn-primary btn-sm whitespace-nowrap shrink-0"
                onClick={() => handleNavClick('tracker')}
              >
                <PlusCircle className="w-4 h-4" />
                Catat Transaksi
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline border-base-300 btn-sm whitespace-nowrap shrink-0"
                onClick={() => handleNavClick('history')}
              >
                Lihat Riwayat
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>

      {/* Responsive Sidebar */}
      <div className="drawer-side z-30">
        <label htmlFor="kasledger-drawer" aria-label="Tutup menu navigasi" className="drawer-overlay" />
        <aside className="w-64 min-h-full bg-base-100 border-r border-base-300 flex flex-col justify-between p-4">
          <div>
            <div className="flex items-center gap-2.5 px-2 py-2 mb-6">
              <div className="w-8 h-8 rounded-lg bg-primary text-primary-content flex items-center justify-center font-display font-bold text-base shrink-0">
                K
              </div>
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-base-content leading-tight whitespace-nowrap">
                  KasLedger
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.organization_name}</p>
              </div>
            </div>

            <nav aria-label="Navigasi utama" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleNavClick(item.id)}
                    className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
                      isActive
                        ? 'text-primary font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-base-200 hover:text-base-content'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-indicator"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-sky-50 dark:bg-sky-950/60 -z-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-primary' : 'text-slate-400 dark:text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="relative z-10 text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-1.5 py-0.5 rounded">
                        {item.count}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-base-300 pt-4 mt-6 space-y-3">
            <div className="px-2">
              <p className="text-sm font-semibold text-base-content truncate">{user?.username}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Role: {user?.role}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="btn btn-ghost btn-sm w-full justify-start text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <LogOut className="w-4 h-4" />
              Keluar
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
