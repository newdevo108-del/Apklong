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

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return num.toLocaleString();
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
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data as UploadedApkMeta);
        } else {
          reject(new Error(data.error || 'Failed to upload APK file.'));
        }
      } catch {
        reject(new Error('Unexpected response while uploading APK.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading APK.'));
    xhr.send(formData);
  });
}

export async function uploadImageFile(file: File): Promise<UploadedImageMeta> {
  const formData = new FormData();
  formData.append('image', file);

  const response = await fetch('/api/upload/image', {
    method: 'POST',
    body: formData,
  });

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

export async function fetchServerDownloads(): Promise<Record<string, number>> {
  try {
    const res = await fetch('/api/downloads');
    if (!res.ok) return {};
    return (await res.json()) as Record<string, number>;
  } catch {
    return {};
  }
}

export async function recordServerDownload(appId: string): Promise<number | null> {
  try {
    const res = await fetch(`/api/downloads/${encodeURIComponent(appId)}`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.count === 'number' ? data.count : null;
  } catch {
    return null;
  }
}
