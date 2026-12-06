import { execFile, spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

import type { resolveProject } from '@/project/resolve';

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

async function runProfileCommand(args: string[], code = 'code') {
  return execFileAsync(code, args, { timeout: 120_000 });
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

export async function uninstallProfileExtensions(profile: string, extensions: string[]) {
  if (extensions.length > 0) {
    await runProfileCommand([
      '--profile',
      profile,
      ...extensions.flatMap((id) => ['--uninstall-extension', id]),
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

export async function openProject(
  project: ReturnType<typeof resolveProject>,
  code = 'code',
  windowMode: '--new-window' | '--reuse-window' = '--new-window',
) {
  if (project.profiles.length === 0) {
    throw new Error('Add existing VS Code profile names to "profiles" in your user config.');
  }

  const expected = new Set([...project.baseExtensions, ...project.projectExtensions]);
  const diagnostics: string[] = [];

  for (const profile of project.profiles) {
    let installed: Set<string>;

    try {
      // oxlint-disable-next-line no-await-in-loop -- Check profiles in configured order.
      const { stdout } = await runProfileCommand(['--list-extensions', '--profile', profile], code);
      installed = new Set(extensionIds(stdout));
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || typeof error.code !== 'number') {
        throw new Error(
          `Could not run ${code}: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }

      const stderr =
        'stderr' in error && typeof error.stderr === 'string' ? error.stderr.trim() : '';
      const stdout =
        'stdout' in error && typeof error.stdout === 'string' ? error.stdout.trim() : '';
      diagnostics.push(`  ${profile}: ${stderr || stdout || 'Could not list extensions'}`);

      continue;
    }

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

    try {
      // oxlint-disable-next-line no-await-in-loop -- Open only the first matching profile.
      await runProfileCommand([windowMode, '--profile', profile, project.folder], code);
    } catch (error) {
      throw new Error(`VS Code could not open ${project.folder} with profile "${profile}".`, {
        cause: error,
      });
    }

    return profile;
  }

  throw new Error(
    `No configured VS Code profile matches these extensions.\n${diagnostics.join('\n')}`,
  );
}
