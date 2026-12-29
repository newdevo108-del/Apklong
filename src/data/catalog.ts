import heroBannerImg from '../assets/images/hero_featured_banner_1798570769082.jpg';
import type { AppListing, AppReview } from '../types';

export const HERO_BANNER_IMAGE = heroBannerImg;

// All sample apps removed — store displays only apps published by the admin in Firestore.
export const CATALOG_APPS: AppListing[] = [];

export const INITIAL_REVIEWS: Record<string, AppReview[]> = {};
