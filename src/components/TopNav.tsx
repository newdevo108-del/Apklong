import { Moon, Search, Sun, Upload, User as UserIcon, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ViewTab } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface TopNavProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  user: User | null;
  isAdmin: boolean;
}

export function TopNav({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  isDark,
  onToggleTheme,
  user,
  isAdmin,
}: TopNavProps) {
  const navItems: { id: ViewTab; label: string }[] = [
    { id: 'home', label: 'Discover' },
    { id: 'categories', label: 'Categories' },
    ...(isAdmin ? [{ id: 'upload' as ViewTab, label: 'Upload' }] : []),
    { id: 'profile', label: 'Profile' },
  ];

  return (
    <header className="sticky top-0 z-40 h-15 md:h-16 bg-white/90 dark:bg-[#0B0F14]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/90">
      <div className="max-w-[1360px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Clean single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
        >
          <span className="w-7 h-7 rounded-lg bg-[#0B0F14] dark:bg-emerald-500 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-emerald-400 dark:text-[#0B0F14]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4v11m0 0-4-4m4 4 4-4" />
              <path d="M6 19h12" />
            </svg>
          </span>
          <span>apklong</span>
        </button>

        {/* Zone 2: Desktop live search & nav links */}
        <div className="hidden md:flex items-center gap-6 flex-1 min-w-0 max-w-2xl">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search apps, packages, or categories..."
              aria-label="Search apps"
              className="w-full h-10 pl-10 pr-9 rounded-lg bg-slate-100 dark:bg-[#131920] border border-transparent focus:border-emerald-500/70 focus:bg-white dark:focus:bg-[#171E27] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-500 outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium shrink-0">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 border-emerald-600 dark:border-emerald-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Zone 3: Theme toggle, PWA install, and primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex">
            <PWAInstallButton compact />
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('upload')}
              className="hidden md:inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-sm font-medium hover:bg-slate-800 dark:hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Admin Upload</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            aria-label="Account profile"
            className="hidden md:inline-flex lg:hidden items-center justify-center w-10 h-10 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account'}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover"
              />
            ) : (
              <UserIcon className="w-[18px] h-[18px]" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
