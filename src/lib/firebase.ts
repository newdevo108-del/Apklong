import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType, type FirestoreErrorInfo } from '../types';

const app = initializeApp(firebaseConfig);

// Pass firestoreDatabaseId explicitly to target the provisioned Enterprise database.
// Use experimentalAutoDetectLongPolling (default in Firebase v13) with an explicit
// long-polling timeout instead of forcing legacy XHR long polling on every load,
// which can trigger transient WebChannel UNAVAILABLE errors in mobile/iframe previews.
// Pair with persistent local cache (falling back to memory cache when IndexedDB is restricted)
// so transient disconnects do not stall or blank out the store.
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 20,
        },
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
          experimentalLongPollingOptions: {
            timeoutSeconds: 20,
          },
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (
      code === 'unavailable' ||
      (error instanceof Error && error.message.includes('the client is offline'))
    ) {
      return false;
    }
    // Permission denied on nonexistent test/connection doc still confirms server reachability
    return true;
  }
}

type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  nullValue?: null;
};

function decodeRestValue(value?: FirestoreRestValue): unknown {
  if (!value) return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('timestampValue' in value && value.timestampValue) {
    const d = new Date(value.timestampValue);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  if ('arrayValue' in value) {
    return (value.arrayValue?.values || []).map((v) => decodeRestValue(v));
  }
  return undefined;
}

export async function fetchPublicAppsViaRest(maxItems = 100): Promise<Array<{ id: string; data: Record<string, unknown> }> | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents:runQuery`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (firebaseConfig.apiKey) {
    headers['X-Goog-Api-Key'] = firebaseConfig.apiKey;
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'apps' }],
          orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
          limit: maxItems,
        },
      }),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
    }>;
    if (!Array.isArray(rows)) return null;
    const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      const docObj = row.document;
      if (!docObj?.name) continue;
      const parts = docObj.name.split('/');
      const id = parts[parts.length - 1];
      const decoded: Record<string, unknown> = {};
      if (docObj.fields) {
        for (const [k, v] of Object.entries(docObj.fields)) {
          decoded[k] = decodeRestValue(v);
        }
      }
      docs.push({ id, data: decoded });
    }
    return docs;
  } catch {
    return null;
  }
}

export async function signInDeveloperWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInDeveloperWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function registerDeveloperWithEmail(
  email: string,
  password: string,
  displayName: string
) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  await sendEmailVerification(credential.user);
  return credential;
}

export async function signOutDeveloper() {
  return signOut(auth);
}
