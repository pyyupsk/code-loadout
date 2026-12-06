import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { runTests } from '@vscode/test-electron';

const { values } = parseArgs({
  options: {
    code: { type: 'string' },
    headless: { type: 'boolean', default: false },
  },
});
const root = resolve(import.meta.dir, '..');
const temp = mkdtempSync(join(tmpdir(), 'code-loadout-extension-'));
const folder = join(temp, 'Project with spaces');
const configHome = join(temp, 'config');
const userConfig = join(configHome, 'code-loadout');
const bin = join(temp, 'bin');
const testsEnv = {
  ELECTRON_RUN_AS_NODE: undefined,
  LD_LIBRARY_PATH: undefined,
  PATH: [bin, Bun.env.PATH].join(delimiter),
  VSCODE_IPC_HOOK_CLI: undefined,
  XDG_CONFIG_HOME: configHome,
};

try {
  mkdirSync(join(folder, '.vscode'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'code'),
    `#!/bin/sh
test "$#" -eq 1 && test "$1" = "--list-extensions" || exit 2
printf '%s\n' 'editorconfig.editorconfig' 'eamodio.gitlens'
`,
    { mode: 0o755 },
  );
  mkdirSync(userConfig, { recursive: true });
  mkdirSync(join(temp, 'user', 'User'), { recursive: true });
  writeFileSync(
    join(temp, 'user', 'User', 'settings.json'),
    JSON.stringify({
      'chat.disableAIFeatures': true,
      'extensions.autoUpdate': false,
      'telemetry.telemetryLevel': 'off',
      'workbench.startupEditor': 'none',
    }),
  );
  writeFileSync(
    join(folder, '.vscode', 'extension-groups.json'),
    JSON.stringify({ version: 1, groups: { tooling: ['oxc.oxc-vscode'] } }),
  );
  writeFileSync(
    join(userConfig, 'config.json'),
    JSON.stringify({
      version: 1,
      base: ['editorconfig.editorconfig'],
      profiles: ['Review', 'Astro'],
    }),
  );

  const expected = execFileSync(
    process.execPath,
    [join(root, 'src', 'cli.ts'), 'explain', folder],
    {
      encoding: 'utf8',
      env: testsEnv,
    },
  );
  writeFileSync(join(folder, 'expected-loadout.txt'), expected);

  await runTests({
    version: '1.149.0',
    vscodeExecutablePath: values.code,
    cachePath: join(temp, 'download'),
    extensionDevelopmentPath: root,
    extensionTestsPath: join(root, 'dist', 'extension-test.cjs'),
    extensionTestsEnv: testsEnv,
    launchArgs: [
      folder,
      '--user-data-dir',
      join(temp, 'user'),
      '--extensions-dir',
      join(temp, 'extensions'),
      '--shared-data-dir',
      join(temp, 'shared'),
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-workspace-trust',
      ...(values.headless ? ['--ozone-platform=headless', '--disable-gpu'] : []),
    ],
  });
} finally {
  rmSync(temp, { recursive: true, force: true });
}
