import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { gitTestEnvironment } from '../../test/gitTestEnvironment';

const script = resolve('scripts/generate-build-info.mjs');

const parseEnvFile = (content: string): Record<string, string> => {
  const parsed: Record<string, string> = {};

  for (const line of content.split(/\r?\n/)) {
    if (line.trim() === '' || line.startsWith('#')) continue;
    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) continue;
    parsed[line.slice(0, separatorIndex)] = JSON.parse(line.slice(separatorIndex + 1)) as string;
  }

  return parsed;
};

describe('generate-build-info', () => {
  it('skriver build-info med år.måned.commitnummer.hash7', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'mineo-build-info-'));
    try {
      const env = {
        ...gitTestEnvironment(cwd),
        GIT_AUTHOR_NAME: 'Test Mineo',
        GIT_AUTHOR_EMAIL: 'mineo-fixture@example.invalid',
        GIT_AUTHOR_DATE: '2025-10-28T15:00:00+00:00',
        GIT_COMMITTER_NAME: 'Test Mineo',
        GIT_COMMITTER_EMAIL: 'mineo-fixture@example.invalid',
        TZ: 'UTC',
      };

      execFileSync('git', ['init', '--quiet', '--object-format=sha1', '--template='], { cwd, env });
      execFileSync('git', ['commit', '--quiet', '--allow-empty', '-m', 'A'], {
        cwd,
        env: { ...env, GIT_COMMITTER_DATE: '2025-11-30T12:00:00+00:00' },
      });
      // I UTC ligger den anden commit stadig i november. Versionsnummeret skal bruge
      // måneden i commitens gemte tidszone, også når runneren bruger UTC.
      execFileSync('git', ['commit', '--quiet', '--allow-empty', '-m', 'B'], {
        cwd,
        env: { ...env, GIT_COMMITTER_DATE: '2025-12-01T00:30:00+02:00' },
      });
      writeFileSync(join(cwd, 'package.json'), '{"version":"2.3.4"}\n');

      execFileSync(process.execPath, [script], { cwd, env });

      const buildInfo = parseEnvFile(readFileSync(join(cwd, '.env.build-info.local'), 'utf8'));
      expect(buildInfo.VITE_APP_VERSION).toBe('2025.12.2.92cefe3');
      expect(buildInfo.VITE_APP_RELEASE).toBe('2.3.4');
      expect(buildInfo.VITE_APP_COMMIT_HASH).toBe('92cefe34683d40edef3a3f67c959736c8c67082a');
      expect(buildInfo.VITE_APP_COMMIT_SHORT).toBe('92cefe3');
      expect(buildInfo.VITE_APP_BUILT_AT).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
