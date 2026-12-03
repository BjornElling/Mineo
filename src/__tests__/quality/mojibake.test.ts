import { spawnSync } from 'node:child_process';

describe('check-mojibake', () => {
  it('accepterer arbejdsområdets tekstfiler', () => {
    const result = spawnSync(process.execPath, ['scripts/check-mojibake.mjs', '--quiet'], { encoding: 'utf8' });

    expect(result.status, result.error?.message ?? result.stderr).toBe(0);
  });
});
