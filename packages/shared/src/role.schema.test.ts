import { describe, expect, it } from 'vitest';

import { hasRole } from './role.schema.js';

describe('hasRole', () => {
  it('grants equal and lower roles', () => {
    expect(hasRole('admin', 'admin')).toBe(true);
    expect(hasRole('admin', 'viewer')).toBe(true);
    expect(hasRole('maintainer', 'viewer')).toBe(true);
  });

  it('denies higher roles', () => {
    expect(hasRole('viewer', 'maintainer')).toBe(false);
    expect(hasRole('maintainer', 'admin')).toBe(false);
  });
});
