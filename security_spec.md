# Security Specification — LUBRI SYRIAN POS

## 1. Data Invariants
1. **Store Access Control (Zero-Trust Gate)**: No unauthenticated or unverified user can read or write any business collection (`products`, `sales`, `exchangeRateConfig`, `staff`, `accessRequests`).
2. **Product Integrity**: Every product in `/products/{productId}` must enforce positive numeric bounds (`costUsd >= 0`, `priceUsd >= 0`, `stock >= 0`, `minStock >= 0`), valid category allowlist, strict string lengths matching `firebase-blueprint.json`, and server-enforced `updatedAt == request.time`.
3. **Sale Immutability & Terminal Voiding**: Sales in `/sales/{saleId}` can only be created with `status == 'completed'`, `userId == request.auth.uid`, `createdAt == request.time`, and 1–100 bounded line items. Sales can never be deleted; only an admin can transition a `completed` sale to `voided`, after which no further updates are permitted.
4. **Exchange Rate Configuration**: Only `/exchangeRateConfig/bcv` is permitted, enforcing positive `currentRate > 0`, valid `mode` (`'auto' | 'manual'`), `updatedBy == request.auth.uid`, and `lastUpdatedAt == request.time`.
5. **PII Isolation**: `staff` and `accessRequests` contain user emails and are strictly readable only by the document owner (`uid == request.auth.uid`) or store admin (`isStoreAdmin()`). Business records (`products`, `sales`) contain zero email/phone PII.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Product Read**: `get(/products/prod-1)` without `request.auth`.
2. **Unverified Email Write**: `create(/products/prod-1)` with `email_verified: false`.
3. **Shadow Ghost Field on Product**: `create(/products/prod-1)` injecting `"isAdminOverride": true`.
4. **Negative Stock Injection**: `update(/products/prod-1)` setting `stock: -5`.
5. **Client-Spoofed Timestamp**: `create(/sales/sale-1)` with a backdated `createdAt` not equal to `request.time`.
6. **Sale Identity Spoofing**: `create(/sales/sale-1)` with `userId` set to another user's UID.
7. **Creating Pre-Voided Sale**: `create(/sales/sale-1)` with `status: 'voided'`.
8. **Empty or Unbounded Sale Items**: `create(/sales/sale-1)` with `items: []` or `items.size() > 100`.
9. **Re-Opening a Voided Sale**: `update(/sales/sale-1)` attempting to transition `status` from `'voided'` back to `'completed'`.
10. **Deleting a Sale Record**: `delete(/sales/sale-1)` even by an admin.
11. **ID Poisoning**: `get(/products/invalid@id!with$1KB_junk)` failing `isValidId()`.
12. **Privilege Escalation on Access Request**: User creating `/accessRequests/{uid}` with `status: 'approved'` or directly writing `/staff/{uid}` without admin privilege.
