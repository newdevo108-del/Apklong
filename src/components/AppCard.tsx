import { Download, Star } from 'lucide-react';
import type { AppListing } from '../types';
import { formatCount } from '../lib/storage';
import { AppIcon } from './AppIcon';

interface AppCardProps {
  app: AppListing;
  downloads: number;
  onOpen: (app: AppListing) => void;
  variant?: 'grid' | 'row';
}

export function AppCard({ app, downloads, onOpen, variant = 'grid' }: AppCardProps) {
  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={() => onOpen(app)}
        className="w-full flex items-center gap-4 p-3 rounded-xl text-left hover:bg-slate-100/80 dark:hover:bg-[#131920] transition-colors cursor-pointer group"
      >
        <AppIcon app={app} size="md" />
        <div className="flex-1 min-w-0">
          <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
            {app.title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {app.developerName}
          </p>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              {app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : 'New'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{app.category}</span>
            <span aria-hidden="true">·</span>
            <span>{app.apkSizeLabel}</span>
          </div>
        </div>
        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 group-hover:bg-emerald-600 group-hover:text-white dark:group-hover:bg-emerald-500 dark:group-hover:text-slate-950 transition-colors">
          Get
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(app)}
      className="w-full h-full flex flex-col text-left p-4 rounded-2xl bg-white dark:bg-[#131920] border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-0.5 transition-all duration-150 cursor-pointer group"
    >
      <div className="flex items-start gap-3.5">
        <AppIcon app={app} size="md" />
        <div className="flex-1 min-w-0 pt-0.5">
          <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
            {app.title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {app.developerName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
            {app.category} · <span className="font-mono">v{app.version}</span>
          </p>
        </div>
      </div>

      <p className="mt-3.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 flex-1">
        {app.shortDescription}
      </p>

      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-medium">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
            {app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : 'New'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{app.apkSizeLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{formatCount(downloads)}</span>
        </div>
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap shrink-0">
          <Download className="w-3.5 h-3.5" />
          APK
        </span>
      </div>
    </button>
  );
}
