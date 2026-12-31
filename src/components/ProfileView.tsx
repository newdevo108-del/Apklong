import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  LogOut,
  Moon,
  Smartphone,
  Sun,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { isAdminUser } from '../lib/admin';
import { db, handleFirestoreError, signOutDeveloper } from '../lib/firebase';
import { OperationType, type AppListing } from '../types';
import { AuthPanel } from './AuthPanel';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  user: User | null;
  myApps: AppListing[];
  isDark: boolean;
  onToggleTheme: () => void;
  onGoToUpload: () => void;
}

export function ProfileView({
  user,
  myApps,
  isDark,
  onToggleTheme,
  onGoToUpload,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [organization, setOrganization] = useState('');
  const [website, setWebsite] = useState('');
  const [profileExists, setProfileExists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let active = true;
    setDisplayName(user.displayName || user.email?.split('@')[0] || '');

    async function loadProfile() {
      const path = `users/${uid}`;
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data();
          setDisplayName(String(data.displayName || user?.displayName || ''));
          setOrganization(String(data.organization || ''));
          setWebsite(String(data.website || ''));
          setProfileExists(true);
        } else {
          setProfileExists(false);
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('permissions')) {
          handleFirestoreError(err, OperationType.GET, path);
        }
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedNotice('');
    setError('');

    const path = `users/${user.uid}`;
    try {
      if (profileExists) {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: displayName.trim().slice(0, 80) || 'Developer',
          organization: organization.trim().slice(0, 80),
          website: website.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          displayName: displayName.trim().slice(0, 80) || 'Developer',
          email: (user.email || '').slice(0, 160),
          role: 'developer',
          organization: organization.trim().slice(0, 80),
          website: website.trim().slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfileExists(true);
      }
      setSavedNotice('Developer profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 md:px-6 pt-6 pb-28 md:pb-16 space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Account &amp; App Install
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your developer identity, theme preference, and mobile installation.
        </p>
      </div>

      {!user ? (
        <AuthPanel />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <section className="md:col-span-2 rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Developer avatar'}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-emerald-600 text-white font-semibold flex items-center justify-center shrink-0">
                    {(user.displayName || user.email || 'D').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                    {displayName || user.displayName || 'Developer'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => signOutDeveloper()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Display name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Studio / Organization
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Optional publisher name"
                  className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Website
                </label>
                <input
                  type="url"
                  maxLength={200}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://example.org"
                  className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>

              {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              {savedNotice && (
                <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  {savedNotice}
                </p>
              )}

              <div className="pt-1 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {isAdminUser(user)
                    ? `${myApps.length} published app${myApps.length === 1 ? '' : 's'}`
                    : ''}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          </section>

          <aside className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isAdminUser(user) ? 'Admin actions' : 'Account role'}
              </h3>
              {isAdminUser(user) ? (
                <button
                  type="button"
                  onClick={onGoToUpload}
                  className="mt-3 w-full h-10 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-sm font-medium hover:opacity-90 cursor-pointer"
                >
                  Open Admin Console
                </button>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Member account. You can browse, download APKs, and post reviews on published apps.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Preferences & PWA / Android App Packaging */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Appearance
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Currently using {isDark ? 'Dark' : 'Light'} mode.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Install as App (PWA)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Install directly on Android or iOS, or wrap with Capacitor.
            </p>
          </div>
          <PWAInstallButton compact />
        </div>
      </section>
    </div>
  );
}
