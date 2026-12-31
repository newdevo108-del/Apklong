import { Home, LayoutGrid, Upload, User } from 'lucide-react';
import type { ViewTab } from '../types';

interface BottomNavProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  isAdmin: boolean;
}

export function BottomNav({ activeTab, onSelectTab, isAdmin }: BottomNavProps) {
  const tabs: { id: ViewTab; label: string; Icon: typeof Home }[] = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'categories', label: 'Categories', Icon: LayoutGrid },
    ...(isAdmin ? [{ id: 'upload' as ViewTab, label: 'Upload', Icon: Upload }] : []),
    { id: 'profile', label: 'Profile', Icon: User },
  ];

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B0F14]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
    >
      <div className={`grid ${isAdmin ? 'grid-cols-4' : 'grid-cols-3'} h-15 items-center`}>
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
