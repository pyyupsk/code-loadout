import { afterEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixtures: string[] = [];
const cli = join(import.meta.dir, '..', '..', 'src', 'cli', 'main.ts');

function project(config?: string) {
  const folder = mkdtempSync(join(tmpdir(), 'code-loadout project '));
  fixtures.push(folder);

  if (config !== undefined) {
    mkdirSync(join(folder, '.vscode'));
    writeFileSync(join(folder, '.vscode', 'extension-groups.json'), config);
  }

  return folder;
}

function preferences(folder: string, base: string[]) {
  const file = join(folder, 'local preferences.json');
  writeFileSync(file, JSON.stringify({ version: 1, base }));

  return file;
}

function explain(folder: string, ...options: string[]) {
  return spawnSync(process.execPath, [cli, 'explain', ...options, folder], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const folder of fixtures.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('combines the same shared project groups with different personal bases', () => {
  const folder = project(
    JSON.stringify({
      version: 1,
      groups: {
        astro: ['astro-build.astro-vscode'],
        tooling: ['OXC.OXC-VSCODE', 'oxc.oxc-vscode'],
      },
    }),
  );
  const firstConfig = preferences(folder, ['editorconfig.editorconfig', 'EAMODIO.GITLENS']);
  const first = explain(folder, '--config', firstConfig);
  const secondConfig = preferences(folder, ['yzhang.markdown-all-in-one']);
  const second = explain(folder, '--config', secondConfig);

  expect(first.status).toBe(0);
  expect(second.status).toBe(0);
  expect(first.stdout).toContain('Base extensions (2)');
  expect(first.stdout).toContain('eamodio.gitlens');
  expect(second.stdout).toContain('Base extensions (1)');
  expect(second.stdout).toContain('yzhang.markdown-all-in-one');
  expect(second.stdout).not.toContain('eamodio.gitlens');

  for (const result of [first, second]) {
    expect(result.stdout).toContain('.vscode/extension-groups.json');
    expect(result.stdout).toContain('Project groups: astro, tooling');
    expect(result.stdout).toContain('astro-build.astro-vscode');
    expect(result.stdout.match(/oxc\.oxc-vscode/g)).toHaveLength(1);
  }
});

test('uses only the configured base without a project groups file', () => {
  const folder = project();
  const config = preferences(folder, []);

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Base extensions (0)');
  expect(result.stdout).toContain('Project groups: none');
  expect(result.stdout).toContain('No .vscode/extension-groups.json');
});

test('review mode skips the project config and keeps the personal base', () => {
  const folder = project('invalid JSON');
  const config = preferences(folder, ['editorconfig.editorconfig']);

  const result = explain(folder, '--config', config, '--review');

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Review mode');
  expect(result.stdout).toContain('Base extensions (1)');
  expect(result.stdout).toContain('Project groups: none');
});

test('reports the group and invalid extension ID from a project config', () => {
  const folder = project(JSON.stringify({ version: 1, groups: { tooling: ['not-an-id'] } }));
  const config = preferences(folder, []);

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('groups.tooling.0');
  expect(result.stderr).toContain('not-an-id');
});

test('reports a missing explicit user configuration', () => {
  const folder = project();

  const result = explain(folder, '--config', join(folder, 'missing.json'));

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('missing.json');
});

test('reports malformed JSON with the config path', () => {
  const folder = project('{');
  const config = preferences(folder, []);

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('.vscode/extension-groups.json');
  expect(result.stderr).toContain('Invalid JSON');
});

test('detects Oxc from config and Biome from a tooling script', () => {
  const folder = project();
  const config = preferences(folder, []);
  writeFileSync(join(folder, '.oxfmtrc.json'), '{}');
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({ scripts: { 'format:check': 'bunx @biomejs/biome check' } }),
  );

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    'Detected tooling from .oxfmtrc.json, package.json scripts.format:check',
  );
  expect(result.stdout).toContain('Project groups: oxc, biome');
  expect(result.stdout).toContain('oxc.oxc-vscode');
  expect(result.stdout).toContain('biomejs.biome');
});

test('detects tooling commands separated by shell operators', () => {
  const folder = project();
  const config = preferences(folder, []);
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({ scripts: { lint: 'pnpm exec oxlint src && npx --yes biome lint src' } }),
  );

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Detected tooling from package.json scripts.lint');
  expect(result.stdout).toContain('Project groups: oxc, biome');
});

test('ignores tsc and tool names mentioned as command arguments', () => {
  const folder = project();
  const config = preferences(folder, []);
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({ scripts: { lint: 'tsc && echo "oxlint; biome"' } }),
  );

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Project groups: none');
});

test('explicit project groups override tooling detection even when empty', () => {
  const folder = project(JSON.stringify({ version: 1, groups: {} }));
  const config = preferences(folder, []);
  writeFileSync(join(folder, 'biome.jsonc'), '{}');

  const result = explain(folder, '--config', config);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Source: .vscode/extension-groups.json');
  expect(result.stdout).toContain('Project groups: none');
});

test('review mode does not read package scripts', () => {
  const folder = project();
  const config = preferences(folder, []);
  writeFileSync(join(folder, 'package.json'), 'invalid JSON');
  writeFileSync(join(folder, '.oxlintrc.json'), '{}');

  const result = explain(folder, '--config', config, '--review');

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Review mode');
  expect(result.stdout).toContain('Project groups: none');
});
