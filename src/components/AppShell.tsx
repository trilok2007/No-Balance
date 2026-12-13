import React from 'react';
import { User } from 'firebase/auth';
import {
  LayoutDashboard,
  Clock,
  BarChart3,
  Settings,
  HandCoins,
  Plus,
  RefreshCw,
  WifiOff,
  CloudUpload,
  AlertCircle,
} from 'lucide-react';
import { SyncStatus } from '../types/finance';
import { formatRelativeSyncTime } from '../utils/format';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

export type NavTab = 'home' | 'history' | 'receivables' | 'analytics' | 'settings';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddTransaction: () => void;
  user: User;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  isOnline: boolean;
  offlineDraftCount: number;
  pendingReceivablesCount?: number;
  onManualSync: () => void;
  onSyncDrafts: () => void;
  onReconnect: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'history', label: 'History', mobileLabel: 'History', icon: Clock },
  {
    id: 'receivables',
    label: 'Money Received',
    mobileLabel: 'Received',
    icon: HandCoins,
  },
  { id: 'analytics', label: 'Analytics', mobileLabel: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  onOpenAddTransaction,
  user,
  syncStatus,
  lastSyncedAt,
  isOnline,
  offlineDraftCount,
  pendingReceivablesCount = 0,
  onManualSync,
  onSyncDrafts,
  onReconnect,
  children,
}) => {
  const isSyncing = syncStatus === 'syncing' || syncStatus === 'initializing';

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] z-30">
        <div className="px-6 py-5 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800/80">
          <BrandMark className="w-8 h-8 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            No Balance
          </span>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={onOpenAddTransaction}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-500 active:scale-[0.99] transition-all shadow-xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Expense</span>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-teal-700 dark:text-teal-400' : ''
                  }`}
                />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.id === 'receivables' && pendingReceivablesCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {pendingReceivablesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <PWAInstallButton variant="full" />

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">
              {!isOnline
                ? 'Offline'
                : isSyncing
                ? 'Syncing…'
                : `Synced ${formatRelativeSyncTime(lastSyncedAt)}`}
            </span>
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onManualSync}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
              aria-label="Sync with Google Sheets"
              title="Sync with Google Sheets"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className="w-full flex items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-left hover:opacity-80 transition-opacity"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold shrink-0">
                {(user.displayName || user.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user.displayName || 'Google Account'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Mobile Top Bar (52px height to respect <= 15% mobile sticky cap alongside 60px bottom nav) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between gap-3 bg-white/90 dark:bg-[#131924]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <BrandMark className="w-7 h-7 shrink-0" />
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
              No Balance
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onManualSync}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              aria-label="Sync with Google Sheets"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </header>

        {/* Contextual Connectivity / Session Banners (scrolls with content, non-sticky) */}
        {(!isOnline || syncStatus === 'auth_expired' || offlineDraftCount > 0) && (
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-2">
            {!isOnline && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span>
                    You are offline. Viewing last synced snapshot; new entries are saved locally as unsynced drafts until reconnected.
                  </span>
                </div>
              </div>
            )}

            {syncStatus === 'auth_expired' && isOnline && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Google Drive session expired. Reconnect to sync changes.</span>
                </div>
                <button
                  type="button"
                  onClick={onReconnect}
                  className="min-h-[32px] px-3 py-1 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  Reconnect
                </button>
              </div>
            )}

            {offlineDraftCount > 0 && isOnline && syncStatus !== 'auth_expired' && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50 dark:bg-teal-950/40 px-4 py-2.5 text-xs text-teal-900 dark:text-teal-200">
                <div className="flex items-center gap-2">
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>
                    {offlineDraftCount} unsynced local draft{offlineDraftCount > 1 ? 's' : ''} ready to upload to Google Sheets.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncDrafts}
                  className="min-h-[32px] px-3 py-1 rounded-lg bg-teal-700 text-white font-medium hover:bg-teal-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Sync Now
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-8 pb-28 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating Quick-Add Expense Button (Right Thumb Zone) */}
      <button
        type="button"
        onClick={onOpenAddTransaction}
        className="lg:hidden fixed right-4 bottom-[74px] z-40 h-13 px-4 rounded-2xl bg-slate-900 dark:bg-teal-600 text-white shadow-lg shadow-slate-900/20 dark:shadow-teal-950/40 flex items-center gap-2 font-display text-sm font-semibold active:scale-95 transition-transform"
        aria-label="Add Expense"
      >
        <Plus className="w-5 h-5" />
        <span>Expense</span>
      </button>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131924]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  active
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'receivables' && pendingReceivablesCount > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold font-mono flex items-center justify-center leading-none">
                      {pendingReceivablesCount > 9 ? '9+' : pendingReceivablesCount}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-none truncate max-w-full px-0.5">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
