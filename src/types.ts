export type AppCategory = 'Games' | 'Tools' | 'Social' | 'Finance' | 'Productivity';

export const APP_CATEGORIES: AppCategory[] = [
  'Games',
  'Tools',
  'Social',
  'Finance',
  'Productivity',
];

export type ViewTab = 'home' | 'categories' | 'upload' | 'profile';

export interface AppListing {
  id: string;
  title: string;
  packageName: string;
  version: string;
  versionCode: number;
  category: AppCategory;
  shortDescription: string;
  fullDescription: string;
  whatsNew: string;
  developerId: string;
  developerName: string;
  iconUrl: string;
  iconTheme?: {
    bg: string;
    fg: string;
    accent: string;
    glyph: 'shield' | 'compass' | 'message' | 'terminal' | 'camera' | 'music' | 'wallet' | 'flame' | 'grid' | 'cpu';
  };
  screenshots: string[];
  apkUrl: string;
  apkSizeBytes: number;
  apkSizeLabel: string;
  sha256: string;
  minAndroid: string;
  license: string;
  downloadCount: number;
  ratingAvg: number;
  ratingCount: number;
  featured: boolean;
  published?: boolean;
  trending?: boolean;
  updatedLabel?: string;
  source?: 'firestore' | 'catalog';
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AppReview {
  id: string;
  appId: string;
  authorId: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAtMs: number;
  source?: 'firestore' | 'catalog';
}

export interface DeveloperProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'developer';
  organization: string;
  website: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}
