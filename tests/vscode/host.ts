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
const root = resolve(import.meta.dir, '..', '..');
const temp = mkdtempSync(join(tmpdir(), 'code-loadout-extension-'));
const folder = join(temp, 'Project with spaces');
const target = join(temp, 'Target with spaces');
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
  mkdirSync(join(target, '.vscode'), { recursive: true });
  writeFileSync(
    join(bin, 'code'),
    `#!/bin/sh
state="$XDG_CONFIG_HOME/profile-extensions"
case "$1:$#" in
  --list-extensions:1)
    printf '%s\n' 'editorconfig.editorconfig' 'eamodio.gitlens' 'ms-python.python'
    ;;
  --list-extensions:3)
    test "$2" = '--profile' || exit 2
    case "$3" in
      'Review'|'Astro') printf '%s\\n' 'editorconfig.editorconfig' ;;
      'Web Oxc')
        if test -f "$state"; then
          cat "$state"
        else
          printf "Profile '%s' not found.\n" "$3" >&2
          exit 1
        fi
        ;;
      'Adds extras')
        if test -f "$state.extra"; then
          printf '%s\n' 'eamodio.gitlens' 'oxc.oxc-vscode' 'other.extension'
        else
          printf '%s\n' 'eamodio.gitlens'
        fi
        ;;
      'Python'|'Store Python')
        profile="$state.python"
        if test "$3" = 'Store Python'; then profile="$state.store"; fi
        if test -f "$profile"; then
          cat "$profile"
        else
          printf "Profile '%s' not found.\\n" "$3" >&2
          exit 1
        fi
        ;;
      'Has extras') printf '%s\n' 'other.extension' ;;
      *) exit 2 ;;
    esac
    ;;
  --reuse-window:4)
    test "$2" = '--profile' || exit 2
    case "$3" in 'Web Oxc'|'Python') ;; *) exit 2 ;; esac
    printf '%s\\n' "$3" "$4" > "$XDG_CONFIG_HOME/open-request"
    ;;
  --new-window:3)
    test "$2" = '--profile' || exit 2
    if test "$3" = 'Store Python'; then touch "$state.store"; exit; fi
    if test "$3" = 'Python'; then
      test ! -e "$state.python" || exit 2
      touch "$state.python"
      exit
    fi
    test "$3" = 'Web Oxc' || exit 2
    test ! -e "$state" || exit 2
    # Simulate a profile that already has one extension after creation.
    printf '%s\n' 'eamodio.gitlens' > "$state"
    ;;
  --profile:6)
    case "$2" in
      'Python') profile="$state.python" ;;
      'Store Python') profile="$state.store" ;;
      *) exit 2 ;;
    esac
    grep -Fx 'pyyupsk.code-loadout' "$profile" > /dev/null || exit 2
    test "$3" = '--install-extension' && test "$4" = 'eamodio.gitlens' || exit 2
    test "$5" = '--install-extension' && test "$6" = 'ms-python.python' || exit 2
    printf '%s\\n' "$4" "$6" 'ms-python.debugpy' >> "$profile"
    ;;
  --profile:4)
    if test "$2" = 'Store Python'; then
      test "$3:$4" = '--install-extension:pyyupsk.code-loadout' || exit 2
      printf '%s\\n' "$4" >> "$state.store"
      exit
    fi
    if test "$2" = 'Python'; then
      case "$3:$4" in
        --install-extension:pyyupsk.code-loadout)
          printf "Extension '%s' not found.\\n" "$4" >&2
          exit 1
          ;;
        --install-extension:"$XDG_CONFIG_HOME/code-loadout/Code Loadout.vsix")
          printf '%s\\n' 'pyyupsk.code-loadout' >> "$state.python"
          ;;
        --install-extension:editorconfig.editorconfig)
          printf '%s\\n' "$4" >> "$state.python"
          ;;
        --uninstall-extension:ms-python.debugpy)
          grep -Fx 'editorconfig.editorconfig' "$state.python" > /dev/null || exit 2
          grep -Fvx "$4" "$state.python" > "$state.python.tmp" && mv "$state.python.tmp" "$state.python"
          ;;
        *) exit 2 ;;
      esac
      exit $?
    fi
    test "$3" = '--install-extension' && test "$4" = 'oxc.oxc-vscode' || exit 2
    case "$2" in
      'Web Oxc') printf '%s\n' "$4" >> "$state" ;;
      'Adds extras') touch "$state.extra" ;;
      *) exit 2 ;;
    esac
    ;;
  *) exit 2 ;;
esac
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
  const groups = JSON.stringify({ version: 1, groups: { tooling: ['oxc.oxc-vscode'] } });
  writeFileSync(join(folder, '.vscode', 'extension-groups.json'), groups);
  writeFileSync(join(target, '.vscode', 'extension-groups.json'), groups);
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
    [join(root, 'src', 'cli', 'main.ts'), 'explain', folder],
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
