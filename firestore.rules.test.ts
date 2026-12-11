/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Verifies identity, integrity, PII isolation, and RBAC invariants.
 */

export const dirtyDozenPayloads = [
  {
    name: '1. Identity Spoofing on Booking Create',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { ownerUid: 'tourist_2', trailId: 'pha-ngaem-luang', status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified Email Write',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: false },
    payload: { ownerUid: 'tourist_1', trailId: 'pha-ngaem-luang', status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Tourist Self-Approval Escalation',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    operation: 'update',
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow Field Injection',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { ownerUid: 'tourist_1', isVip: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Orphan Trail Reference',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { ownerUid: 'tourist_1', trailId: 'nonexistent-trail', status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Unscoped Booking List Scraping',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    operation: 'list_all',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Cross-User Booking Read',
    collection: 'bookings',
    auth: { uid: 'tourist_2', email: 'other@example.com', email_verified: true },
    operation: 'get_tourist_1_booking',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Client Timestamp Forgery',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Path Variable Poisoning',
    collection: 'trails',
    docId: 'a'.repeat(200),
    auth: { uid: 'admin_1', email: 'Maewang.np112@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Unbounded Participants Array (> 15)',
    collection: 'bookings',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { participantCount: 50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Non-Admin Trail Mutation',
    collection: 'trails',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Self-Admin Privilege Escalation',
    collection: 'admins',
    auth: { uid: 'tourist_1', email: 'hiker@example.com', email_verified: true },
    payload: { uid: 'tourist_1', role: 'head_officer' },
    expected: 'PERMISSION_DENIED',
  },
];
