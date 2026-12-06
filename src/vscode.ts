import { execFile, spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

import type { resolveProject } from './config';

const execFileAsync = promisify(execFile);

function extensionIds(output: string) {
  return [
    ...new Set(
      output
        .split(/\r?\n/)
        .map((line) => line.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export async function listDefaultExtensions() {
  const { stdout } = await execFileAsync('code', ['--list-extensions']);

  return extensionIds(stdout);
}

async function runProfileCommand(args: string[]) {
  return execFileAsync('code', args, { timeout: 120_000 });
}

export async function listProfileExtensions(profile: string) {
  try {
    const { stdout } = await runProfileCommand(['--list-extensions', '--profile', profile]);

    return extensionIds(stdout);
  } catch (error) {
    const message = `Profile '${profile}' not found.`;

    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 1 &&
      ['stderr' in error && error.stderr, 'stdout' in error && error.stdout].some(
        (output) =>
          typeof output === 'string' &&
          output
            .split(/\r?\n/)
            .some((line) => line.trim() === message || line.trim() === `Error: ${message}`),
      )
    ) {
      return undefined;
    }

    throw error;
  }
}

export async function createProfile(profile: string) {
  await runProfileCommand(['--new-window', '--profile', profile]);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- VS Code persists the profile asynchronously.
    const installed = await listProfileExtensions(profile);

    if (installed) {
      return installed;
    }

    // oxlint-disable-next-line no-await-in-loop -- Delay the next profile lookup.
    await setTimeout(250);
  }

  throw new Error(`VS Code did not create profile "${profile}" in time.`);
}

export async function installProfileExtensions(profile: string, extensions: string[]) {
  if (extensions.length > 0) {
    await runProfileCommand([
      '--profile',
      profile,
      ...extensions.flatMap((id) => ['--install-extension', id]),
    ]);
  }
}

export function runCode(code: string, args: string[]) {
  const result = spawnSync(code, args, { stdio: 'inherit' });

  if (result.error) {
    throw new Error(`Could not run ${code}: ${result.error.message}`);
  }

  return result.status ?? 1;
}

export function openProject(project: ReturnType<typeof resolveProject>, code: string) {
  if (project.profiles.length === 0) {
    throw new Error('Add existing VS Code profile names to "profiles" in your user config.');
  }

  const expected = new Set([...project.baseExtensions, ...project.projectExtensions]);
  const diagnostics: string[] = [];

  for (const profile of project.profiles) {
    const result = spawnSync(code, ['--list-extensions', '--profile', profile], {
      encoding: 'utf8',
    });

    if (result.error) {
      throw new Error(`Could not run ${code}: ${result.error.message}`);
    }

    if (result.status !== 0) {
      const message = result.stderr.trim() || result.stdout.trim() || 'Could not list extensions';
      diagnostics.push(`  ${profile}: ${message}`);

      continue;
    }

    const installed = new Set(extensionIds(result.stdout));
    const missing = [...expected].filter((id) => !installed.has(id));
    const extra = [...installed].filter((id) => !expected.has(id));

    if (missing.length > 0 || extra.length > 0) {
      if (missing.length > 0) {
        diagnostics.push(`  ${profile}: missing ${missing.join(', ')}`);
      }

      if (extra.length > 0) {
        diagnostics.push(`  ${profile}: extra ${extra.join(', ')}`);
      }

      continue;
    }

    const status = runCode(code, ['--new-window', '--profile', profile, project.folder]);

    if (status !== 0) {
      throw new Error(`VS Code could not open ${project.folder} with profile "${profile}".`);
    }

    return profile;
  }

  throw new Error(
    `No configured VS Code profile matches these extensions.\n${diagnostics.join('\n')}`,
  );
}
