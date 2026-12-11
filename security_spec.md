# Security Specification — Mae Wang Nature Classroom (ห้องเรียนรู้ฅนเดินป่า)

## 1. Data Invariants
1. **Booking Identity**: Verified users must create `/bookings/{bookingId}` with `ownerUid == request.auth.uid`. Guest tourists without Google Sign-In may create bookings using a `guest_` prefixed `ownerUid` and high-entropy `bookingId` (`>= 20` chars) paired with an atomic `dailyQuotas` batch write and known `/trails/{trailId}`. Unverified signed-in emails are denied.
2. **PII Isolation**: `/bookings/{bookingId}` contains PII (`phone`, `email`, `address`, `licensePlate`, `emergencyContact`, `participants`). Only the signed-in booking owner (`ownerUid == request.auth.uid`) or an authorized park officer (`isAdmin()`) may `get` or `list` bookings. Public capacity checks read `/dailyQuotas/{quotaId}` which contains zero PII.
3. **State Integrity**: Tourists may only create bookings in `status == 'confirmed'` and may only transition their own booking from `confirmed` or `approved` to `cancelled` (cannot self-approve or self-check-in). Once `cancelled` or `checked_in`, non-admins cannot mutate the booking.
4. **Admin RBAC**: Only verified `Maewang.np112@gmail.com` or UIDs registered in `/admins/{uid}` may create/edit/delete trails, learning modules, gallery photos, or approve/check-in bookings.
5. **Temporal Integrity & Path Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$`, max 128 chars. `createdAt` and `updatedAt` are enforced equal to `request.time`, and `createdAt` and `ownerUid` are immutable after creation.

## 2. Dirty Dozen Adversarial Payloads
1. **Identity Spoofing**: Creating a booking with `ownerUid: "other_uid"` when signed in as `uid_1`. -> `PERMISSION_DENIED`
2. **Unverified Email**: Creating a booking with `request.auth.token.email_verified == false`. -> `PERMISSION_DENIED`
3. **Self-Approval Escalation**: Tourist updating `status` from `'confirmed'` to `'approved'` or `'checked_in'`. -> `PERMISSION_DENIED`
4. **Shadow Field Injection**: Creating a booking with an extra undocumented key `"isVip": true`. -> `PERMISSION_DENIED`
5. **Orphan Trail Reference**: Creating a booking referencing a nonexistent `trailId: "ghost-trail"`. -> `PERMISSION_DENIED`
6. **PII Scraping List**: Non-admin running `list` on `/bookings` without `where('ownerUid', '==', uid)`. -> `PERMISSION_DENIED`
7. **Cross-User Booking Read**: User B calling `get` on `/bookings/booking_user_a`. -> `PERMISSION_DENIED`
8. **Client Timestamp Forgery**: Creating a booking with `createdAt` set to a past client timestamp instead of `request.time`. -> `PERMISSION_DENIED`
9. **Path Poisoning**: Creating `/trails/../../../etc/passwd` or 500-char ID. -> `PERMISSION_DENIED`
10. **Unbounded Array / Payload DoS**: Submitting 50 participants in `participants` array (max 15) or 50KB description string. -> `PERMISSION_DENIED`
11. **Non-Admin Trail Tampering**: Regular tourist attempting to create or update `/trails/pha-ngaem`. -> `PERMISSION_DENIED`
12. **Self-Admin Promotion**: Regular tourist attempting to write `/admins/{theirUid}`. -> `PERMISSION_DENIED`
