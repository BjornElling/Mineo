#!/usr/bin/env node
/**
 * Vagt for, at hver E2E-spec kan indlæses af Playwright.
 *
 * Playwright indlæser alle spec-filer, før en eneste test kører, og én fil, der ikke kan indlæses,
 * vælter hele kørslen i alle projekter. Fejlklassen er modul-niveau: en import, Node's egen
 * ESM-loader afviser (fx en JSON-import uden `with { type: 'json' }` efter `"type": "module"`), en
 * forkert sti eller en kaster i top-level-kode. Hverken `tsc` eller Vitest ser det, fordi ingen af
 * dem indlæser spec-filerne med Playwrights loader – så uden denne vagt lander fejlen først i
 * E2E-jobbene efter release-gaten.
 *
 * `playwright test --list` indlæser præcis som en rigtig kørsel, men uden browsere og webserver, og
 * tager få sekunder. Hver spec skal have mindst én test i standardbanerne.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const cliPath = path.resolve('node_modules/@playwright/test/cli.js');
const result = spawnSync(process.execPath, [cliPath, 'test', '--list', '--reporter=list'], {
  encoding: 'utf8',
  env: {
    ...process.env,
    PLAYWRIGHT_FULL_MATRIX: '0',
    PLAYWRIGHT_SKIP_WEBSERVER: '0',
    PLAYWRIGHT_USE_VERIFIED_ARTIFACT: '0',
  },
});
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
const totalMatch = /Total: (\d+) tests? in (\d+) files?/.exec(output);
const testCount = totalMatch === null ? 0 : Number.parseInt(totalMatch[1], 10);
const specRoot = path.resolve('e2e');
const selected = new Set([...output.matchAll(/^\s+\[[^\]]+\] › (.+?):\d+:\d+ › /gm)]
  .map(([, file]) => file.replaceAll('\\', '/')));
const withoutTests = readdirSync(specRoot, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.ts'))
  .map((entry) => path.relative(specRoot, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .filter((file) => !selected.has(file));

if (result.status !== 0 || testCount === 0 || withoutTests.length > 0) {
  const relevant = output
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0 && !/^\s+\[[^\]]+\] › /.test(line));
  console.error('\nE2E-specs kunne ikke indlæses af Playwright:\n');
  for (const line of relevant) console.error(`  ${line}`);
  for (const file of withoutTests) console.error(`  ${file} har ingen tests i standardbanerne.`);
  console.error('');
  process.exitCode = 1;
} else {
  console.log(`check:e2e-load – ${totalMatch[2]} spec-filer indlæst, ${testCount} tests fundet.`);
}
