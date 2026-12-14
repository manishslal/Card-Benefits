import { describe, expect, it } from 'vitest';
import { hash, argon2d } from 'argon2';
import { hashPassword, verifyPassword } from '../../src/features/auth/lib/password';

describe('password hashing', () => {
  it('creates an Argon2id hash that verifies', async () => {
    const password = 'A strong password 123!';
    const hashed = await hashPassword(password);
    expect(hashed).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hashed, password)).toBe(true);
    expect(await verifyPassword(hashed, 'wrong')).toBe(false);
  });

  it('continues to verify hashes produced by the previous Argon2d configuration', async () => {
    const password = 'A strong password 123!';
    const legacy = await hash(password, { type: argon2d, memoryCost: 65536, timeCost: 2, parallelism: 1 });
    expect(await verifyPassword(legacy, password)).toBe(true);
  });
});
