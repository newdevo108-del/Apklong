# APKForge Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. An `apps/{appId}` document can only be created by a verified authenticated user whose `request.auth.uid` matches `developerId`.
2. An `apps/{appId}` listing is publicly readable (`get` and `list`) because normal visitors browse and download APKs without logging in, and zero PII is stored in `apps`.
3. Only the owning developer (`resource.data.developerId == request.auth.uid`) can update or delete their app listing. `developerId` and `createdAt` are strictly immutable.
4. Reviews under `apps/{appId}/reviews/{reviewId}` require the parent app document to exist (`exists(...)`), enforce `authorId == request.auth.uid`, validate `rating` in `1..5`, and can only be edited or deleted by their author.
5. Private developer profiles under `users/{userId}` contain email PII and are readable/writable **exclusively** by `request.auth.uid == userId` (never blanket `isSignedIn()` reads).
6. Users cannot self-assign `role: "admin"`; `role` is restricted strictly to `"developer"`.
7. All document IDs are validated against `^[a-zA-Z0-9_\-]+$` with max length 128.
8. Every string field enforces strict `.size()` bounds; `screenshots` array is bounded to max 8 entries with first-element type check.
9. All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoof (App Create):** `developerId: "victim-uid"` when `request.auth.uid == "attacker-uid"`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection (App Create):** Valid app payload plus `isVerified: true`. Expected: `PERMISSION_DENIED` (`hasOnly`).
3. **Immutable Owner Swap (App Update):** Owner attempts to change `developerId`. Expected: `PERMISSION_DENIED`.
4. **Timestamp Forgery (App Create):** `createdAt` set to past client timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
5. **Cross-Developer Delete:** User B attempts to delete User A's app listing. Expected: `PERMISSION_DENIED`.
6. **Privilege Escalation (User Profile):** New user sets `role: "admin"` on `users/{uid}` create. Expected: `PERMISSION_DENIED`.
7. **PII Read Leak:** User B executes `get` on `users/userA`. Expected: `PERMISSION_DENIED`.
8. **Blanket User List Scraping:** Any user executes `list` on `users`. Expected: `PERMISSION_DENIED`.
9. **Orphaned Review:** User posts a review under `apps/nonexistent-app/reviews/r1`. Expected: `PERMISSION_DENIED` (`exists()`).
10. **Rating Out-of-Range:** User submits `rating: 99` or `rating: "five"`. Expected: `PERMISSION_DENIED`.
11. **Array Flood:** Developer submits `screenshots` array with 25 URLs. Expected: `PERMISSION_DENIED`.
12. **ID Poisoning:** Attacker writes to `apps/` with a 1500-char ID or invalid characters (`../admin`). Expected: `PERMISSION_DENIED` (`isValidId`).
