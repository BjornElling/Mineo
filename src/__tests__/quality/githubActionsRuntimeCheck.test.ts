import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// @ts-expect-error – kontrollen er et .mjs-script uden typedeklarationer.
import { validateGitHubActionsRuntime } from '../../../scripts/check-github-actions-runtime.mjs';

const repoRoot = resolve(__dirname, '../../..');

const getWorkflowJob = (workflow: string, jobId: string, nextJobId?: string): string => {
  const startMarker = `\n  ${jobId}:\n`;
  const start = workflow.indexOf(startMarker);
  if (start < 0) throw new Error(`Workflow-fixture mangler jobben ${jobId}`);
  const contentStart = start + startMarker.length;
  const end = nextJobId === undefined
    ? workflow.length
    : workflow.indexOf(`\n  ${nextJobId}:\n`, contentStart);
  if (end < 0) throw new Error(`Workflow-fixture mangler slutjobben ${nextJobId}`);
  return workflow.slice(contentStart, end);
};

const withWorkflowFixture = (workflow: string, verify: (fixtureRoot: string) => void): void => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'mineo-github-actions-runtime-'));
  try {
    mkdirSync(join(fixtureRoot, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(fixtureRoot, '.github', 'workflows', 'fixture.yml'), workflow);
    verify(fixtureRoot);
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
};

describe('check-github-actions-runtime', () => {
  it('måler alle de levende workflows med den deklarerede action-politik', () => {
    const result = validateGitHubActionsRuntime(repoRoot);

    expect(result.problems).toEqual([]);
    expect(result.workflowCount).toBeGreaterThan(0);
    expect(result.externalActionCount).toBeGreaterThan(0);
    expect(result.minimumActionNodeMajor).toBe(24);
  });

  it('er koblet ind i den release-gate, der skal beskytte deployet', () => {
    const packageJson = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };

    expect(packageJson.scripts['verify:release:core'])
      .toContain('npm run check:github-actions-runtime');
  });

  it('afviser en ukendt ekstern action i en syntetisk workflow', () => {
    withWorkflowFixture('jobs:\n  check:\n    steps:\n      - uses: example/unknown-action@v1\n', (fixtureRoot) => {
      expect(validateGitHubActionsRuntime(fixtureRoot).problems).toEqual([
        "fixture.yml:4: 'example/unknown-action' er ikke registreret med en dokumenteret Node-runtime.",
      ]);
    });
  });

  it('afviser en ekstern action uden entydig versionsreference', () => {
    withWorkflowFixture('jobs:\n  check:\n    steps:\n      - uses: actions/checkout\n', (fixtureRoot) => {
      expect(validateGitHubActionsRuntime(fixtureRoot).problems).toEqual([
        "fixture.yml:4: 'actions/checkout' mangler en entydig action-reference.",
      ]);
    });
  });

  it('afviser en action-major der ikke er den dokumenterede major', () => {
    withWorkflowFixture('jobs:\n  check:\n    steps:\n      - uses: actions/checkout@v6\n', (fixtureRoot) => {
      expect(validateGitHubActionsRuntime(fixtureRoot).problems).toEqual([
        "fixture.yml:4: 'actions/checkout@v6' er ikke den godkendte major v7; opdatér action-politikken efter kontrol af dens Node-runtime.",
      ]);
    });
  });

  it('tillader en Node 24-action når projektet bruger Node 26', () => {
    withWorkflowFixture('jobs:\n  check:\n    steps:\n      - uses: actions/checkout@v7\n', (fixtureRoot) => {
      writeFileSync(join(fixtureRoot, '.nvmrc'), '26.13.0\n');
      expect(validateGitHubActionsRuntime(fixtureRoot).problems).toEqual([]);
    });
  });

  it('kontrollerer action-runtime uden at kræve projektets .nvmrc', () => {
    withWorkflowFixture('jobs:\n  check:\n    steps:\n      - uses: actions/setup-node@v7\n', (fixtureRoot) => {
      expect(validateGitHubActionsRuntime(fixtureRoot)).toEqual({
        problems: [],
        minimumActionNodeMajor: 24,
        workflowCount: 1,
        externalActionCount: 1,
      });
    });
  });

  it('kobler build-, E2E- og deploy-job til samme dist-artefakt', () => {
    const workflow = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    const playwrightConfig = readFileSync(join(repoRoot, 'playwright.config.ts'), 'utf8');
    const buildJob = getWorkflowJob(workflow, 'build', 'verify');
    const verifyJob = getWorkflowJob(workflow, 'verify', 'e2e');
    const e2eJob = getWorkflowJob(workflow, 'e2e', 'deploy');
    const deployJob = getWorkflowJob(workflow, 'deploy');
    const artifactInput = "artifact-ids: ${{ needs.build.outputs.artifact-id || '0' }}";

    // Et statisk værn er passende her: CI-kontrakten skal være synlig i workflow-filen, og
    // ellers kan en separat test-build igen blive forvekslet med det artefakt, der deployes.
    expect(buildJob).toContain('run: npm run build:all');
    expect(buildJob).toContain('artifact-id: ${{ steps.artifact.outputs.artifact-id }}');
    const artifactUpload = buildJob.slice(buildJob.indexOf('- name: Upload verified build artifacts'));
    expect(artifactUpload).toContain('id: artifact');
    expect(artifactUpload).toContain('uses: actions/upload-artifact@v7');
    expect(artifactUpload).toContain('name: dist-attempt-${{ github.run_attempt }}');
    expect(artifactUpload).toContain('path: dist/');
    expect(buildJob).toContain('e2e/production-artifact-smoke.spec.ts');
    // Artefaktet uploades først, når smoke-testen har startet det.
    expect(buildJob.indexOf('- name: Upload verified build artifacts'))
      .toBeGreaterThan(buildJob.indexOf('e2e/production-artifact-smoke.spec.ts'));
    expect(buildJob).toContain("PLAYWRIGHT_USE_VERIFIED_ARTIFACT: '1'");
    const bridgeSmoke = 'run: npm run test:e2e -- e2e/automation-bridge-smoke.spec.ts --project=chrome-desktop';
    expect(buildJob.indexOf(bridgeSmoke)).toBeGreaterThan(buildJob.indexOf('- name: Upload verified build artifacts'));

    // Release-gaten kører fortsat, men dens eget build er ikke det, der udrulles.
    expect(verifyJob).toContain('run: npm run verify:release:core');
    expect(verifyJob).not.toContain('actions/upload-artifact');

    expect(e2eJob).toContain('needs: build');
    expect(e2eJob).toContain('uses: actions/download-artifact@v8');
    expect(e2eJob).toContain(artifactInput);
    expect(e2eJob).toContain('path: dist/');
    expect(e2eJob).toContain("PLAYWRIGHT_USE_VERIFIED_ARTIFACT: '1'");
    expect(e2eJob).not.toContain('npm run build');
    expect(playwrightConfig).toContain('node scripts/serve-e2e-builds.mjs');
    expect(playwrightConfig).toContain('command: useVerifiedArtifact ? buildServerCommand : webServerCommand');

    expect(deployJob).toContain('needs: [build, verify, e2e]');
    // En igangværende udrulning afbrydes aldrig, og en ældre commit overskriver aldrig en nyere.
    expect(deployJob).toContain('cancel-in-progress: false');
    expect(deployJob).toContain('queue: max');
    expect(deployJob).toContain('git ls-remote --exit-code origin refs/heads/main');
    expect(deployJob).toContain(
      "if: github.event_name == 'push' && github.ref == 'refs/heads/main'"
    );
    expect(deployJob).toContain('uses: actions/download-artifact@v8');
    expect(deployJob).toContain(artifactInput);
    expect(deployJob).toContain('path: dist/');
    expect(deployJob).toContain('node scripts/deploy-cloudflare.mjs wrangler.mineo.json');
    expect(deployJob).toContain('node scripts/deploy-cloudflare.mjs wrangler.minprocesrente.json');
    expect(deployJob).not.toContain('npm run build');
  });

  it('installerer projektets npm før det låste træ på alle CI-jobs', () => {
    for (const name of ['ci.yml', 'dependency-advisories.yml']) {
      const workflow = readFileSync(join(repoRoot, '.github', 'workflows', name), 'utf8');
      const jobs = workflow.slice(workflow.indexOf('\njobs:\n')).split(/\n {2}[a-z][a-z0-9_-]*:\n/).slice(1);
      expect(jobs.length).toBeGreaterThan(0);
      for (const job of jobs) {
        expect(job).toContain('runs-on: ubuntu-26.04');
        const npmSetup = job.indexOf('run: npm install --global');
        expect(npmSetup).toBeGreaterThan(0);
        expect(job.slice(npmSetup, job.indexOf('run: npm ci'))).toContain('.packageManager');
        expect(job.indexOf('run: npm ci')).toBeGreaterThan(npmSetup);
      }
    }
  });

  it('kører alle dedikerede browserprojekter i CI', () => {
    const workflow = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    const e2eJob = getWorkflowJob(workflow, 'e2e', 'deploy');
    const requiredProjects = [
      ['webkit-filindlaesning', 'webkit'],
      ['firefox-fallback-filvaelger', 'firefox'],
      ['chromium-service-worker', 'chromium'],
      ['firefox-stamdata-save-load', 'firefox'],
    ] as const;

    for (const [project, browser] of requiredProjects) {
      expect(e2eJob).toContain(`- project: ${project}`);
      expect(e2eJob).toContain(`browser: ${browser}`);
    }
  });
});
