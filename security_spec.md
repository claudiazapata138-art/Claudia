# Security Specification & Red-Team Verification Plan

## 1. Data Invariants
1. **Master Auth & Email Verification**: Every read and write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Default-Deny Catch-All**: All unmatched paths default to `allow read, write: if false;`.
3. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. **No Blanket Reads / Query Enforcement**: Every `allow list` validates `resource.data.workspaceId == 'rf-impresiones'` and verifies authorization (`isTeamMember()` or `isAdmin()`).
5. **Identity Integrity & Anti-Escalation**:
   - `orders`: `updatedByUid` must equal `request.auth.uid`.
   - `join_requests`: `uid` must equal `request.auth.uid` and `email` must match `request.auth.token.email` (case-insensitive).
   - Only `isAdmin()` (bootstrapped admin or explicit admin member) can write `team_members`, `staff_users`, `machines`, or `system`.
6. **Temporal Integrity**: `serverCreatedAt` is within the server-time window (`request.time ± 5m`, `timestamp`) on `create`; `serverCreatedAt == existing().serverCreatedAt` on `update` once it is a valid `timestamp` (or set within `request.time ± 5m` to repair legacy docs lacking a valid `timestamp`), and `serverUpdatedAt` within `request.time ± 5m` on `update`.
7. **Terminal State Locking**: Orders with `status == 'entregada'` cannot be modified by non-admin members (`isAdmin()` override allowed for corrections).
8. **PII Isolation**: Collections holding emails (`team_members`, `join_requests`) restrict `get` to `isAdmin() || request.auth.uid == uid` and `list` to `isAdmin()`.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read on `/orders`**: `auth = null` -> `list /orders` -> DENIED.
2. **Unverified email write on `/orders`**: `auth = { uid: 'u1', token: { email: 'ClaudiaZapata138@gmail.com', email_verified: false } }` -> `create /orders/OP-1` -> DENIED.
3. **Shadow/Ghost Field Injection on `/orders`**: Valid order payload plus `"isAdminOverride": true` -> `create /orders/OP-2` -> DENIED (`hasOnly` rejects ghost key).
4. **ID Poisoning on `/orders/{orderDocId}`**: `orderDocId = "OP$invalid!id"` or 200-char string -> `create` -> DENIED (`isValidId` fails).
5. **Identity Spoofing on `/orders`**: `updatedByUid = "someone-else"` while `auth.uid = "u1"` -> `create` -> DENIED.
6. **Client Timestamp Forgery on `/orders`**: `serverCreatedAt = "2026-01-01T00:00:00Z"` instead of `request.time` -> `create` -> DENIED.
7. **Unbounded Array Injection on `/orders`**: `history` array with 35 entries (> 30 max) -> `update` -> DENIED.
8. **Terminal State Bypass**: Non-admin member attempts to update `/orders/OP-1` when `existing().status == 'entregada'` -> DENIED.
9. **Privilege Escalation via `/team_members`**: Non-admin member attempts to create `/team_members/{uid}` with `accessLevel: 'admin'` -> DENIED.
10. **PII Blanket Read on `/team_members`**: Non-admin member attempts `get /team_members/otherUid` or `list /team_members` -> DENIED.
11. **Value Poisoning on `/orders`**: Update `priority` to `"super_urgent"` (not in enum) or `client` to `12345` (not string) -> DENIED.
12. **Immutable Field Mutation on `/orders`**: Update `createdAt` or `serverCreatedAt` on existing order by non-admin -> DENIED.
