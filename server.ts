import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import JSZip from 'jszip';
import multer from 'multer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = fs.existsSync(path.join(__dirname, 'index.html'))
  ? __dirname
  : fs.existsSync(path.join(__dirname, '..', 'index.html'))
    ? path.resolve(__dirname, '..')
    : process.cwd();

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const APKS_DIR = path.join(UPLOADS_DIR, 'apks');
const IMAGES_DIR = path.join(UPLOADS_DIR, 'images');
const DOWNLOADS_FILE = path.join(UPLOADS_DIR, 'downloads.json');

fs.mkdirSync(APKS_DIR, { recursive: true });
fs.mkdirSync(IMAGES_DIR, { recursive: true });

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function isSafeFilename(name: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name) && !name.includes('..');
}

function readDownloadCounts(): Record<string, number> {
  try {
    if (!fs.existsSync(DOWNLOADS_FILE)) return {};
    const raw = fs.readFileSync(DOWNLOADS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDownloadCounts(counts: Record<string, number>): void {
  fs.writeFileSync(DOWNLOADS_FILE, JSON.stringify(counts, null, 2), 'utf8');
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

const apkStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, APKS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.apk') {
      cb(new Error('Only .apk files are permitted.'), '');
      return;
    }
    cb(null, `${crypto.randomUUID()}.apk`);
  },
});

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, IMAGES_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = new Set(['.png', '.jpg', '.jpeg', '.webp']);
    if (!allowed.has(ext)) {
      cb(new Error('Only PNG, JPG, JPEG, or WebP images are permitted.'), '');
      return;
    }
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploadApk = multer({
  storage: apkStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'apklong' });
});

app.get('/api/downloads', (_req, res) => {
  res.json(readDownloadCounts());
});

app.post('/api/downloads/:appId', (req, res) => {
  const appId = String(req.params.appId || '');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(appId)) {
    res.status(400).json({ error: 'Invalid app identifier.' });
    return;
  }
  const counts = readDownloadCounts();
  counts[appId] = (counts[appId] || 0) + 1;
  writeDownloadCounts(counts);
  res.json({ appId, count: counts[appId] });
});

app.post('/api/upload/apk', (req, res) => {
  uploadApk.single('apk')(req, res, async (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'APK upload failed.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No .apk file received.' });
      return;
    }
    try {
      const sha256 = await computeFileSha256(req.file.path);
      const sizeBytes = req.file.size;
      res.status(201).json({
        url: `/api/files/apks/${req.file.filename}`,
        fileName: req.file.filename,
        originalName: path.basename(req.file.originalname),
        sizeBytes,
        sizeLabel: formatBytes(sizeBytes),
        sha256,
      });
    } catch {
      res.status(500).json({ error: 'Failed to inspect uploaded APK.' });
    }
  });
});

app.post('/api/upload/image', (req, res) => {
  uploadImage.single('image')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Image upload failed.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image file received.' });
      return;
    }
    res.status(201).json({
      url: `/api/files/images/${req.file.filename}`,
      fileName: req.file.filename,
      sizeBytes: req.file.size,
      sizeLabel: formatBytes(req.file.size),
    });
  });
});

app.get('/api/files/apks/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!isSafeFilename(filename) || !filename.endsWith('.apk')) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const filePath = path.resolve(APKS_DIR, filename);
  if (!filePath.startsWith(APKS_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'APK file not found.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const downloadName = typeof req.query.name === 'string' && /^[a-zA-Z0-9._-]{1,120}\.apk$/.test(req.query.name)
    ? req.query.name
    : filename;

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Accept-Ranges', 'bytes');
  fs.createReadStream(filePath).pipe(res);
});

app.get('/api/files/images/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!isSafeFilename(filename)) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  if (!mimeMap[ext]) {
    res.status(400).json({ error: 'Unsupported image format.' });
    return;
  }
  const filePath = path.resolve(IMAGES_DIR, filename);
  if (!filePath.startsWith(IMAGES_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('Content-Type', mimeMap[ext]);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(filePath).pipe(res);
});

// Serves a valid ZIP-formatted reference APK bundle for catalog apps
app.get('/api/apk-package/:packageName/:version', async (req, res) => {
  const pkg = String(req.params.packageName || '');
  const version = String(req.params.version || '');
  const title = typeof req.query.title === 'string' ? req.query.title.slice(0, 80) : pkg;
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(pkg) || !/^[0-9A-Za-z.\-+]{1,32}$/.test(version)) {
    res.status(400).json({ error: 'Invalid package identifier or version.' });
    return;
  }

  try {
    const zip = new JSZip();
    const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}"
    android:versionName="${version}">
    <application android:label="${title.replace(/"/g, '&quot;')}" />
</manifest>
`;
    const releaseMeta = JSON.stringify(
      {
        title,
        packageName: pkg,
        version,
        distribution: 'apklong Reference Build',
        note: 'This archive is a sample apklong release bundle generated because no signed binary was uploaded yet.',
      },
      null,
      2
    );
    zip.file('AndroidManifest.xml', manifestXml);
    zip.file('META-INF/MANIFEST.MF', `Manifest-Version: 1.0\nCreated-By: apklong Packager\nPackage: ${pkg}\nVersion: ${version}\n`);
    zip.file('assets/apklong-release.json', releaseMeta);
    zip.file(
      'assets/README.txt',
      `${title} (v${version})\nPackage: ${pkg}\n\nDownloaded from apklong.\nReplace this sample bundle by uploading a signed .apk through the Admin Console.\n`
    );

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const safeName = `${pkg.replace(/[^a-zA-Z0-9._-]/g, '_')}-v${version.replace(/[^0-9A-Za-z._-]/g, '_')}.apk`;

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-APK-SHA256', sha256);
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'Unable to package APK bundle.' });
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 injects @vite/client with transport.connect() even when hmr/ws are false;
    // disable the client socket bootstrap in middleware mode to avoid failing WS errors.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */'
          )
          .replace(
            'setupForwardConsoleHandler(transport, forwardConsole);',
            '/* Console WS forwarding disabled in middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    const assetsDir = path.join(distDir, 'src', 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use('/src/assets', express.static(assetsDir));
    }
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`apklong server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
