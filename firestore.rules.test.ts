// Verification harness documenting Dirty Dozen adversarial rule assertions for Nexify
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated Post Create', path: '/posts/p1', auth: null, expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Author Spoofing on Post', path: '/posts/p2', payload: { authorId: 'other_uid' }, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow Field Injection on Profile', path: '/users/uid_a', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-User PII Snooping', path: '/users/uid_b/private/info', auth: 'uid_a', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Unverified Admin Email Spoof', path: '/transactions', auth: { email: 'powchris23@gmail.com', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID Poisoning Path Traversal', path: '/posts/invalid..id', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Timestamp Backdating', path: '/posts/p3', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Like Count Inflation (+9999)', path: '/posts/p1', payload: { likesCount: 9999 }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Terminal Order Reopening', path: '/orders/o1', existingStatus: 'completed', payload: { status: 'pending' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Blanket Transaction Scraping', path: '/transactions', auth: 'uid_a', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized Caption Resource Poisoning', path: '/posts/p4', payload: { captionLength: 10000 }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Client-Side Earnings Tampering', path: '/users/uid_b/private/info', auth: 'uid_a', payload: { earningsUsd: 50000 }, expected: 'PERMISSION_DENIED' }
];
