import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve('services/recovery-dispatcher');

describe('isolated recovery dispatcher service', () => {
  it('has a standalone package with no service-local legacy Railway config file', () => {
    const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(manifest.private).toBe(true);
    expect(manifest.scripts.start).toBe('node index.mjs');
    expect(manifest.engines.node).toBe('24.x');
    expect(existsSync(path.join(root, 'railway.json'))).toBe(false);
    expect(existsSync(path.join(root, 'railway.toml'))).toBe(false);
  });

  it('starts from the isolated directory and fails closed without its secret', () => {
    const env = { ...process.env, CRON_SECRET: '', RECOVERY_WORKER_URL: 'https://example.invalid/api/cron/process-recovery' };
    const result = spawnSync(process.execPath, ['index.mjs'], { cwd: root, env, encoding: 'utf8', timeout: 5000 });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Recovery dispatcher failed');
  });
});
