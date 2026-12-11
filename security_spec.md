# FROSTGUARD Firestore Security Specification

## 1. Threat Model & Access Control Summary
- **Default Deny**: All unmatched paths are rejected (`allow read, write: if false;`).
- **Role-Based Access Control (RBAC)**:
  - `users/{userId}`: Only the authenticated user (`request.auth.uid == userId`) or an administrator (`isAdmin()`) may read their profile. Users can create their own profile strictly with `role == 'citizen'` or `role == 'volunteer'` unless bootstrapped as default administrator (`chinmaylahoti33@gmail.com`). Users cannot self-escalate to `'administrator'` or `'responder'`.
  - `incidents/{incidentId}`: Publicly readable (`allow read: if true;`) so citizens and operators have immediate winter hazard visibility. Authenticated users may submit new incidents (`status == 'submitted'`) with bounded field lengths. Only responders, administrators, or the original reporter may update incidents, and only responders/administrators may transition `status` to `'verified'`, `'assigned'`, `'in_progress'`, or `'resolved'`.
  - `assistanceRequests/{requestId}`: Readable by authenticated users (`isAuthenticated()`). Authenticated users can create mutual-aid requests (`requesterUid == request.auth.uid`) and volunteers/responders/admins can update fulfillment status.
