import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const localVariables = new Set(
  execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' }).trim().split(/\r?\n/),
);
localVariables.add('GIT_CONFIG_GLOBAL');
localVariables.add('GIT_CONFIG_NOSYSTEM');

export const gitTestEnvironment = (fixtureRoot: string): NodeJS.ProcessEnv => {
  // Under en Git-hook kan miljøet pege på projektets index. Kommandoer i en
  // midlertidig mappe skal bruge dens eget repo og være fri af lokal Git-konfiguration.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !localVariables.has(name.toUpperCase())),
  );
  // En manglende konfigurationsfil ignoreres også af Git til Windows.
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(fixtureRoot, 'global.gitconfig') };
};
