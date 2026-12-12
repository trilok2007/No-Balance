import React from 'react';
import { User } from 'firebase/auth';
import { ShieldCheck, FileSpreadsheet, Smartphone, ArrowRight } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface WelcomeScreenProps {
  returningUser: User | null;
  isSigningIn: boolean;
  error: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  returningUser,
  isSigningIn,
  error,
  onSignIn,
  onSignOut,
}) => {
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-6">
        <div className="flex items-center gap-2.5 shrink-0">
          <BrandMark className="w-8 h-8" />
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            No Balance
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton variant="compact" />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-400 tracking-wide">
            Personal Money Management · Powered by Your Google Drive
          </p>

          <h1
            className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Know exactly where your money goes, without giving up ownership of your data.
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Record expenses in seconds, separate Needs from Wants, monitor budgets, and review spending patterns—all synchronized directly to your own private Google Sheets workbook.
          </p>

          <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-200 dark:border-slate-800">
            <div className="pt-4 space-y-1.5">
              <FileSpreadsheet className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Your Google Sheet
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Creates a private workbook in your Drive. Export, inspect, or back up anytime.
              </p>
            </div>
            <div className="pt-4 space-y-1.5">
              <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Built for One Hand
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Install as a mobile app on Android or iOS. Log daily expenses in just a few taps.
              </p>
            </div>
            <div className="pt-4 space-y-1.5">
              <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Minimal Permissions
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Only accesses the spreadsheet created by No Balance. Never stores tokens locally.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
            {returningUser ? (
              <div className="space-y-5">
                <div className="flex items-center gap-3.5">
                  {returningUser.photoURL ? (
                    <img
                      src={returningUser.photoURL}
                      alt={returningUser.displayName || 'Google Account'}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-semibold text-slate-700 dark:text-slate-200">
                      {(returningUser.displayName || returningUser.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      Welcome back, {returningUser.displayName || 'there'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {returningUser.email}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  For your security, Google Drive tokens are never stored in browser storage. Reconnect to sync your financial workbook.
                </p>

                <GoogleSignInButton
                  onClick={onSignIn}
                  loading={isSigningIn}
                  label="Reconnect Google Drive"
                  className="w-full"
                />

                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full min-h-[44px] text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
                >
                  Sign in with a different Google account
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    Start tracking today
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Sign in with Google to connect or automatically create your personal{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      No Balance - My Financial Data
                    </span>{' '}
                    spreadsheet.
                  </p>
                </div>

                <GoogleSignInButton
                  onClick={onSignIn}
                  loading={isSigningIn}
                  label="Continue with Google"
                  className="w-full"
                />

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <ArrowRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>First-time users get 5 ready-to-use worksheets automatically.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ArrowRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>Returning users sync their existing workbook across devices.</span>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300 leading-relaxed"
              >
                {error}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>No Balance · Private personal finance</span>
        <span>Zero third-party databases · Stored in your personal Google Drive</span>
      </footer>
    </div>
  );
};
