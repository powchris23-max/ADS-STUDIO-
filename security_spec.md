# Nexify Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict PII Isolation**: Emails, phone numbers, IP addresses, device labels, and wallet balances live exclusively in `users/{userId}/private/info` and are readable/writable only by `request.auth.uid == userId` (or verified owner admin `powchris23@gmail.com`).
2. **Identity Integrity**: Every created `Post`, `PostComment`, `Order`, `LiveStream`, `LiveMessage`, `Transaction`, and `Follow` must bind its `authorId`/`buyerId`/`hostId`/`senderId`/`payerId`/`followerId` strictly to `request.auth.uid` and require `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `uid`, `authorId`, `createdAt`, `payerId`, and `buyerId` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Strict Payload Boundaries**: Every string has bounded `.size()`, every document creation enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, and every update enforces `affectedKeys().hasOnly(...)` per action.
5. **Relational & Atomic Integrity**: Likes and follows enforce atomic sibling verification (`existsAfter` / `!existsAfter`) when mutating `likesCount` or `followersCount` by `+/- 1`.
6. **Transaction & Settlement Integrity**: Payment transactions always record `ownerSettlementEmail == 'powchris23@gmail.com'` and can only be queried by the payer, recipient, or verified owner admin.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unverified / Unauthenticated Post Create**: `request.auth == null` creating `/posts/p1`.
2. **Author Spoofing**: User A sets `authorId: "user_B"` on `/posts/p2`.
3. **Shadow Field Injection on Profile**: Adding `isAdmin: true` or `shadowRole: "super"` on `/users/uid_A`.
4. **Cross-User PII Snooping**: User A reading `/users/uid_B/private/info`.
5. **Unverified Admin Email Spoof**: User with `email: "powchris23@gmail.com"` and `email_verified: false` reading `/transactions`.
6. **ID Poisoning**: Creating `/posts/../../../evil` or a 500-char document ID.
7. **Timestamp Backdating**: Creating a post with `createdAt` set to a client-chosen past date instead of `request.time`.
8. **Like Count Inflation**: Updating `/posts/p1` `likesCount` by `+9999` instead of `+1` without atomic like doc.
9. **Terminal Order Reopening**: Updating `/orders/o1` once `status == 'completed'`.
10. **Blanket Transaction Scraping**: Non-admin user listing `/transactions` without `payerId == uid` or `recipientId == uid`.
11. **Oversized Caption / Resource Poisoning**: Creating a post with a 10,000-character caption or mediaUrl.
12. **Client-Side Earnings Tampering**: User updating another user's `/users/uid_B/private/info` wallet balance.
