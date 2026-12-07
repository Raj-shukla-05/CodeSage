import { describe, expect, it } from 'vitest';
import { createState, readState, STATE_TTL_MS } from '../src/lib/githubState';

const secret = 'x'.repeat(32);

describe('github connect state', () => {
  it('round-trips workspace and user', () => {
    const { value, state } = createState('org_1', 'user_1', secret, 1000);
    expect(readState(value, secret, 2000)).toEqual(state);
    expect(state.nonce).toHaveLength(22);
  });

  it('rejects expired, tampered or foreign-signed state', () => {
    const { value } = createState('org_1', 'user_1', secret, 1000);
    expect(readState(value, secret, 1000 + STATE_TTL_MS + 1)).toBeNull();
    expect(readState(value, 'y'.repeat(32), 2000)).toBeNull();
    const [data, sig] = value.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, 'base64url').toString()), organizationId: 'org_2' })).toString('base64url');
    expect(readState(`${forged}.${sig}`, secret, 2000)).toBeNull();
    expect(readState('garbage', secret)).toBeNull();
    expect(readState(null, secret)).toBeNull();
  });
});
