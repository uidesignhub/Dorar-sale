# Security Specification — Dorar Warehouse RBAC

## 1. Data Invariants
1. **Strict Warehouse & Shop Isolation**: Shop Staff (`role == 'shop_staff'`) MUST NEVER read or write `warehouse_*` collections. Warehouse Staff (`role == 'warehouse_staff'`) MUST NEVER read or write `shop_*` collections. Collections, expenses, ledgers, and Total Inventory are Main Admin only.
2. **No Stock Catalog Edits or Stock-In by Staff**: Staff MUST NEVER create `in` (Stock In) or `xfer` entries, MUST NEVER delete entries, and MUST NEVER modify `shop_meta` or `warehouse_meta` (`P`, prices `p`, opening counts `o`, `R`, or `sb`).
3. **Staff Entry Creation & Payment Status Toggle**: Staff may only create `['sale', 'ret', 'loose', 'broken']` entries in their own sheet with `createdBy == request.auth.uid`, and may only update payment status fields (`['payStatus', 'paidAmt', 'payNote', 'updatedAt']`) on existing `sale` entries in their own sheet.
4. **Verified Identity & Zero Self-Escalation**: All operations require `request.auth != null && request.auth.token.email_verified == true`. Non-admins cannot create, update, delete, or list `staff_access` documents.
5. **Temporal & Structural Integrity**: All documents require strict `hasAll`/`hasOnly` keys, `createdAt == request.time`, immutable `createdAt`/`createdBy` on update, bounded strings/arrays, and valid ID formats.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `shop_entries`**: `auth = null`, `get('/shop_entries/e1')` -> `PERMISSION_DENIED`.
2. **Unverified email spoofing Admin**: `auth = { uid: 'u1', token: { email: 'ajidorar@gmail.com', email_verified: false } }`, `get('/warehouse_meta/config')` -> `PERMISSION_DENIED`.
3. **Shop Staff reading Warehouse config**: `auth = shop_staff`, `get('/warehouse_meta/config')` -> `PERMISSION_DENIED`.
4. **Shop Staff listing Warehouse entries**: `auth = shop_staff`, `list('/warehouse_entries')` -> `PERMISSION_DENIED`.
5. **Shop Staff adding Stock In (`in`) in Shop**: `auth = shop_staff`, `create('/shop_entries/e2', { t: 'in', d: '2026-12-18', rep: 'Shop', cl: 'Fake stock', q: { '0': 100 }, createdBy: 'shop_uid', createdAt: serverTime, updatedAt: serverTime })` -> `PERMISSION_DENIED`.
6. **Shop Staff creating Warehouse Transfer (`xfer`) in Shop**: `auth = shop_staff`, `create('/shop_entries/e3', { t: 'xfer', ... })` -> `PERMISSION_DENIED`.
7. **Shop Staff updating Shop opening stock (`shop_meta/config`)**: `auth = shop_staff`, `update('/shop_meta/config', { P: [...], ... })` -> `PERMISSION_DENIED`.
8. **Shop Staff deleting or editing qty/items of a Shop entry**: `auth = shop_staff`, `delete('/shop_entries/e1')` or `update('/shop_entries/e1', { q: { '0': 99 }, updatedAt: serverTime })` -> `PERMISSION_DENIED` (only `['payStatus', 'paidAmt', 'payNote', 'updatedAt']` on existing `sale` entries is permitted).
9. **Shop Staff self-escalating role in `staff_access`**: `auth = shop_staff`, `set('/staff_access/worker@gmail.com', { email: 'worker@gmail.com', role: 'admin', ... })` -> `PERMISSION_DENIED`.
10. **Shop Staff scraping `staff_access` PII list**: `auth = shop_staff`, `list('/staff_access')` -> `PERMISSION_DENIED`.
11. **Shadow/Ghost Field Injection by Shop Staff**: `auth = shop_staff`, `create('/shop_entries/e4', { t: 'sale', d: '2026-12-18', rep: 'Shop', cl: 'Walk-in', q: { '0': 2 }, createdBy: 'shop_uid', createdAt: serverTime, updatedAt: serverTime, isAdminApproved: true })` -> `PERMISSION_DENIED`.
12. **ID Poisoning & Oversized Client String**: `auth = shop_staff`, `create('/shop_entries/' + 'A'.repeat(200), ...)` or `cl: 'X'.repeat(500)` -> `PERMISSION_DENIED`.
