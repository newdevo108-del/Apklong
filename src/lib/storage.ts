export interface UploadedApkMeta {
  url: string;
  fileName: string;
  originalName: string;
  sizeBytes: number;
  sizeLabel: string;
  sha256: string;
}

export interface UploadedImageMeta {
  url: string;
  fileName: string;
  sizeBytes: number;
  sizeLabel: string;
}

const LOCAL_DOWNLOADS_KEY = 'apklong_downloads';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Converts GitHub web viewer URLs (`github.com/user/repo/blob/branch/path`)
 * into direct image URLs (`raw.githubusercontent.com/user/repo/branch/path`)
 * so icons and screenshots render in <img> tags instead of failing on HTML pages.
 */
export function normalizeImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  const ghBlobMatch = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^?#]+)(?:[?#].*)?$/i
  );
  if (ghBlobMatch) {
    const [, owner, repo, filePath] = ghBlobMatch;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${filePath}`;
  }
  const ghRawMatch = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/([^?#]+)(?:[?#].*)?$/i
  );
  if (ghRawMatch) {
    const [, owner, repo, filePath] = ghRawMatch;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${filePath}`;
  }
  return trimmed;
}

export function formatCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return num.toLocaleString();
}

export async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return '';
  }
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isStaticHosting(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname.endsWith('.github.io')) return true;
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') return true;
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return Boolean(win.Capacitor?.isNativePlatform?.());
}

export function uploadApkFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedApkMeta> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('apk', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload/apk');

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.onload = () => {
      if (xhr.status === 404 || xhr.status === 405) {
        reject(new Error('STATIC_HOST'));
        return;
      }
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as UploadedApkMeta);
        } else {
          reject(new Error(data.error || 'Failed to upload APK file.'));
        }
      } catch {
        reject(new Error('STATIC_HOST'));
      }
    };

    xhr.onerror = () => reject(new Error('STATIC_HOST'));
    xhr.send(formData);
  });
}

export async function uploadImageFile(file: File): Promise<UploadedImageMeta> {
  const formData = new FormData();
  formData.append('image', file);

  let response: Response;
  try {
    response = await fetch('/api/upload/image', {
      method: 'POST',
      body: formData,
    });
  } catch {
    throw new Error('STATIC_HOST');
  }

  if (response.status === 404 || response.status === 405) {
    throw new Error('STATIC_HOST');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('STATIC_HOST');
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Failed to upload image.');
  }
  return data as UploadedImageMeta;
}

export async function downloadApkWithProgress(
  url: string,
  suggestedFilename: string,
  onProgress: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<{ sha256?: string; sizeBytes: number }> {
  const isExternal = /^https?:\/\//i.test(url) && !url.startsWith(window.location.origin);

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Download failed. The APK file could not be retrieved.');
    }

    const contentLengthHeader = response.headers.get('Content-Length');
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
    const sha256Header = response.headers.get('X-APK-SHA256') || undefined;

    if (!response.body) {
      const blob = await response.blob();
      triggerBrowserDownload(blob, suggestedFilename);
      onProgress(100, blob.size, blob.size);
      return { sha256: sha256Header, sizeBytes: blob.size };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.length;
        if (totalBytes > 0) {
          onProgress(Math.min(99, Math.round((loadedBytes / totalBytes) * 100)), loadedBytes, totalBytes);
        } else {
          onProgress(50, loadedBytes, loadedBytes);
        }
      }
    }

    const blob = new Blob(chunks as BlobPart[], {
      type: 'application/vnd.android.package-archive',
    });
    triggerBrowserDownload(blob, suggestedFilename);
    onProgress(100, loadedBytes, totalBytes || loadedBytes);
    return { sha256: sha256Header, sizeBytes: loadedBytes };
  } catch (err) {
    // External hosts like GitHub Releases redirect to objects.githubusercontent.com where
    // cross-origin fetch() may be blocked by CORS; fall back to direct browser download.
    if (isExternal) {
      triggerDirectDownload(url, suggestedFilename);
      onProgress(100, 0, 0);
      return { sizeBytes: 0 };
    }
    throw err;
  }
}

function triggerDirectDownload(url: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.target = '_blank';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function readLocalDownloads(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LOCAL_DOWNLOADS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalDownloads(counts: Record<string, number>) {
  try {
    localStorage.setItem(LOCAL_DOWNLOADS_KEY, JSON.stringify(counts));
  } catch {
    // ignore storage errors
  }
}

export async function fetchServerDownloads(): Promise<Record<string, number>> {
  if (isStaticHosting()) {
    return readLocalDownloads();
  }
  try {
    const res = await fetch('/api/downloads');
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return readLocalDownloads();
    }
    return (await res.json()) as Record<string, number>;
  } catch {
    return readLocalDownloads();
  }
}

export async function recordServerDownload(appId: string): Promise<number | null> {
  if (isStaticHosting()) {
    const counts = readLocalDownloads();
    counts[appId] = (counts[appId] || 0) + 1;
    writeLocalDownloads(counts);
    return counts[appId];
  }
  try {
    const res = await fetch(`/api/downloads/${encodeURIComponent(appId)}`, {
      method: 'POST',
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      const counts = readLocalDownloads();
      counts[appId] = (counts[appId] || 0) + 1;
      writeLocalDownloads(counts);
      return counts[appId];
    }
    const data = await res.json();
    return typeof data.count === 'number' ? data.count : null;
  } catch {
    const counts = readLocalDownloads();
    counts[appId] = (counts[appId] || 0) + 1;
    writeLocalDownloads(counts);
    return counts[appId];
  }
}
