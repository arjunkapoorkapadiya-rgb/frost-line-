# Frostline Firestore Security Specification

## 1. Threat Model & Access Control Summary
- **Default Deny**: All unmatched paths are explicitly rejected (`allow read, write: if false;`).
- **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
- **Safe Document Identifiers**: Every path checks `isValidId()` (`^[a-zA-Z0-9_-]{1,128}$`).
- **Role-Based Access Control (RBAC)**:
  - `users/{userId}`:
    - `get`: Owner (`request.auth.uid == userId`) or Administrator (`isAdmin()`).
    - `list`: Administrator only (prevents user directory enumeration).
    - `create`: Verified owner creating own profile strictly with `role in ['citizen', 'volunteer']` (unless bootstrapped verified Admin `chinmaylahoti33@gmail.com`).
    - `update`: Verified owner may update profile fields only if `uid` and `role` remain unchanged; only Administrator may change `role`.
    - `delete`: Administrator only.
  - `incidents/{incidentId}`:
    - `read`: Publicly readable for non-PII winter hazard awareness (`isValidId(incidentId)`).
    - `create`: Verified authenticated user with `reporterId == request.auth.uid`, `id == incidentId`, and `status == 'submitted'` (unless Responder/Admin).
    - `update`: Immutable `id`, `reporterId`, `createdAt`. Reporter may edit only while `status == 'submitted'` and cannot escalate `status`. Responders may update non-resolved incidents; only Administrators may modify already-`resolved` incidents.
    - `delete`: Administrator only.
  - `assistanceRequests/{requestId}`:
    - `get` / `list`: Verified requester (`resource.data.requesterUid == request.auth.uid`) or Volunteer/Responder/Administrator (`isVolunteerOrHigher()`).
    - `create`: Verified requester with `requesterUid == request.auth.uid`, `id == requestId`, `status == 'open'`, and no pre-assigned volunteer fields.
    - `update`: Immutable `id`, `requesterUid`, `createdAt`. Closed (`completed`) requests are locked to Administrators. Requesters may edit only `['notes', 'urgency', 'locationName', 'status']` on non-completed requests. Volunteers/Responders may update ONLY `['assignedVolunteerUid', 'assignedVolunteerName', 'status']` on non-completed requests and may only assign themselves (`assignedVolunteerUid == request.auth.uid`) unless Responder/Admin.
    - `delete`: Administrator, or requester while status is still `'open'`.
