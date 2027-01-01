import { useEffect, useState } from 'react';
import {
  Camera,
  Compass,
  Cpu,
  Flame,
  LayoutGrid,
  MessageSquare,
  Music,
  Shield,
  Terminal,
  Wallet,
} from 'lucide-react';
import { normalizeImageUrl } from '../lib/storage';
import type { AppListing } from '../types';

interface AppIconProps {
  app: Pick<AppListing, 'title' | 'iconUrl' | 'iconTheme'>;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, { box: string; icon: string; radius: string }> = {
  sm: { box: 'w-11 h-11', icon: 'w-5 h-5', radius: 'rounded-xl' },
  md: { box: 'w-14 h-14', icon: 'w-6 h-6', radius: 'rounded-2xl' },
  lg: { box: 'w-20 h-20', icon: 'w-9 h-9', radius: 'rounded-2xl' },
  xl: { box: 'w-24 h-24 md:w-28 md:h-28', icon: 'w-11 h-11', radius: 'rounded-3xl' },
};

function renderGlyph(glyph: NonNullable<AppListing['iconTheme']>['glyph'], className: string) {
  switch (glyph) {
    case 'shield':
      return <Shield className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'message':
      return <MessageSquare className={className} />;
    case 'terminal':
      return <Terminal className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'grid':
      return <LayoutGrid className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    default:
      return <Shield className={className} />;
  }
}

export function AppIcon({ app, size = 'md', className = '' }: AppIconProps) {
  const resolvedIconUrl = normalizeImageUrl(app.iconUrl);
  const [failed, setFailed] = useState(false);
  const dims = SIZE_CLASSES[size];

  useEffect(() => {
    setFailed(false);
  }, [resolvedIconUrl]);

  if (resolvedIconUrl && !failed) {
    return (
      <div
        className={`${dims.box} ${dims.radius} overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/60 ${className}`}
      >
        <img
          src={resolvedIconUrl}
          alt={`${app.title} app icon`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const theme = app.iconTheme || {
    bg: '#111827',
    fg: '#34D399',
    accent: '#10B981',
    glyph: 'grid' as const,
  };

  return (
    <div
      aria-label={`${app.title} icon`}
      style={{ backgroundColor: theme.bg, color: theme.fg }}
      className={`${dims.box} ${dims.radius} shrink-0 flex items-center justify-center relative overflow-hidden border border-white/10 ${className}`}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full opacity-25"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <circle cx="85" cy="15" r="42" fill={theme.accent} />
      </svg>
      <div className="relative z-10">{renderGlyph(theme.glyph, dims.icon)}</div>
    </div>
  );
}
