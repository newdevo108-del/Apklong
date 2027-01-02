import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileArchive,
  ImagePlus,
  Lock,
  Package,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { isAdminUser } from '../lib/admin';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  computeFileSha256,
  formatBytes,
  isStaticHosting,
  normalizeImageUrl,
  uploadApkFile,
  uploadImageFile,
} from '../lib/storage';
import {
  APP_CATEGORIES,
  OperationType,
  type AppCategory,
  type AppListing,
} from '../types';
import { AppIcon } from './AppIcon';
import { AuthPanel } from './AuthPanel';

interface UploadDashboardProps {
  user: User | null;
  myApps: AppListing[];
  onAppSaved: () => Promise<void>;
  onOpenApp: (app: AppListing) => void;
  initialEditApp?: AppListing | null;
  onClearInitialEdit?: () => void;
}

const PACKAGE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._\- ]*$/;
const VERSION_REGEX = /^[0-9A-Za-z.\-+]+$/;

export function UploadDashboard({
  user,
  myApps,
  onAppSaved,
  onOpenApp,
  initialEditApp,
  onClearInitialEdit,
}: UploadDashboardProps) {
  const iconInputRef = useRef<HTMLInputElement>(null);
  const shotsInputRef = useRef<HTMLInputElement>(null);
  const apkInputRef = useRef<HTMLInputElement>(null);

  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [packageName, setPackageName] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState('1');
  const [category, setCategory] = useState<AppCategory>('Tools');
  const [developerName, setDeveloperName] = useState(user?.displayName || '');
  const [minAndroid, setMinAndroid] = useState('Android 9.0+');
  const [license, setLicense] = useState('MIT');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [whatsNew, setWhatsNew] = useState('');
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);

  const [iconUrl, setIconUrl] = useState('');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [screenshotUrlDraft, setScreenshotUrlDraft] = useState('');
  const [apkUrl, setApkUrl] = useState('');
  const [apkSizeBytes, setApkSizeBytes] = useState(0);
  const [apkSizeLabel, setApkSizeLabel] = useState('');
  const [sha256, setSha256] = useState('');
  const [apkFileName, setApkFileName] = useState('');
  const [iconNotice, setIconNotice] = useState('');
  const [shotsNotice, setShotsNotice] = useState('');
  const [apkNotice, setApkNotice] = useState('');

  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadingShots, setUploadingShots] = useState(false);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [apkProgress, setApkProgress] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  useEffect(() => {
    if (!initialEditApp) return;
    setEditingAppId(initialEditApp.id);
    setTitle(initialEditApp.title);
    setPackageName(initialEditApp.packageName);
    setVersion(initialEditApp.version);
    setVersionCode(String(initialEditApp.versionCode));
    setCategory(initialEditApp.category);
    setDeveloperName(initialEditApp.developerName);
    setMinAndroid(initialEditApp.minAndroid);
    setLicense(initialEditApp.license);
    setShortDescription(initialEditApp.shortDescription);
    setFullDescription(initialEditApp.fullDescription);
    setWhatsNew(initialEditApp.whatsNew);
    setFeatured(initialEditApp.featured);
    setPublished(initialEditApp.published !== false);
    setIconUrl(normalizeImageUrl(initialEditApp.iconUrl));
    setScreenshots((initialEditApp.screenshots || []).slice(0, 8).map(normalizeImageUrl));
    setApkUrl(initialEditApp.apkUrl);
    setApkSizeBytes(initialEditApp.apkSizeBytes);
    setApkSizeLabel(initialEditApp.apkSizeLabel);
    setSha256(initialEditApp.sha256);
    setApkFileName(`${initialEditApp.packageName}-v${initialEditApp.version}.apk`);
    setFormError('');
    setFormSuccess('');
    onClearInitialEdit?.();
  }, [initialEditApp, onClearInitialEdit]);

  if (!user) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 md:px-6 py-10 pb-28 md:py-14">
        <AuthPanel
          heading="Admin Sign In"
          subheading="Only the store administrator can publish, update, or delete apps. Sign in with your verified admin account to continue."
        />
      </div>
    );
  }

  if (!isAdminUser(user)) {
    return (
      <div className="max-w-[640px] mx-auto px-4 md:px-6 py-12 pb-28">
        <div className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-8 text-center">
          <div className="mx-auto w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Admin access required
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Publishing and managing APKs is restricted to the store administrator.
            You are signed in as <span className="font-mono">{user.email || 'unknown'}</span>.
          </p>
        </div>
      </div>
    );
  }

  const resetForm = () => {
    setEditingAppId(null);
    setTitle('');
    setPackageName('');
    setVersion('1.0.0');
    setVersionCode('1');
    setCategory('Tools');
    setDeveloperName(user.displayName || '');
    setMinAndroid('Android 9.0+');
    setLicense('MIT');
    setShortDescription('');
    setFullDescription('');
    setWhatsNew('');
    setFeatured(false);
    setPublished(true);
    setIconUrl('');
    setScreenshots([]);
    setScreenshotUrlDraft('');
    setApkUrl('');
    setApkSizeBytes(0);
    setApkSizeLabel('');
    setSha256('');
    setApkFileName('');
    setIconNotice('');
    setShotsNotice('');
    setApkNotice('');
    setApkProgress(0);
    setFormError('');
  };

  const loadForEdit = (app: AppListing) => {
    setEditingAppId(app.id);
    setTitle(app.title);
    setPackageName(app.packageName);
    setVersion(app.version);
    setVersionCode(String(app.versionCode));
    setCategory(app.category);
    setDeveloperName(app.developerName);
    setMinAndroid(app.minAndroid);
    setLicense(app.license);
    setShortDescription(app.shortDescription);
    setFullDescription(app.fullDescription);
    setWhatsNew(app.whatsNew);
    setFeatured(app.featured);
    setPublished(app.published !== false);
    setIconUrl(normalizeImageUrl(app.iconUrl));
    setScreenshots((app.screenshots || []).slice(0, 8).map(normalizeImageUrl));
    setApkUrl(app.apkUrl);
    setApkSizeBytes(app.apkSizeBytes);
    setApkSizeLabel(app.apkSizeLabel);
    setSha256(app.sha256);
    setApkFileName(`${app.packageName}-v${app.version}.apk`);
    setFormError('');
    setFormSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleIconPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setIconNotice('');
    setUploadingIcon(true);
    try {
      const meta = await uploadImageFile(file);
      setIconUrl(meta.url);
    } catch (err) {
      if (err instanceof Error && err.message === 'STATIC_HOST') {
        setIconNotice(
          'GitHub Pages cannot store image files directly. Upload the icon to GitHub or an HTTPS host and paste its URL above.'
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'Icon upload failed.');
      }
    } finally {
      setUploadingIcon(false);
      if (iconInputRef.current) iconInputRef.current.value = '';
    }
  };

  const handleScreenshotsPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const remaining = 8 - screenshots.length;
    if (remaining <= 0) {
      setFormError('Maximum 8 screenshots allowed per app listing.');
      return;
    }
    setFormError('');
    setShotsNotice('');
    setUploadingShots(true);
    try {
      const toUpload = files.slice(0, remaining);
      const uploadedUrls: string[] = [];
      for (const file of toUpload) {
        const meta = await uploadImageFile(file);
        uploadedUrls.push(meta.url);
      }
      setScreenshots((prev) => [...prev, ...uploadedUrls].slice(0, 8));
    } catch (err) {
      if (err instanceof Error && err.message === 'STATIC_HOST') {
        setShotsNotice(
          'GitHub Pages cannot store image files directly. Paste direct HTTPS screenshot URLs above.'
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'Screenshot upload failed.');
      }
    } finally {
      setUploadingShots(false);
      if (shotsInputRef.current) shotsInputRef.current.value = '';
    }
  };

  const handleAddScreenshotUrl = () => {
    const candidates = screenshotUrlDraft
      .split(/[\n,\s]+/)
      .map((s) => normalizeImageUrl(s.trim()))
      .filter(Boolean);
    if (candidates.length === 0) return;
    const invalid = candidates.find((u) => !/^https:\/\/.+/i.test(u) && !u.startsWith('/'));
    if (invalid) {
      setFormError('Screenshot URLs must start with https:// (GitHub blob links are converted automatically).');
      return;
    }
    const remaining = 8 - screenshots.length;
    if (remaining <= 0) {
      setFormError('Maximum 8 screenshots allowed per app listing.');
      return;
    }
    setFormError('');
    setScreenshots((prev) => [...prev, ...candidates.slice(0, remaining)].slice(0, 8));
    setScreenshotUrlDraft('');
  };

  const handleApkPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setFormError('Please select a valid .apk file.');
      return;
    }
    setFormError('');
    setApkNotice('');
    setUploadingApk(true);
    setApkProgress(0);
    try {
      if (isStaticHosting()) {
        throw new Error('STATIC_HOST');
      }
      const meta = await uploadApkFile(file, setApkProgress);
      setApkUrl(meta.url);
      setApkSizeBytes(meta.sizeBytes);
      setApkSizeLabel(meta.sizeLabel);
      setSha256(meta.sha256);
      setApkFileName(meta.originalName);
    } catch (err) {
      if (err instanceof Error && err.message === 'STATIC_HOST') {
        // Compute real size & SHA-256 directly in the browser so GitHub Releases publishing is effortless
        const digest = await computeFileSha256(file);
        setApkFileName(file.name);
        setApkSizeBytes(file.size);
        setApkSizeLabel(formatBytes(file.size));
        setSha256(digest);
        setApkNotice(
          'Size and SHA-256 computed locally. Upload this .apk to GitHub Releases and paste its direct https:// download URL above.'
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'APK upload failed.');
      }
    } finally {
      setUploadingApk(false);
      if (apkInputRef.current) apkInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!user.emailVerified) {
      setFormError('Please verify your email address before publishing apps.');
      return;
    }

    const cleanTitle = title.trim();
    const cleanPkg = packageName.trim();
    const cleanVer = version.trim();
    const parsedCode = Math.max(1, parseInt(versionCode, 10) || 1);
    const cleanDev = (developerName.trim() || user.displayName || user.email?.split('@')[0] || 'Developer').slice(0, 80);
    const cleanShort = shortDescription.trim();
    const cleanFull = fullDescription.trim();
    const cleanWhatsNew = whatsNew.trim().slice(0, 1500);

    if (cleanTitle.length < 2 || cleanTitle.length > 80) {
      setFormError('App title must be between 2 and 80 characters.');
      return;
    }
    if (!PACKAGE_REGEX.test(cleanPkg) || cleanPkg.length < 2 || cleanPkg.length > 120) {
      setFormError('Package name must be 2–120 characters (letters, numbers, spaces, dots, hyphens, or underscores).');
      return;
    }
    if (!VERSION_REGEX.test(cleanVer) || cleanVer.length > 32) {
      setFormError('Version must contain only numbers, letters, dots, hyphens, or plus signs.');
      return;
    }
    if (cleanShort.length < 10 || cleanShort.length > 160) {
      setFormError('Short description must be between 10 and 160 characters.');
      return;
    }
    if (cleanFull.length < 20 || cleanFull.length > 4000) {
      setFormError('Full description must be between 20 and 4000 characters.');
      return;
    }

    const cleanApkUrl = apkUrl.trim();
    const cleanIconUrl = normalizeImageUrl(iconUrl);
    const cleanScreenshots = screenshots.slice(0, 8).map(normalizeImageUrl).filter(Boolean);
    if (cleanApkUrl && !/^https:\/\/.+/i.test(cleanApkUrl) && !cleanApkUrl.startsWith('/')) {
      setFormError('APK Download URL must start with https:// (for example a GitHub Releases link).');
      return;
    }
    if (isStaticHosting() && !cleanApkUrl) {
      setFormError('Please paste your direct GitHub Releases .apk HTTPS download URL.');
      return;
    }
    if (cleanIconUrl && !/^https:\/\/.+/i.test(cleanIconUrl) && !cleanIconUrl.startsWith('/')) {
      setFormError('Icon URL must start with https://');
      return;
    }

    const fallbackIcon = new URL('./icon.svg', window.location.href).href;
    const resolvedApkUrl =
      cleanApkUrl || `/api/apk-package/${encodeURIComponent(cleanPkg)}/${encodeURIComponent(cleanVer)}?title=${encodeURIComponent(cleanTitle)}`;
    const resolvedSizeBytes = apkSizeBytes > 0 ? apkSizeBytes : 1024;
    const resolvedSizeLabel = apkSizeLabel.trim() || formatBytes(resolvedSizeBytes);
    const resolvedIconUrl = cleanIconUrl || fallbackIcon;

    setSubmitting(true);
    try {
      if (editingAppId) {
        const path = `apps/${editingAppId}`;
        await updateDoc(doc(db, 'apps', editingAppId), {
          title: cleanTitle,
          packageName: cleanPkg,
          version: cleanVer,
          versionCode: parsedCode,
          category,
          shortDescription: cleanShort,
          fullDescription: cleanFull,
          whatsNew: cleanWhatsNew,
          developerName: cleanDev,
          iconUrl: resolvedIconUrl,
          screenshots: cleanScreenshots,
          apkUrl: resolvedApkUrl,
          apkSizeBytes: resolvedSizeBytes,
          apkSizeLabel: resolvedSizeLabel,
          sha256: sha256.slice(0, 64),
          minAndroid: minAndroid.trim().slice(0, 24) || 'Android 9.0+',
          license: license.trim().slice(0, 40) || 'Proprietary',
          featured,
          published,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
        setFormSuccess(`Updated ${cleanTitle} to v${cleanVer}.`);
      } else {
        const newRef = doc(collection(db, 'apps'));
        const path = `apps/${newRef.id}`;
        await setDoc(newRef, {
          title: cleanTitle,
          packageName: cleanPkg,
          version: cleanVer,
          versionCode: parsedCode,
          category,
          shortDescription: cleanShort,
          fullDescription: cleanFull,
          whatsNew: cleanWhatsNew,
          developerId: user.uid,
          developerName: cleanDev,
          iconUrl: resolvedIconUrl,
          screenshots: cleanScreenshots,
          apkUrl: resolvedApkUrl,
          apkSizeBytes: resolvedSizeBytes,
          apkSizeLabel: resolvedSizeLabel,
          sha256: sha256.slice(0, 64),
          minAndroid: minAndroid.trim().slice(0, 24) || 'Android 9.0+',
          license: license.trim().slice(0, 40) || 'Proprietary',
          downloadCount: 0,
          ratingAvg: 0,
          ratingCount: 0,
          featured,
          published,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
        setFormSuccess(`Published ${cleanTitle} (v${cleanVer}) to apklong.`);
      }
      resetForm();
      await onAppSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save app listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePublish = async (app: AppListing) => {
    if (!isAdminUser(user)) return;
    const nextPublished = app.published === false;
    const path = `apps/${app.id}`;
    setFormError('');
    setFormSuccess('');
    try {
      await updateDoc(doc(db, 'apps', app.id), {
        published: nextPublished,
        updatedAt: serverTimestamp(),
      });
      if (editingAppId === app.id) {
        setPublished(nextPublished);
      }
      setFormSuccess(
        nextPublished
          ? `${app.title} is now live on the website.`
          : `${app.title} is now unpublished (hidden from visitors).`
      );
      await onAppSaved();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteApp = async (app: AppListing) => {
    if (!isAdminUser(user)) return;
    const path = `apps/${app.id}`;
    try {
      await deleteDoc(doc(db, 'apps', app.id));
      if (editingAppId === app.id) resetForm();
      await onAppSaved();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 md:px-6 pt-6 pb-28 md:pb-16 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Only admin apps appear in the store. Upload APKs, screenshots, and push updates here.
          </p>
        </div>
        {editingAppId && (
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
            Cancel editing
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 min-w-0 rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 md:p-7 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {editingAppId ? 'Update release' : 'Publish new app'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate max-w-full">
              {user.email}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                App Title *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nova Scanner"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Package Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="Calculator"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Version *
              </label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0.2"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Version Code
              </label>
              <input
                type="number"
                min={1}
                value={versionCode}
                onChange={(e) => setVersionCode(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AppCategory)}
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              >
                {APP_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Developer / Studio Name
              </label>
              <input
                type="text"
                minLength={2}
                maxLength={80}
                value={developerName}
                onChange={(e) => setDeveloperName(e.target.value)}
                placeholder="OpenCraft Mobile"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Minimum Android
              </label>
              <input
                type="text"
                maxLength={24}
                value={minAndroid}
                onChange={(e) => setMinAndroid(e.target.value)}
                placeholder="Android 9.0+"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                License
              </label>
              <input
                type="text"
                maxLength={40}
                value={license}
                onChange={(e) => setLicense(e.target.value)}
                placeholder="MIT, GPL-3.0, Apache-2.0"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Short Description * (10–160 characters)
            </label>
            <input
              type="text"
              required
              minLength={10}
              maxLength={160}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Fast offline document scanner with automatic edge detection and clean PDF export."
              className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Full Description *
            </label>
            <textarea
              required
              rows={4}
              minLength={20}
              maxLength={4000}
              value={fullDescription}
              onChange={(e) => setFullDescription(e.target.value)}
              placeholder="Describe key features, privacy guarantees, supported hardware, and offline capabilities..."
              className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              What's New (Changelog)
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={whatsNew}
              onChange={(e) => setWhatsNew(e.target.value)}
              placeholder="• Initial public release"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          {/* Media & APK Uploads */}
          <div className="pt-2 space-y-4">
            {/* App Icon */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0E1319] border border-slate-200/80 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {iconUrl ? (
                  <img
                    src={normalizeImageUrl(iconUrl)}
                    alt="App icon preview"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-6 h-6" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    App Icon (PNG / JPG / WebP or URL)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Recommended 512×512 square image.
                  </p>
                </div>
                <input
                  ref={iconInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleIconPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => iconInputRef.current?.click()}
                  disabled={uploadingIcon}
                  className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  {uploadingIcon ? 'Uploading...' : iconUrl ? 'Replace file' : 'Upload file'}
                </button>
              </div>
              <input
                type="url"
                value={iconUrl}
                onChange={(e) => setIconUrl(e.target.value)}
                placeholder="Or paste direct HTTPS icon URL (https://...)"
                className="w-full min-w-0 h-9 px-3 rounded-lg bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
              {iconNotice && (
                <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                  {iconNotice}
                </p>
              )}
            </div>

            {/* Screenshots */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0E1319] border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Screenshots ({screenshots.length}/8)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload files or paste HTTPS screenshot URLs.
                  </p>
                </div>
                <input
                  ref={shotsInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotsPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => shotsInputRef.current?.click()}
                  disabled={uploadingShots || screenshots.length >= 8}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{uploadingShots ? 'Uploading...' : 'Add files'}</span>
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                <textarea
                  rows={2}
                  value={screenshotUrlDraft}
                  onChange={(e) => setScreenshotUrlDraft(e.target.value)}
                  placeholder="Paste up to 8 GitHub or HTTPS image URLs (one per line)"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleAddScreenshotUrl}
                  disabled={screenshots.length >= 8 || !screenshotUrlDraft.trim()}
                  className="h-9 sm:h-auto px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Add URL
                </button>
              </div>
              {shotsNotice && (
                <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                  {shotsNotice}
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                {Array.from({ length: 8 }, (_, idx) => {
                  const url = screenshots[idx];
                  if (url) {
                    return (
                      <div key={`${url}-${idx}`} className="relative aspect-[9/16] max-h-36 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#131920]">
                        <img
                          src={normalizeImageUrl(url)}
                          alt={`Screenshot ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white">
                          {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove screenshot ${idx + 1}`}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`slot-${idx}`}
                      className="aspect-[9/16] max-h-36 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-[11px] text-slate-400"
                    >
                      <span>Image {idx + 1}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* APK Binary Upload or GitHub Releases URL */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0E1319] border border-dashed border-slate-300 dark:border-slate-700">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <FileArchive className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {apkFileName || 'Android Package (.apk)'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {apkSizeLabel
                      ? `${apkSizeLabel} · SHA-256 ${sha256 ? 'verified' : 'pending'}`
                      : 'Choose .apk to inspect SHA-256 locally, or paste a GitHub Releases URL.'}
                  </p>
                </div>
                <input
                  ref={apkInputRef}
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={handleApkPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => apkInputRef.current?.click()}
                  disabled={uploadingApk}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingApk ? `${apkProgress}%` : apkFileName ? 'Replace .apk' : 'Choose .apk'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="url"
                  value={apkUrl}
                  onChange={(e) => setApkUrl(e.target.value)}
                  placeholder="https://github.com/user/repo/releases/download/v1.0/app.apk"
                  className="sm:col-span-2 min-w-0 h-9 px-3 rounded-lg bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
                <input
                  type="text"
                  value={apkSizeLabel}
                  onChange={(e) => setApkSizeLabel(e.target.value)}
                  placeholder="Size (e.g. 24 MB)"
                  className="min-w-0 h-9 px-3 rounded-lg bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
              {uploadingApk && (
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${apkProgress}%` }} />
                </div>
              )}
              {sha256 && (
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  SHA-256: {sha256}
                </p>
              )}
              {apkNotice && (
                <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                  {apkNotice}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Visible on public store (uncheck to keep hidden / unpublished)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Feature this app on the store showcase</span>
            </label>
          </div>

          {formError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{formError}</p>
          )}
          {formSuccess && (
            <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              {formSuccess}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="h-11 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingApk || uploadingIcon || uploadingShots}
              className="h-11 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 text-white text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Saving...' : editingAppId ? 'Save update' : 'Publish app'}
            </button>
          </div>
        </form>

        {/* Manage Apps Sidebar */}
        <aside className="min-w-0 rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-5 h-fit">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Manage apps ({myApps.length})
            </h2>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {myApps.filter((a) => a.published !== false).length} live ·{' '}
              {myApps.filter((a) => a.published === false).length} hidden
            </span>
          </div>
          {myApps.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Apps you publish from this account will appear here so you can upload new versions, hide/unpublish them, or remove old builds.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {myApps.map((app) => {
                const isHidden = app.published === false;
                return (
                  <div key={app.id} className="py-3 first:pt-0 last:pb-0 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenApp(app)}
                      className={`flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer ${
                        isHidden ? 'opacity-65' : ''
                      }`}
                    >
                      <AppIcon app={app} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {app.title}
                          </p>
                          {isHidden && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300">
                              Hidden
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          v{app.version} · {app.apkSizeLabel}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(app)}
                        title={isHidden ? 'Publish (show on store)' : 'Unpublish (hide from store)'}
                        aria-label={isHidden ? `Publish ${app.title}` : `Unpublish ${app.title}`}
                        className={`p-2 rounded-lg cursor-pointer ${
                          isHidden
                            ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                            : 'text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => loadForEdit(app)}
                        aria-label={`Edit ${app.title}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteApp(app)}
                        aria-label={`Delete ${app.title}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
