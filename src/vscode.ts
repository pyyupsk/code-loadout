import { spawnSync } from 'node:child_process';

import type { resolveProject } from './config';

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

    const installed = new Set(
      result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim().toLowerCase())
        .filter(Boolean),
    );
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

    const opened = spawnSync(code, ['--new-window', '--profile', profile, project.folder], {
      stdio: 'inherit',
    });

    if (opened.error) {
      throw new Error(`Could not run ${code}: ${opened.error.message}`);
    }

    if (opened.status !== 0) {
      throw new Error(`VS Code could not open ${project.folder} with profile "${profile}".`);
    }

    return profile;
  }

  throw new Error(
    `No configured VS Code profile matches these extensions.\n${diagnostics.join('\n')}`,
  );
}
