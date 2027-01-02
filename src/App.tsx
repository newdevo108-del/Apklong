import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowRight,
  ChevronRight,
  Download,
  Search,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { AppCard } from './components/AppCard';
import { AppDetailView } from './components/AppDetailView';
import { AppIcon } from './components/AppIcon';
import { BottomNav } from './components/BottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TopNav } from './components/TopNav';
import { UploadDashboard } from './components/UploadDashboard';
import { HERO_BANNER_IMAGE } from './data/catalog';
import { isAdminUser } from './lib/admin';
import {
  auth,
  db,
  fetchPublicAppsViaRest,
  handleFirestoreError,
  testConnection,
} from './lib/firebase';
import { fetchServerDownloads, recordServerDownload } from './lib/storage';
import {
  APP_CATEGORIES,
  OperationType,
  type AppCategory,
  type AppListing,
  type ViewTab,
} from './types';

type SortMode = 'trending' | 'recent' | 'rating' | 'downloads';
type LicenseFilter = 'all' | 'oss';

const OSS_LICENSES = ['MIT', 'GPL', 'APACHE', 'BSD', 'MPL', 'AGPL', 'LGPL'];
const APPS_CACHE_KEY = 'apklong_apps_cache';

function isOpenSource(license: string): boolean {
  const upper = (license || '').toUpperCase();
  return OSS_LICENSES.some((tok) => upper.includes(tok));
}

function readCachedApps(): AppListing[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(APPS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AppListing =>
        Boolean(item) && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string'
    );
  } catch {
    return [];
  }
}

function writeCachedApps(apps: AppListing[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APPS_CACHE_KEY, JSON.stringify(apps));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

function toDateObj(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function mapDocToAppListing(id: string, data: Record<string, unknown>): AppListing {
  const updatedDate = toDateObj(data.updatedAt);
  const createdDate = toDateObj(data.createdAt);
  return {
    id,
    title: String(data.title || ''),
    packageName: String(data.packageName || ''),
    version: String(data.version || '1.0.0'),
    versionCode: Number(data.versionCode || 1),
    category: (APP_CATEGORIES.includes(data.category as AppCategory) ? data.category : 'Tools') as AppCategory,
    shortDescription: String(data.shortDescription || ''),
    fullDescription: String(data.fullDescription || ''),
    whatsNew: String(data.whatsNew || ''),
    developerId: String(data.developerId || ''),
    developerName: String(data.developerName || 'Independent Developer'),
    iconUrl: String(data.iconUrl || ''),
    screenshots: Array.isArray(data.screenshots)
      ? data.screenshots.filter((s): s is string => typeof s === 'string')
      : [],
    apkUrl: String(data.apkUrl || ''),
    apkSizeBytes: Number(data.apkSizeBytes || 0),
    apkSizeLabel: String(data.apkSizeLabel || '1.0 MB'),
    sha256: String(data.sha256 || ''),
    minAndroid: String(data.minAndroid || 'Android 9.0+'),
    license: String(data.license || 'Proprietary'),
    downloadCount: Number(data.downloadCount || 0),
    ratingAvg: Number(data.ratingAvg || 0),
    ratingCount: Number(data.ratingCount || 0),
    featured: Boolean(data.featured),
    published: data.published !== false,
    trending: false,
    updatedLabel: updatedDate
      ? `Updated ${updatedDate.toLocaleDateString()}`
      : 'Recently published',
    source: 'firestore',
    createdAtMs: createdDate ? createdDate.getTime() : Date.now(),
    updatedAtMs: updatedDate ? updatedDate.getTime() : Date.now(),
  };
}

interface NavHistoryState {
  apklong: true;
  depth: number;
  tab: ViewTab;
  appId: string | null;
  category: AppCategory | 'All';
  lightbox: boolean;
}

function buildNavHash(tab: ViewTab, appId: string | null, category: AppCategory | 'All'): string {
  if (appId) return `#/app/${encodeURIComponent(appId)}`;
  if (tab === 'profile') return '#/profile';
  if (tab === 'upload') return '#/admin';
  if (tab === 'categories') {
    return category === 'All' ? '#/categories' : `#/categories/${encodeURIComponent(category)}`;
  }
  return category === 'All' ? '' : `#/category/${encodeURIComponent(category)}`;
}

function parseInitialHash(): { tab: ViewTab; appId: string | null; category: AppCategory | 'All' } {
  if (typeof window === 'undefined') {
    return { tab: 'home', appId: null, category: 'All' };
  }
  const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
  if (!rawHash) return { tab: 'home', appId: null, category: 'All' };

  const parts = rawHash.split('/').map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });

  if (parts[0] === 'app' && parts[1]) {
    return { tab: 'home', appId: parts[1], category: 'All' };
  }
  if (parts[0] === 'profile') {
    return { tab: 'profile', appId: null, category: 'All' };
  }
  if (parts[0] === 'admin' || parts[0] === 'upload') {
    return { tab: 'upload', appId: null, category: 'All' };
  }
  if (parts[0] === 'categories') {
    const cat = parts[1];
    const validCat = cat && APP_CATEGORIES.includes(cat as AppCategory) ? (cat as AppCategory) : 'All';
    return { tab: 'categories', appId: null, category: validCat };
  }
  if (parts[0] === 'category' && parts[1] && APP_CATEGORIES.includes(parts[1] as AppCategory)) {
    return { tab: 'home', appId: null, category: parts[1] as AppCategory };
  }
  return { tab: 'home', appId: null, category: 'All' };
}

