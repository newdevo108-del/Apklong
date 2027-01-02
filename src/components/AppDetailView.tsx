import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  ImagePlus,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { isAdminUser } from '../lib/admin';
import { db, handleFirestoreError } from '../lib/firebase';
import { downloadApkWithProgress, formatBytes, formatCount, normalizeImageUrl } from '../lib/storage';
import { INITIAL_REVIEWS } from '../data/catalog';
import { OperationType, type AppListing, type AppReview } from '../types';
import { AppIcon } from './AppIcon';

interface AppDetailViewProps {
  app: AppListing;
  downloads: number;
  onDownloadComplete: (appId: string) => void;
  onBack: () => void;
  user: User | null;
  onRequestAuth: () => void;
  onEditApp?: (app: AppListing) => void;
  onTogglePublish?: (app: AppListing) => Promise<void>;
}

export function AppDetailView({
  app,
  downloads,
  onDownloadComplete,
  onBack,
  user,
  onRequestAuth,
  onEditApp,
  onTogglePublish,
}: AppDetailViewProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'done' | 'error'>('idle');
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [downloadError, setDownloadError] = useState('');
  const [copiedSha, setCopiedSha] = useState(false);

  const [reviews, setReviews] = useState<AppReview[]>(INITIAL_REVIEWS[app.id] || []);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [failedShots, setFailedShots] = useState<Record<number, boolean>>({});
  const isAdmin = isAdminUser(user);
  const normalizedScreenshots = (app.screenshots || []).slice(0, 8).map(normalizeImageUrl).filter(Boolean);

  const openLightbox = (idx: number) => {
    setLightboxIndex(idx);
    if (typeof window !== 'undefined' && !window.history.state?.lightbox) {
      const current = (window.history.state || {}) as Record<string, unknown>;
      const depth = typeof current.depth === 'number' ? current.depth + 1 : 1;
      window.history.pushState(
        { ...current, apklong: true, depth, lightbox: true },
        '',
        window.location.href
      );
    }
  };

  const closeLightbox = () => {
    if (typeof window !== 'undefined' && window.history.state?.lightbox) {
      window.history.back();
      return;
    }
    setLightboxIndex(null);
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setDownloadState('idle');
    setDownloadProgress(0);
    setDownloadError('');
    setLightboxIndex(null);
    setFailedShots({});
  }, [app.id]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handlePop = (event: PopStateEvent) => {
      if (!event.state?.lightbox) {
        setLightboxIndex(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeLightbox();
      }
    };
    window.addEventListener('popstate', handlePop);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePop);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lightboxIndex]);

  useEffect(() => {
    let active = true;
    const baseReviews = INITIAL_REVIEWS[app.id] || [];
    setReviews(baseReviews);

    if (app.source !== 'firestore') {
      return;
    }

    async function loadReviews() {
      setLoadingReviews(true);
      const path = `apps/${app.id}/reviews`;
      try {
        const q = query(
          collection(db, path),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const snap = await getDocs(q);
        if (!active) return;
        const liveReviews: AppReview[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            appId: String(data.appId || app.id),
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || 'Developer'),
            rating: Number(data.rating || 5),
            comment: String(data.comment || ''),
            createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now(),
            source: 'firestore',
          };
        });
        setReviews([...liveReviews, ...baseReviews]);
      } catch (err) {
        if (err instanceof Error && err.message.includes('permissions')) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      } finally {
        if (active) setLoadingReviews(false);
      }
    }

    loadReviews();
    return () => {
      active = false;
    };
  }, [app.id, app.source]);

  const handleDownload = async () => {
    if (downloadState === 'downloading') return;
    setDownloadState('downloading');
    setDownloadProgress(4);
    setLoadedBytes(0);
    setTotalBytes(0);
    setDownloadError('');

    const safeName = (app.packageName || app.title || 'app').replace(/[^a-zA-Z0-9._-]+/g, '-');
    const fileName = `${safeName}-v${app.version}.apk`;
    try {
      await downloadApkWithProgress(app.apkUrl, fileName, (pct, loaded, total) => {
        setDownloadProgress(pct);
        setLoadedBytes(loaded);
        setTotalBytes(total);
      });
      setDownloadState('done');
      onDownloadComplete(app.id);
    } catch (err) {
      setDownloadState('error');
      setDownloadError(err instanceof Error ? err.message : 'Unable to download APK.');
    }
  };

  const handleCopySha = async () => {
    if (!app.sha256) return;
    try {
      await navigator.clipboard.writeText(app.sha256);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const scrollCarousel = (dir: -1 | 1) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 360, behavior: 'smooth' });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');

    if (!user) {
      onRequestAuth();
      return;
    }

    const trimmed = newComment.trim();
    if (trimmed.length < 4 || trimmed.length > 800) {
      setReviewError('Please write between 4 and 800 characters.');
      return;
    }

    if (app.source !== 'firestore') {
      const localRev: AppReview = {
        id: `local-${Date.now()}`,
        appId: app.id,
        authorId: user.uid,
        authorName: user.displayName || user.email?.split('@')[0] || 'User',
        rating: newRating,
        comment: trimmed,
        createdAtMs: Date.now(),
        source: 'catalog',
      };
      setReviews((prev) => [localRev, ...prev]);
      setNewComment('');
      setReviewSuccess('Review posted for this preview catalog entry.');
      return;
    }

    if (!user.emailVerified) {
      setReviewError('Please verify your email address before posting a review.');
      return;
    }

    setSubmittingReview(true);
    const path = `apps/${app.id}/reviews`;
    try {
      const authorName = (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 60);
      const docRef = await addDoc(collection(db, path), {
        appId: app.id,
        authorId: user.uid,
        authorName,
        rating: newRating,
        comment: trimmed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReviews((prev) => [
        {
          id: docRef.id,
          appId: app.id,
          authorId: user.uid,
          authorName,
          rating: newRating,
          comment: trimmed,
          createdAtMs: Date.now(),
          source: 'firestore',
        },
        ...prev,
      ]);
      setNewComment('');
      setReviewSuccess('Thanks! Your review has been published.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (review: AppReview) => {
    if (!user || (review.authorId !== user.uid && !isAdminUser(user))) return;
    if (review.source !== 'firestore') {
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      return;
    }
    const path = `apps/${app.id}/reviews/${review.id}`;
    try {
      await deleteDoc(doc(db, 'apps', app.id, 'reviews', review.id));
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const computedRating =
    reviews.length > 0 && app.source === 'firestore'
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : app.ratingAvg;
  const computedRatingCount =
    app.source === 'firestore' ? reviews.length : Math.max(app.ratingCount, reviews.length);

  return (
    <div className="max-w-[1120px] mx-auto px-4 md:px-6 pt-5 pb-28 md:pb-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors mb-6 cursor-pointer min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to store</span>
      </button>

      {isAdmin && app.published === false && (
        <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-200">
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>This app is currently unpublished and hidden from visitors.</span>
          </div>
          {onTogglePublish && (
            <button
              type="button"
              onClick={() => onTogglePublish(app)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Publish app</span>
            </button>
          )}
        </div>
      )}

      {/* Primary Hero Module */}
      <section className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-5 md:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5 md:gap-7">
          <AppIcon app={app} size="xl" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{app.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">v{app.version}</span>
              {app.updatedLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{app.updatedLabel}</span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 text-2xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {app.title}
            </h1>
            <p className="mt-1 text-sm md:text-base font-medium text-emerald-700 dark:text-emerald-400">
              {app.developerName}
            </p>
            <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400 break-all">
              {app.packageName}
            </p>

            {/* Primary Download Action & Live Progress */}
            <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloadState === 'downloading'}
                className={`relative overflow-hidden inline-flex items-center justify-center gap-2.5 h-12 px-7 rounded-xl font-semibold text-sm transition-colors cursor-pointer sm:min-w-[220px] ${
                  downloadState === 'done'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 text-white'
                } disabled:cursor-wait`}
              >
                {downloadState === 'downloading' ? (
                  <>
                    <span className="tabular-nums">Downloading {downloadProgress}%</span>
                  </>
                ) : downloadState === 'done' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Downloaded APK</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download APK · {app.apkSizeLabel}</span>
                  </>
                )}
              </button>

              {downloadState === 'done' && (
                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  Saved to your device. Tap the .apk file to install.
                </span>
              )}

              {isAdmin && onTogglePublish && app.published !== false && (
                <button
                  type="button"
                  onClick={() => onTogglePublish(app)}
                  className="inline-flex items-center justify-center gap-1.5 h-12 px-4 rounded-xl border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 text-xs font-medium cursor-pointer shrink-0"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>Unpublish</span>
                </button>
              )}
            </div>

            {downloadState === 'downloading' && (
              <div className="mt-3 max-w-md">
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${downloadProgress}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                  {formatBytes(loadedBytes)}
                  {totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : ''}
                </p>
              </div>
            )}

            {downloadError && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{downloadError}</p>
            )}
          </div>
        </div>

        {/* Clean Tabular Metrics Row */}
        <div className="mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-5 tabular-nums">
          <div>
            <div className="flex items-center gap-1.5 text-lg font-bold text-slate-900 dark:text-white">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span>{computedRatingCount > 0 ? computedRating.toFixed(1) : '—'}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {formatCount(computedRatingCount)} reviews
            </p>
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {formatCount(downloads)}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Downloads</p>
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mono">
              {app.apkSizeLabel}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Package size</p>
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {app.minAndroid}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Compatibility</p>
          </div>
        </div>
      </section>

      {/* Horizontal Swipeable Screenshot Gallery (up to 8 images) */}
      {(normalizedScreenshots.length > 0 || isAdmin) && (
        <section className="mt-8">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Screenshots
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {normalizedScreenshots.length}/8
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && onEditApp && normalizedScreenshots.length < 8 && (
                <button
                  type="button"
                  onClick={() => onEditApp(app)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer shrink-0"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{normalizedScreenshots.length === 0 ? 'Add 8 images' : 'Add more'}</span>
                </button>
              )}
              {normalizedScreenshots.length > 1 && (
                <div className="hidden md:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollCarousel(-1)}
                    aria-label="Scroll screenshots left"
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollCarousel(1)}
                    aria-label="Scroll screenshots right"
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {normalizedScreenshots.length > 0 ? (
            <div
              ref={carouselRef}
              className="flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2"
            >
              {normalizedScreenshots.map((src, idx) => (
                <button
                  key={`${src}-${idx}`}
                  type="button"
                  onClick={() => openLightbox(idx)}
                  aria-label={`View screenshot ${idx + 1} of ${normalizedScreenshots.length}`}
                  className="snap-start shrink-0 h-56 sm:h-68 md:h-76 min-w-[140px] max-w-[88vw] rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 transition-colors cursor-zoom-in flex items-center justify-center"
                >
                  {failedShots[idx] ? (
                    <div className="px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Image {idx + 1} failed to load
                    </div>
                  ) : (
                    <img
                      src={src}
                      alt={`${app.title} screenshot ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() => setFailedShots((prev) => ({ ...prev, [idx]: true }))}
                      className="h-full w-auto max-w-full object-contain"
                    />
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 8 }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onEditApp?.(app)}
                  className="aspect-[9/16] max-h-48 w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131920] hover:border-emerald-500 dark:hover:border-emerald-500 flex flex-col items-center justify-center gap-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-5 h-5" />
                  <span className="text-xs font-medium">Image {idx + 1}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Lightbox Viewer */}
      {lightboxIndex !== null && normalizedScreenshots[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot preview"
          onClick={closeLightbox}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              closeLightbox();
            }}
            aria-label="Close preview"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="absolute top-5 left-1/2 -translate-x-1/2 text-xs font-mono text-white/80 tabular-nums">
            {lightboxIndex + 1} / {normalizedScreenshots.length}
          </span>
          {normalizedScreenshots.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex - 1 + normalizedScreenshots.length) % normalizedScreenshots.length);
                }}
                aria-label="Previous screenshot"
                className="absolute left-3 md:left-6 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex + 1) % normalizedScreenshots.length);
                }}
                aria-label="Next screenshot"
                className="absolute right-3 md:right-6 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
          <img
            src={normalizedScreenshots[lightboxIndex]}
            alt={`${app.title} screenshot ${lightboxIndex + 1}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Two-column Details + Technical Metadata */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              About this app
            </h2>
            <p className="mt-3 text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line max-w-[70ch]">
              {app.fullDescription}
            </p>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                What's new
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                v{app.version} ({app.versionCode})
              </span>
            </div>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {app.whatsNew || 'Performance improvements and stability updates.'}
            </p>
          </section>

          {/* Ratings & Reviews */}
          <section className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Ratings and reviews
            </h2>

            <form onSubmit={handleSubmitReview} className="mt-4 pb-6 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400 mr-1">
                  Your rating
                </span>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setNewRating(star)}
                    aria-label={`Rate ${star} stars`}
                    className="p-1 cursor-pointer"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= newRating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                rows={3}
                maxLength={800}
                placeholder={user ? 'Share what worked well or what could improve...' : 'Sign in to leave a review...'}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
              {reviewError && (
                <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{reviewError}</p>
              )}
              {reviewSuccess && (
                <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{reviewSuccess}</p>
              )}
              <div className="mt-3 flex justify-end">
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                >
                  {user ? (submittingReview ? 'Posting...' : 'Post review') : 'Sign in to review'}
                </button>
              </div>
            </form>

            <div className="mt-5 space-y-5">
              {loadingReviews && (
                <p className="text-sm text-slate-500 dark:text-slate-400">Loading reviews...</p>
              )}
              {!loadingReviews && reviews.length === 0 && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No reviews yet. Be the first to rate this release.
                </p>
              )}
              {reviews.map((review) => (
                <article
                  key={review.id}
                  className="pb-5 last:pb-0 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {review.authorName}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= review.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300 dark:text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {new Date(review.createdAtMs).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    {user && (review.authorId === user.uid || isAdminUser(user)) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(review)}
                        aria-label="Delete review"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {review.comment}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>

        {/* Technical Package Metadata Sidebar */}
        <aside className="space-y-4">
          <section className="rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              Package details
            </h2>
            <dl className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <Smartphone className="w-3.5 h-3.5" />
                  Android
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{app.minAndroid}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <HardDrive className="w-3.5 h-3.5" />
                  Size
                </dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {app.apkSizeLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  License
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{app.license}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <ExternalLink className="w-3.5 h-3.5" />
                  Version code
                </dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {app.versionCode}
                </dd>
              </div>
            </dl>

            {app.sha256 && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    SHA-256 Checksum
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySha}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedSha ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedSha ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0E1319] p-2.5 rounded-lg break-all border border-slate-200/70 dark:border-slate-800">
                  {app.sha256}
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
