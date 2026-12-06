import { afterEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixtures: string[] = [];
const cli = join(import.meta.dir, '..', '..', 'src', 'cli', 'main.ts');
const BASE = 'editorconfig.editorconfig';
const TOOLING = 'oxc.oxc-vscode';

function project(profiles: string[], installed: Record<string, string[]>) {
  const folder = mkdtempSync(join(tmpdir(), 'code-loadout open '));
  fixtures.push(folder);

  const config = join(folder, 'user config.json');
  const code = join(folder, 'fixture code');
  const calls = join(folder, 'code calls.jsonl');

  mkdirSync(join(folder, '.vscode'));
  writeFileSync(
    join(folder, '.vscode', 'extension-groups.json'),
    JSON.stringify({ version: 1, groups: { tooling: [TOOLING] } }),
  );
  writeFileSync(config, JSON.stringify({ version: 1, base: [BASE], profiles }));
  writeFileSync(
    code,
    `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n');
if (args.includes('--status')) {
  console.error('Fixture status error');
  process.exit(7);
}
if (args.includes('--list-extensions')) {
  const name = args[args.indexOf('--profile') + 1];
  const extensions = new Map(${JSON.stringify(Object.entries(installed))}).get(name);
  if (!extensions) {
    console.error("Profile '" + name + "' not found.");
    process.exit(1);
  }
  console.log(extensions.join('\\n'));
}
`,
    { mode: 0o755 },
  );

  return { folder, config, code, calls };
}

function invoke(fixture: ReturnType<typeof project>, command: string, ...args: string[]) {
  const { folder, config, code } = fixture;

  return spawnSync(process.execPath, [cli, command, '--config', config, '--code', code, ...args], {
    cwd: folder,
    encoding: 'utf8',
  });
}

function open(fixture: ReturnType<typeof project>, ...options: string[]) {
  return invoke(fixture, 'open', ...options, fixture.folder);
}

function launch(fixture: ReturnType<typeof project>, ...args: string[]) {
  return invoke(fixture, 'launch', '--', ...args);
}

function receivedCalls(fixture: ReturnType<typeof project>) {
  return readFileSync(fixture.calls, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

afterEach(() => {
  for (const folder of fixtures.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('opens the project using the profile that matches the desired extensions', () => {
  const fixture = project(['Review', 'Project tooling'], {
    Review: [BASE],
    'Project tooling': [TOOLING.toUpperCase(), BASE],
  });

  const result = open(fixture);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Project tooling');
  expect(receivedCalls(fixture)).toEqual([
    ['--list-extensions', '--profile', 'Review'],
    ['--list-extensions', '--profile', 'Project tooling'],
    ['--new-window', '--profile', 'Project tooling', fixture.folder],
  ]);
});

test('review mode opens the profile with only the base', () => {
  const fixture = project(['Review', 'Project tooling'], {
    Review: [BASE],
    'Project tooling': [BASE, TOOLING],
  });

  const result = open(fixture, '--review');

  expect(result.status).toBe(0);
  expect(readFileSync(fixture.calls, 'utf8')).toContain('"--new-window","--profile","Review"');
});

test('refuses to open with a missing or mismatched profile', () => {
  const fixture = project(['Missing', 'Extra'], {
    Extra: [BASE, TOOLING, 'publisher.unrelated'],
  });

  const result = open(fixture);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Profile 'Missing' not found");
  expect(result.stderr).toContain('publisher.unrelated');
  expect(readFileSync(fixture.calls, 'utf8')).not.toContain('--new-window');
});

test('routes a single folder to the selected profile', () => {
  const fixture = project(['Project tooling'], { 'Project tooling': [BASE, TOOLING] });

  const result = launch(fixture, '.');

  expect(result.status).toBe(0);
  expect(receivedCalls(fixture)).toEqual([
    ['--list-extensions', '--profile', 'Project tooling'],
    ['--new-window', '--profile', 'Project tooling', fixture.folder],
  ]);
});

test('forwards native arguments without loading project or user config', () => {
  const fixture = project(['Project tooling'], {});
  const file = join(fixture.folder, 'file with spaces.ts');
  writeFileSync(fixture.config, 'invalid config');
  writeFileSync(file, '');
  const commands = [
    [],
    ['--diff', file, 'another file.ts'],
    ['--wait', '.'],
    ['--profile', 'User choice', '.'],
    [file],
  ];

  for (const args of commands) {
    expect(launch(fixture, ...args).status).toBe(0);
  }

  expect(receivedCalls(fixture)).toEqual(commands);
});

test('forwards a folder when no managed profiles are configured', () => {
  const fixture = project([], {});
  writeFileSync(join(fixture.folder, '.vscode', 'extension-groups.json'), 'invalid config');

  const result = launch(fixture, '.');

  expect(result.status).toBe(0);
  expect(receivedCalls(fixture)).toEqual([['.']]);
});

test('preserves the exit status of forwarded commands', () => {
  const fixture = project([], {});

  const result = launch(fixture, '--status');

  expect(result.status).toBe(7);
  expect(result.stderr).toContain('Fixture status error');
});