function StoreContent() {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [activeTab, setActiveTab] = useState<ViewTab>('home');
  const [selectedApp, setSelectedApp] = useState<AppListing | null>(null);
  const [editTargetApp, setEditTargetApp] = useState<AppListing | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<AppCategory | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('trending');
  const [licenseFilter, setLicenseFilter] = useState<LicenseFilter>('all');
  const [heroIndex, setHeroIndex] = useState(0);

  const [user, setUser] = useState<User | null>(null);
  const [firestoreApps, setFirestoreApps] = useState<AppListing[]>(() => readCachedApps());
  const [loadingApps, setLoadingApps] = useState(false);
  const [serverDownloads, setServerDownloads] = useState<Record<string, number>>({});

  const appsRef = useRef<AppListing[]>([]);
  const isAdminRef = useRef(false);
  const pendingAppIdRef = useRef<string | null>(null);
  const historyReadyRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    appsRef.current = firestoreApps;
  }, [firestoreApps]);

  // Sync dark mode class and theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('apklong_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B0F14' : '#FAFAFB');
    }
  }, [isDark]);

  // Auth listener (connection probe runs cleanly once initial catalog request finishes)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return unsub;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  const connectionTestedRef = useRef(false);

  const loadFirestoreApps = useCallback(async (attempt = 0) => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setLoadingApps(true);
    const path = 'apps';
    try {
      const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      const loaded: AppListing[] = snap.docs.map((d) =>
        mapDocToAppListing(d.id, d.data() as Record<string, unknown>)
      );
      if (!mountedRef.current) return;
      setFirestoreApps(loaded);
      writeCachedApps(loaded);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const message = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || message.includes('permissions')) {
        handleFirestoreError(err, OperationType.LIST, path);
      }
      const isTransient =
        code === 'unavailable' ||
        /unavailable|offline|network|failed to fetch/i.test(message);
      if (isTransient) {
        const restDocs = await fetchPublicAppsViaRest(100);
        if (restDocs && mountedRef.current) {
          const loaded = restDocs.map((d) => mapDocToAppListing(d.id, d.data));
          setFirestoreApps(loaded);
          writeCachedApps(loaded);
          return;
        }
        if (attempt < 1 && mountedRef.current) {
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (mountedRef.current) {
              void loadFirestoreApps(attempt + 1);
            }
          }, 2000);
        }
      }
    } finally {
      if (!connectionTestedRef.current) {
        connectionTestedRef.current = true;
        void testConnection();
      }
      if (mountedRef.current) {
        setLoadingApps(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadFirestoreApps(0);
    fetchServerDownloads().then(setServerDownloads);
    const handleOnline = () => {
      void loadFirestoreApps(0);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [loadFirestoreApps]);

  const allApps = useMemo(
    () => firestoreApps.filter((a) => a.published !== false),
    [firestoreApps]
  );

  const getDownloads = useCallback(
    (app: AppListing) => app.downloadCount + (serverDownloads[app.id] || 0),
    [serverDownloads]
  );

  const featuredApps = useMemo(
    () => allApps.filter((a) => a.featured).slice(0, 4),
    [allApps]
  );

  useEffect(() => {
    if (heroIndex >= featuredApps.length) {
      setHeroIndex(0);
    }
  }, [featuredApps.length, heroIndex]);

  const trendingApps = useMemo(
    () =>
      [...allApps]
        .sort((a, b) => getDownloads(b) - getDownloads(a))
        .slice(0, 4),
    [allApps, getDownloads]
  );

  const isAdmin = useMemo(() => isAdminUser(user), [user]);

  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  const myApps = useMemo(
    () => (isAdmin ? firestoreApps : []),
    [firestoreApps, isAdmin]
  );

  const pushNavState = useCallback(
    (tab: ViewTab, appId: string | null, category: AppCategory | 'All') => {
      if (typeof window === 'undefined') return;
      const current = window.history.state as Partial<NavHistoryState> | null;
      const sameScreen =
        current?.apklong &&
        current.tab === tab &&
        (current.appId || null) === appId &&
        (current.category || 'All') === category &&
        !current.lightbox;
      if (sameScreen) return;

      const nextDepth = current?.apklong ? Number(current.depth || 0) + 1 : 1;
      const hash = buildNavHash(tab, appId, category);
      const nextUrl = `${window.location.pathname}${window.location.search}${hash}`;
      const nextState: NavHistoryState = {
        apklong: true,
        depth: nextDepth,
        tab,
        appId,
        category,
        lightbox: false,
      };
      window.history.pushState(nextState, '', nextUrl);
    },
    []
  );

  // Initialize history stack entry & listen to Android / browser Back (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      const parsed = parseInitialHash();
      const initialTab: ViewTab = parsed.tab === 'upload' ? 'home' : parsed.tab;
      setActiveTab(initialTab);
      setSelectedCategory(parsed.category);
      if (parsed.appId) {
        pendingAppIdRef.current = parsed.appId;
      }
      const initialHash = buildNavHash(initialTab, parsed.appId, parsed.category);
      const initialUrl = `${window.location.pathname}${window.location.search}${initialHash}`;
      const initialState: NavHistoryState = {
        apklong: true,
        depth: 0,
        tab: initialTab,
        appId: parsed.appId,
        category: parsed.category,
        lightbox: false,
      };
      window.history.replaceState(initialState, '', initialUrl);
    }

    const handlePopState = (event: PopStateEvent) => {
      const st = event.state as Partial<NavHistoryState> | null;
      if (!st || !st.apklong) {
        pendingAppIdRef.current = null;
        setSelectedApp(null);
        setSelectedCategory('All');
        setActiveTab('home');
        return;
      }

      const nextTab: ViewTab =
        st.tab === 'upload' && !isAdminRef.current ? 'home' : st.tab || 'home';
      const nextCategory: AppCategory | 'All' = st.category || 'All';
      setActiveTab(nextTab);
      setSelectedCategory(nextCategory);

      if (st.appId) {
        const match = appsRef.current.find((a) => a.id === st.appId) || null;
        if (match && (match.published !== false || isAdminRef.current)) {
          pendingAppIdRef.current = null;
          setSelectedApp(match);
        } else if (match) {
          pendingAppIdRef.current = null;
          setSelectedApp(null);
        } else {
          pendingAppIdRef.current = st.appId;
          setSelectedApp(null);
        }
      } else {
        pendingAppIdRef.current = null;
        setSelectedApp(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Restore deep-linked or popped app once Firestore apps finish loading
  useEffect(() => {
    if (!pendingAppIdRef.current || firestoreApps.length === 0) return;
    const match = firestoreApps.find((a) => a.id === pendingAppIdRef.current) || null;
    if (match) {
      pendingAppIdRef.current = null;
      if (match.published !== false || isAdmin) {
        setSelectedApp(match);
      } else {
        setSelectedApp(null);
      }
    }
  }, [firestoreApps, isAdmin]);

  useEffect(() => {
    if (!isAdmin && activeTab === 'upload') {
      setActiveTab('home');
    }
  }, [isAdmin, activeTab]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allApps.filter((app) => {
      if (selectedCategory !== 'All' && app.category !== selectedCategory) return false;
      if (licenseFilter === 'oss' && !isOpenSource(app.license)) return false;
      if (!q) return true;
      return (
        app.title.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q) ||
        app.developerName.toLowerCase().includes(q) ||
        app.shortDescription.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    switch (sortMode) {
      case 'recent':
        sorted.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        break;
      case 'rating':
        sorted.sort((a, b) => b.ratingAvg - a.ratingAvg);
        break;
      case 'downloads':
      case 'trending':
      default:
        sorted.sort((a, b) => getDownloads(b) - getDownloads(a));
        break;
    }
    return sorted;
  }, [allApps, selectedCategory, licenseFilter, searchQuery, sortMode, getDownloads]);

  const handleSelectTab = (tab: ViewTab) => {
    const nextTab: ViewTab = tab === 'upload' && !isAdmin ? 'home' : tab;
    setSelectedApp(null);
    pendingAppIdRef.current = null;
    setActiveTab(nextTab);
    pushNavState(nextTab, null, selectedCategory);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (cat: AppCategory | 'All') => {
    setSelectedCategory(cat);
    pushNavState(activeTab, null, cat);
  };

  const handleOpenApp = (app: AppListing) => {
    pendingAppIdRef.current = null;
    setSelectedApp(app);
    pushNavState(activeTab, app.id, selectedCategory);
  };

  const handleBackFromApp = () => {
    const st = typeof window !== 'undefined'
      ? (window.history.state as Partial<NavHistoryState> | null)
      : null;
    if (st?.apklong && Number(st.depth || 0) > 0) {
      window.history.back();
      return;
    }
    pendingAppIdRef.current = null;
    setSelectedApp(null);
    const homeUrl = `${window.location.pathname}${window.location.search}`;
    const homeState: NavHistoryState = {
      apklong: true,
      depth: 0,
      tab: 'home',
      appId: null,
      category: 'All',
      lightbox: false,
    };
    window.history.replaceState(homeState, '', homeUrl);
    setActiveTab('home');
    setSelectedCategory('All');
  };

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    if (selectedApp) {
      setSelectedApp(null);
      pendingAppIdRef.current = null;
      pushNavState(activeTab === 'upload' || activeTab === 'profile' ? 'home' : activeTab, null, selectedCategory);
    }
    if (q.trim() && (activeTab === 'upload' || activeTab === 'profile')) {
      setActiveTab('home');
      pushNavState('home', null, selectedCategory);
    }
  };

  const handleDownloadComplete = async (appId: string) => {
    const nextCount = await recordServerDownload(appId);
    if (nextCount !== null) {
      setServerDownloads((prev) => ({ ...prev, [appId]: nextCount }));
    } else {
      setServerDownloads((prev) => ({ ...prev, [appId]: (prev[appId] || 0) + 1 }));
    }

    const target = firestoreApps.find((a) => a.id === appId);
    if (target && user && user.emailVerified) {
      try {
        await updateDoc(doc(db, 'apps', appId), {
          downloadCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // server counter already recorded the download
      }
    }
  };

  const handleTogglePublish = async (app: AppListing) => {
    if (!isAdmin) return;
    const nextPublished = app.published === false;
    const path = `apps/${app.id}`;
    try {
      await updateDoc(doc(db, 'apps', app.id), {
        published: nextPublished,
        updatedAt: serverTimestamp(),
      });
      setSelectedApp((prev) =>
        prev && prev.id === app.id ? { ...prev, published: nextPublished } : prev
      );
      await loadFirestoreApps();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: allApps.length };
    for (const cat of APP_CATEGORIES) {
      map[cat] = allApps.filter((a) => a.category === cat).length;
    }
    return map;
  }, [allApps]);

  const activeFeatured = featuredApps[heroIndex] || allApps[0];
  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100">
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        user={user}
        isAdmin={isAdmin}
      />

      <main className="flex-1">
        {selectedApp ? (
          <AppDetailView
            app={selectedApp}
            downloads={getDownloads(selectedApp)}
            onDownloadComplete={handleDownloadComplete}
            onBack={handleBackFromApp}
            user={user}
            onRequestAuth={() => handleSelectTab('profile')}
            onEditApp={(appToEdit) => {
              setEditTargetApp(appToEdit);
              setSelectedApp(null);
              setActiveTab('upload');
              pushNavState('upload', null, selectedCategory);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onTogglePublish={handleTogglePublish}
          />
        ) : activeTab === 'upload' && isAdmin ? (
          <UploadDashboard
            user={user}
            myApps={myApps}
            onAppSaved={loadFirestoreApps}
            onOpenApp={handleOpenApp}
            initialEditApp={editTargetApp}
            onClearInitialEdit={() => setEditTargetApp(null)}
          />
        ) : activeTab === 'profile' ? (
          <ProfileView
            user={user}
            myApps={myApps}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onGoToUpload={() => handleSelectTab('upload')}
          />
        ) : (
          <div className="max-w-[1360px] mx-auto px-4 md:px-6 pt-5 md:pt-7 pb-28 md:pb-16">
            {/* Mobile Search Input */}
            <div className="md:hidden relative mb-4">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search apps or categories..."
                aria-label="Search apps"
                className="w-full h-11 pl-10 pr-9 rounded-xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-col lg:flex-row gap-8">
              {/* Desktop Sidebar Filters */}
              <aside className="hidden lg:block w-56 shrink-0">
                <div className="sticky top-24 space-y-7">
                  <div>
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5 px-2.5">
                      Categories
                    </h2>
                    <div className="space-y-1">
                      {(['All', ...APP_CATEGORIES] as const).map((cat) => {
                        const active = selectedCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleSelectCategory(cat)}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                              active
                                ? 'bg-emerald-50 dark:bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#131920] hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            <span>{cat === 'All' ? 'All Apps' : cat}</span>
                            <span className="text-xs tabular-nums opacity-70">
                              {categoryCounts[cat] || 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5 px-2.5">
                      License
                    </h2>
                    <div className="space-y-1">
                      {[
                        { id: 'all' as const, label: 'All licenses' },
                        { id: 'oss' as const, label: 'Open source only' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLicenseFilter(opt.id)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                            licenseFilter === opt.id
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#131920]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-5 border-t border-slate-200 dark:border-slate-800/80 px-2.5 space-y-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Install apklong as an offline-ready app on your phone or desktop.
                    </p>
                    <PWAInstallButton compact />
                  </div>
                </div>
              </aside>

              {/* Main Store Content */}
              <div className="flex-1 min-w-0 space-y-9">
                {/* Featured Hero Banner (Home tab, non-search state) */}
                {activeTab === 'home' && !isSearching && activeFeatured && (
                  <section className="relative rounded-3xl overflow-hidden bg-[#0F1720] border border-slate-200/70 dark:border-slate-800 min-h-[300px] md:min-h-[340px] flex items-end">
                    <img
                      src={HERO_BANNER_IMAGE}
                      alt="Featured Android release on apklong"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#090D12]/95 via-[#090D12]/70 to-[#090D12]/25 md:bg-gradient-to-r md:from-[#090D12]/95 md:via-[#090D12]/75 md:to-transparent"
                    />

                    <div className="relative z-10 w-full p-6 md:p-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
                      <div className="max-w-xl">
                        <div className="flex items-center gap-3 mb-4">
                          <AppIcon app={activeFeatured} size="md" className="border-white/20" />
                          <div className="text-xs text-slate-300 font-medium">
                            Featured release · {activeFeatured.category} ·{' '}
                            <span className="font-mono">v{activeFeatured.version}</span>
                          </div>
                        </div>
                        <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
                          {activeFeatured.title}
                        </h1>
                        <p className="mt-2.5 text-sm md:text-base text-slate-200/90 leading-relaxed max-w-[52ch]">
                          {activeFeatured.shortDescription}
                        </p>
                        <div className="mt-6 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenApp(activeFeatured)}
                            className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            <span>Get APK · {activeFeatured.apkSizeLabel}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectTab('categories')}
                            className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl text-white/90 hover:text-white hover:bg-white/10 text-sm font-medium transition-colors cursor-pointer"
                          >
                            <span>Browse catalog</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {featuredApps.length > 1 && (
                        <div className="flex items-center gap-2 shrink-0">
                          {featuredApps.map((fa, idx) => (
                            <button
                              key={fa.id}
                              type="button"
                              onClick={() => setHeroIndex(idx)}
                              aria-label={`Show featured app ${fa.title}`}
                              className={`h-2 rounded-full transition-all cursor-pointer ${
                                idx === heroIndex
                                  ? 'w-7 bg-emerald-400'
                                  : 'w-2 bg-white/40 hover:bg-white/70'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {activeTab === 'home' && !isSearching && !activeFeatured && (
                  <section className="relative rounded-3xl overflow-hidden bg-[#0F1720] border border-slate-200/70 dark:border-slate-800 min-h-[280px] flex items-end">
                    <img
                      src={HERO_BANNER_IMAGE}
                      alt="apklong official admin app store"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#090D12]/95 via-[#090D12]/70 to-[#090D12]/30 md:bg-gradient-to-r md:from-[#090D12]/95 md:via-[#090D12]/75 md:to-transparent"
                    />
                    <div className="relative z-10 w-full p-6 md:p-10 max-w-xl">
                      {isAdmin && (
                        <p className="text-xs font-medium text-emerald-400 mb-2">
                          Official Admin Releases
                        </p>
                      )}
                      <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
                        apklong
                      </h1>
                      <p className="mt-2.5 text-sm md:text-base text-slate-200/90 leading-relaxed">
                        {isAdmin
                          ? 'Only apps uploaded by the store administrator are published here.'
                          : 'Verified Android APK releases, ready to download and install.'}
                      </p>
                      {isAdmin && (
                        <div className="mt-6">
                          <button
                            type="button"
                            onClick={() => handleSelectTab('upload')}
                            className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                          >
                            <Upload className="w-4 h-4" />
                            <span>Open Admin Console</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Categories Header (Categories Tab) */}
                {activeTab === 'categories' && (
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Browse Categories
                      </h1>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Explore verified Android APKs filtered by category and license.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLicenseFilter((prev) => (prev === 'all' ? 'oss' : 'all'))
                      }
                      className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border text-xs font-medium cursor-pointer shrink-0 transition-colors ${
                        licenseFilter === 'oss'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{licenseFilter === 'oss' ? 'Open source only' : 'All licenses'}</span>
                    </button>
                  </div>
                )}

                {/* Interactive Category Filter Tabs */}
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {(['All', ...APP_CATEGORIES] as const).map((cat) => {
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleSelectCategory(cat)}
                          className={`h-9 px-3.5 rounded-lg text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#131920] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Sort apps"
                    className="hidden sm:block h-9 px-3 rounded-lg bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 outline-none focus:border-emerald-500 shrink-0 cursor-pointer"
                  >
                    <option value="trending">Trending</option>
                    <option value="recent">Recently added</option>
                    <option value="rating">Top rated</option>
                    <option value="downloads">Most downloaded</option>
                  </select>
                </div>

                {/* Trending Strip (Home tab, default filter) */}
                {activeTab === 'home' && !isSearching && selectedCategory === 'All' && trendingApps.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between gap-4 mb-4">
                      <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Trending apps
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setSortMode('downloads');
                          handleSelectTab('categories');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        See all
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 bg-white dark:bg-[#131920] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-2">
                      {trendingApps.map((app) => (
                        <AppCard
                          key={app.id}
                          app={app}
                          downloads={getDownloads(app)}
                          onOpen={handleOpenApp}
                          variant="row"
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Main Multi-Column App Grid */}
                <section>
                  <div className="flex items-baseline justify-between gap-4 mb-4">
                    <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {isSearching
                        ? `Results for "${searchQuery.trim()}"`
                        : selectedCategory === 'All'
                          ? 'Recently added & catalog'
                          : selectedCategory}
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {filteredApps.length} app{filteredApps.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {loadingApps && allApps.length === 0 ? (
                    <div className="py-12 text-center text-sm text-slate-500">
                      Loading catalog...
                    </div>
                  ) : filteredApps.length === 0 ? (
                    <div className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 py-14 px-6 text-center">
                      <p className="text-base font-semibold text-slate-900 dark:text-white">
                        {allApps.length === 0
                          ? isAdmin
                            ? 'No admin apps published yet'
                            : 'No apps published yet'
                          : 'No matching apps found'}
                      </p>
                      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                        {allApps.length === 0
                          ? isAdmin
                            ? 'Upload your first APK release to publish it to the store.'
                            : 'Check back soon for new releases.'
                          : 'Try clearing your search or switching category filters.'}
                      </p>
                      {allApps.length === 0 ? (
                        isAdmin ? (
                          <button
                            type="button"
                            onClick={() => handleSelectTab('upload')}
                            className="mt-5 h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 text-white text-sm font-medium cursor-pointer"
                          >
                            Upload first app
                          </button>
                        ) : null
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            handleSelectCategory('All');
                            setLicenseFilter('all');
                          }}
                          className="mt-5 h-10 px-5 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-sm font-medium cursor-pointer"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-5">
                      {filteredApps.map((app) => (
                        <AppCard
                          key={app.id}
                          app={app}
                          downloads={getDownloads(app)}
                          onOpen={handleOpenApp}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800/80 py-8 mt-auto">
        <div className="max-w-[1360px] mx-auto px-6 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>apklong · Official Android App Store</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleSelectTab('categories')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Categories
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleSelectTab('upload')}
                className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectTab('profile')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Install PWA
            </button>
          </div>
        </div>
      </footer>

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} isAdmin={isAdmin} />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreContent />
    </ErrorBoundary>
  );
}
