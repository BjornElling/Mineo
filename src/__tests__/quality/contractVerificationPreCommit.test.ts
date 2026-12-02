import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

import { gitTestEnvironment } from '../../test/gitTestEnvironment';

const repoRoot = resolve(process.cwd());
const contractPath = 'src/contracts/error-contract.md';
const scriptPath = 'scripts/check-contract-verification.mjs';

describe('check-contract-verification --staged', () => {
  it('afviser en staged kontrakt med et forældet verifikationsstempel', () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'mineo-contract-verification-'));

    try {
      const env = gitTestEnvironment(temporaryDirectory);
      const fixtureScript = join(temporaryDirectory, scriptPath);
      const fixtureContract = join(temporaryDirectory, contractPath);
      // Scriptet finder projektroden relativt til sin egen fil. Kopiér den levende
      // kode ind i fixturen, så den læser fixturens index og objekter under hele prøven.
      mkdirSync(dirname(fixtureScript), { recursive: true });
      mkdirSync(dirname(fixtureContract), { recursive: true });
      copyFileSync(join(repoRoot, scriptPath), fixtureScript);

      const contract = readFileSync(join(repoRoot, contractPath), 'utf8');
      const staleContract = contract.replace(
        /\*\*Senest verificeret mod kode:\*\*\s*\d{4}-\d{2}-\d{2}/,
        '**Senest verificeret mod kode:** 2000-01-01'
      );
      const gitOptions = { cwd: temporaryDirectory, env };
      execFileSync('git', ['init', '--quiet', '--template='], gitOptions);
      writeFileSync(fixtureContract, staleContract);
      execFileSync('git', ['add', '--', contractPath], gitOptions);
      writeFileSync(fixtureContract, contract);

      const result = spawnSync(process.execPath, [fixtureScript, '--staged'], {
        ...gitOptions,
        encoding: 'utf8',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${contractPath}: stemplet er 2000-01-01`);
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });
});
