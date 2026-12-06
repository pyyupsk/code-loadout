import { deepEqual, equal, ok } from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mock } from 'node:test';
import { setTimeout } from 'node:timers/promises';

import envPaths from 'env-paths';
import {
  commands,
  Uri,
  type QuickPickItem,
  type QuickPickOptions,
  window,
  workspace,
} from 'vscode';

import { createLoadoutStatus } from '@/extension/status-bar';

function chooseGitLens(items: readonly QuickPickItem[], options: QuickPickOptions) {
  equal(options.canPickMany, true);
  deepEqual(
    items.map(({ label, picked }) => ({ label, picked })),
    [
      { label: 'eamodio.gitlens', picked: false },
      { label: 'editorconfig.editorconfig', picked: true },
      { label: 'ms-python.python', picked: false },
    ],
  );
  const chosen = items.find(({ label }) => label === 'eamodio.gitlens');
  ok(chosen);

  return Promise.resolve([chosen]);
}

async function verifyBasePicker() {
  const config = join(envPaths('code-loadout', { suffix: '' }).config, 'config.json');
  const picker = mock.method(
    window,
    'showQuickPick',
    chooseGitLens as unknown as typeof window.showQuickPick,
  );

  try {
    await commands.executeCommand('code-loadout.chooseBaseExtensions');
    const saved = readFileSync(config, 'utf8');
    deepEqual(JSON.parse(saved), {
      version: 1,
      base: ['eamodio.gitlens'],
      profiles: ['Review', 'Astro'],
    });

    const updated = await commands.executeCommand<string>('code-loadout.explainCurrentProject');
    ok(updated?.includes('Base extensions (1):\n  eamodio.gitlens'));

    picker.mock.mockImplementation(() => Promise.resolve(undefined));
    await commands.executeCommand('code-loadout.chooseBaseExtensions');
    equal(readFileSync(config, 'utf8'), saved);
  } finally {
    picker.mock.restore();
  }

  console.log('Choose Base Extensions updates the base, preserves profiles, and cancels safely.');
}

export async function run() {
  const [folder] = workspace.workspaceFolders ?? [];
  ok(folder, 'The fixture workspace should be open');

  const expected = readFileSync(join(folder.uri.fsPath, 'expected-loadout.txt'), 'utf8').trimEnd();
  const actual = await commands.executeCommand<string>('code-loadout.explainCurrentProject');

  equal(actual, expected);
  console.log('Explain Current Project matches the CLI output.');

  await verifyBasePicker();
  await verifyPrepareProfile();
  await verifySwitchProject(join(dirname(folder.uri.fsPath), 'Target with spaces'));
  await verifyStatusBar(folder.uri.fsPath);
  await verifyManageProfiles(join(dirname(folder.uri.fsPath), 'Target with spaces'));
  await verifyEditProjectExtensions(folder.uri.fsPath);
}

async function verifyPrepareProfile() {
  const config = join(envPaths('code-loadout', { suffix: '' }).config, 'config.json');
  const before = readFileSync(config, 'utf8');
  const input = mock.method(window, 'showInputBox', () => Promise.resolve('Web Oxc'));
  const confirm = mock.method(window, 'showInformationMessage', () => Promise.resolve(undefined));
  const error = mock.method(window, 'showErrorMessage', () => Promise.resolve(undefined));
  const command = 'code-loadout.prepareProfile';
  const inventory = join(dirname(dirname(config)), 'profile-extensions');

  try {
    await commands.executeCommand(command);
    equal(readFileSync(config, 'utf8'), before);
    equal(existsSync(inventory), false);

    confirm.mock.mockImplementation((...args: unknown[]) => {
      if (typeof args[2] === 'string') {
        const { detail } = args[1] as { detail: string };
        ok(detail.includes('eamodio.gitlens'));
        ok(detail.includes('oxc.oxc-vscode'));

        return Promise.resolve(args[2]);
      }

      return Promise.resolve(undefined);
    });
    await commands.executeCommand(command);
    deepEqual(JSON.parse(readFileSync(config, 'utf8')), {
      version: 1,
      base: ['eamodio.gitlens'],
      profiles: ['Review', 'Astro', 'Web Oxc'],
    });
    equal(readFileSync(inventory, 'utf8'), 'eamodio.gitlens\noxc.oxc-vscode\n');
    const saved = readFileSync(config, 'utf8');

    await commands.executeCommand(command);
    equal(readFileSync(config, 'utf8'), saved);
    equal(error.mock.callCount(), 0);

    input.mock.mockImplementation(() => Promise.resolve('Has extras'));
    await commands.executeCommand(command);
    equal(readFileSync(config, 'utf8'), saved);
    equal(error.mock.callCount(), 1);
    ok(String(error.mock.calls[0]?.arguments[0]).includes('other.extension'));

    input.mock.mockImplementation(() => Promise.resolve('Adds extras'));
    await commands.executeCommand(command);
    equal(readFileSync(config, 'utf8'), saved);
    equal(existsSync(`${inventory}.extra`), true);
    ok(String(error.mock.calls[1]?.arguments[0]).includes('other.extension'));
  } finally {
    input.mock.restore();
    confirm.mock.restore();
    error.mock.restore();
  }

  console.log(
    'Prepare Profile confirms the loadout, saves the verified profile, and rejects extra extensions.',
  );
}

async function verifySwitchProject(target: string) {
  const config = envPaths('code-loadout', { suffix: '' }).config;
  const request = join(dirname(config), 'open-request');
  const picker = mock.method(window, 'showOpenDialog', () => Promise.resolve(undefined));
  const error = mock.method(window, 'showErrorMessage', () => Promise.resolve(undefined));
  const command = 'code-loadout.switchProject';

  try {
    await commands.executeCommand(command);
    equal(existsSync(request), false);

    picker.mock.mockImplementation(() => Promise.resolve([Uri.file(dirname(target))]));
    await commands.executeCommand(command);
    equal(existsSync(request), false);
    ok(String(error.mock.calls[0]?.arguments[0]).includes('No configured VS Code profile matches'));

    picker.mock.mockImplementation(() => Promise.resolve([Uri.file(target)]));
    await commands.executeCommand(command);
    equal(readFileSync(request, 'utf8'), `Web Oxc\n${target}\n`);
    equal(error.mock.callCount(), 1);

    const userConfig = join(config, 'config.json');
    const previous = readFileSync(userConfig, 'utf8');
    const execute = commands.executeCommand;
    const open = mock.method(commands, 'executeCommand', (id: string, ...args: unknown[]) =>
      id === 'vscode.openFolder' ? Promise.resolve(undefined) : execute(id, ...args),
    );

    try {
      writeFileSync(userConfig, JSON.stringify({ ...JSON.parse(previous), profiles: [] }));
      await execute(command);
      const call = open.mock.calls.find(({ arguments: [id] }) => id === 'vscode.openFolder');
      deepEqual(call?.arguments, [
        'vscode.openFolder',
        Uri.file(target),
        { forceReuseWindow: true },
      ]);
      equal(error.mock.callCount(), 1);
    } finally {
      open.mock.restore();
      writeFileSync(userConfig, previous);
    }
  } finally {
    picker.mock.restore();
    error.mock.restore();
  }

  console.log(
    'Switch Project cancels safely, blocks a mismatch, and requests the matching profile in the existing window.',
  );
}

async function waitForStatus(item: { text: string }, expected: string) {
  for (let attempt = 0; attempt < 40 && item.text !== expected; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Read the status after file watcher events arrive.
    await setTimeout(125);
  }

  equal(item.text, expected);
}

async function verifyStatusBar(folder: string) {
  const config = join(envPaths('code-loadout', { suffix: '' }).config, 'config.json');
  const projectConfig = join(folder, '.vscode', 'extension-groups.json');
  const item = window.createStatusBarItem();
  const factory = mock.method(window, 'createStatusBarItem', () => item);
  const status = createLoadoutStatus();

  try {
    const user = JSON.parse(readFileSync(config, 'utf8'));
    equal(item.text, '$(layers) Loadout · 2');
    ok(String(item.tooltip).includes('Required extensions'));
    ok(String(item.tooltip).includes('tooling (1)'));
    ok(String(item.tooltip).includes('Unavailable in this window'));
    ok(String(item.tooltip).includes('oxc.oxc-vscode'));
    await verifyStatusActions(item.command, projectConfig);

    await setTimeout(750);
    writeFileSync(projectConfig, '{');
    await waitForStatus(item, '$(warning) Loadout · !');
    ok(String(item.tooltip).includes('Invalid JSON'));

    writeFileSync(
      projectConfig,
      JSON.stringify({
        version: 1,
        groups: { tooling: ['oxc.oxc-vscode', 'oxc.oxc-vscode'], review: ['eamodio.gitlens'] },
      }),
    );
    await waitForStatus(item, '$(layers) Loadout · 2');

    writeFileSync(config, JSON.stringify({ ...user, base: ['editorconfig.editorconfig'] }));
    await waitForStatus(item, '$(layers) Loadout · 3');

    const configFolder = dirname(config);
    const moved = `${configFolder}-moved`;
    renameSync(configFolder, moved);

    try {
      await waitForStatus(item, '$(layers) Loadout · 2');
    } finally {
      renameSync(moved, configFolder);
    }

    await waitForStatus(item, '$(layers) Loadout · 3');
  } finally {
    status.dispose();
    factory.mock.restore();
  }

  console.log(
    'Status bar shows required extensions and refreshes after project and base config changes.',
  );
}

function pickConfig(items: readonly QuickPickItem[]) {
  deepEqual(
    items.map(({ label }) => label),
    [
      'Explain Current Project',
      'Choose Base Extensions',
      'Open Project Config',
      'Edit Project Extensions',
      'Prepare Profile',
      'Manage Profiles',
      'Switch Project',
    ],
  );

  return Promise.resolve(items.find(({ label }) => label === 'Open Project Config'));
}

async function verifyStatusActions(
  command: string | { command: string } | undefined,
  file: string,
) {
  ok(command, 'The status item should have a click action');
  const id = typeof command === 'string' ? command : command.command;
  const previous = window.activeTextEditor?.document.uri;
  const picker = mock.method(window, 'showQuickPick', () => Promise.resolve(undefined));

  try {
    await commands.executeCommand(id);
    equal(window.activeTextEditor?.document.uri.toString(), previous?.toString());
    equal(picker.mock.callCount(), 1);

    picker.mock.mockImplementation(pickConfig as unknown as typeof window.showQuickPick);
    await commands.executeCommand(id);
    equal(window.activeTextEditor?.document.uri.fsPath, file);

    const moved = `${file}.moved`;
    renameSync(file, moved);

    try {
      await commands.executeCommand(id);
      const draft = window.activeTextEditor?.document;
      equal(draft?.uri.scheme, 'untitled');
      equal(draft?.uri.fsPath, file);
      deepEqual(JSON.parse(draft?.getText() ?? ''), { version: 1, groups: {} });
      equal(existsSync(file), false);
      await commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    } finally {
      renameSync(moved, file);
    }
  } finally {
    picker.mock.restore();
  }

  console.log(
    'The status click opens a cancellable action menu and opens the selected project config.',
  );
}

async function verifyManageProfiles(target: string) {
  const config = join(envPaths('code-loadout', { suffix: '' }).config, 'config.json');
  const before = readFileSync(config, 'utf8');
  const user = JSON.parse(before);
  const base = ['eamodio.gitlens', 'pyyupsk.code-loadout'];
  const inventory = join(dirname(dirname(config)), 'profile-extensions.python');
  writeFileSync(config, JSON.stringify({ ...user, base }));

  const input = mock.method(window, 'showInputBox', () => Promise.resolve('Python'));
  const picker = mock.method(
    window,
    'showQuickPick',
    pickNewProfile as unknown as typeof window.showQuickPick,
  );
  const confirm = mock.method(
    window,
    'showInformationMessage',
    confirmNewProfile as unknown as typeof window.showInformationMessage,
  );
  const vsix = mock.method(window, 'showOpenDialog', () => Promise.resolve(undefined));

  try {
    await commands.executeCommand('code-loadout.manageProfiles');
    equal(readFileSync(inventory, 'utf8'), '');
    equal(vsix.mock.callCount(), 1);
    deepEqual(JSON.parse(readFileSync(config, 'utf8')).profiles, user.profiles);

    vsix.mock.mockImplementation(() =>
      Promise.resolve([Uri.file(join(dirname(config), 'Code Loadout.vsix'))]),
    );
    await commands.executeCommand('code-loadout.manageProfiles');
    equal(
      readFileSync(inventory, 'utf8'),
      'pyyupsk.code-loadout\neamodio.gitlens\nms-python.python\nms-python.debugpy\n',
    );
    deepEqual(JSON.parse(readFileSync(config, 'utf8')), {
      ...user,
      base,
      profiles: [...user.profiles, 'Python'],
    });

    picker.mock.mockImplementation(pickEditProfile as unknown as typeof window.showQuickPick);
    confirm.mock.mockImplementation(
      reviewProfileEdit as unknown as typeof window.showInformationMessage,
    );

    const untouched = join(dirname(inventory), 'profile-extensions');
    const original = readFileSync(inventory, 'utf8');
    const otherProfile = readFileSync(untouched, 'utf8');

    await commands.executeCommand('code-loadout.manageProfiles');
    equal(readFileSync(inventory, 'utf8'), original);

    confirm.mock.mockImplementation(
      acceptProfileEdit as unknown as typeof window.showInformationMessage,
    );
    await commands.executeCommand('code-loadout.manageProfiles');
    deepEqual(readFileSync(inventory, 'utf8').trim().split('\n').toSorted(), [
      'eamodio.gitlens',
      'editorconfig.editorconfig',
      'ms-python.python',
      'pyyupsk.code-loadout',
    ]);
    equal(readFileSync(untouched, 'utf8'), otherProfile);
    deepEqual(JSON.parse(readFileSync(config, 'utf8')).profiles, [...user.profiles, 'Python']);

    picker.mock.mockImplementation(pickRemoval as unknown as typeof window.showQuickPick);
    confirm.mock.mockImplementation(() => Promise.resolve(undefined));
    await commands.executeCommand('code-loadout.manageProfiles');
    deepEqual(JSON.parse(readFileSync(config, 'utf8')).profiles, [...user.profiles, 'Python']);

    const groups = {
      version: 1,
      groups: { python: ['editorconfig.editorconfig', 'ms-python.python'] },
    };
    writeFileSync(join(target, '.vscode', 'extension-groups.json'), JSON.stringify(groups));
    vsix.mock.mockImplementation(() => Promise.resolve([Uri.file(target)]));
    const request = join(dirname(inventory), 'open-request');
    await commands.executeCommand('code-loadout.switchProject');
    equal(readFileSync(request, 'utf8'), `Python\n${target}\n`);
    rmSync(request);

    confirm.mock.mockImplementation(
      confirmRemoval as unknown as typeof window.showInformationMessage,
    );
    const installedBeforeRemoval = readFileSync(inventory, 'utf8');
    await commands.executeCommand('code-loadout.manageProfiles');
    deepEqual(JSON.parse(readFileSync(config, 'utf8')), { ...user, base });
    equal(readFileSync(inventory, 'utf8'), installedBeforeRemoval);

    const error = mock.method(window, 'showErrorMessage', () => Promise.resolve(undefined));

    try {
      await commands.executeCommand('code-loadout.switchProject');
      equal(existsSync(request), false);
      ok(
        String(error.mock.calls[0]?.arguments[0]).includes('No configured VS Code profile matches'),
      );
    } finally {
      error.mock.restore();
    }

    input.mock.mockImplementation(() => Promise.resolve('Store Python'));
    picker.mock.mockImplementation(pickNewProfile as unknown as typeof window.showQuickPick);
    confirm.mock.mockImplementation(
      confirmNewProfile as unknown as typeof window.showInformationMessage,
    );
    const vsixCalls = vsix.mock.callCount();
    await commands.executeCommand('code-loadout.manageProfiles');
    equal(vsix.mock.callCount(), vsixCalls);
    equal(readFileSync(join(dirname(inventory), 'profile-extensions.store'), 'utf8'), original);
    deepEqual(JSON.parse(readFileSync(config, 'utf8')).profiles, [
      ...user.profiles,
      'Store Python',
    ]);
  } finally {
    input.mock.restore();
    picker.mock.restore();
    confirm.mock.restore();
    vsix.mock.restore();
    writeFileSync(config, before);
  }

  console.log(
    'Manage Profiles creates and edits Python. Removal leaves the VS Code profile installed and stops automatic selection.',
  );
}

function pickNewProfile(items: readonly (QuickPickItem | string)[], options: QuickPickOptions) {
  if (!options.canPickMany) {
    equal(items[0], 'New Profile');

    return Promise.resolve(items[0]);
  }

  ok(!items.some((item) => typeof item !== 'string' && item.label === 'eamodio.gitlens'));
  const python = items.find(
    (item) => typeof item !== 'string' && item.label === 'ms-python.python',
  );
  ok(python);

  return Promise.resolve([python]);
}

function confirmNewProfile(message: string, options?: { detail?: string }, action?: string) {
  if (action === 'Register Profile') {
    ok(options?.detail?.includes('ms-python.debugpy'));
  } else if (action) {
    ok(message.includes('Python'));
    ok(options?.detail?.includes('eamodio.gitlens'));
    ok(options?.detail?.includes('ms-python.python'));
    ok(options?.detail?.includes('pyyupsk.code-loadout'));
  }

  return Promise.resolve(action);
}

function pickEditProfile(items: readonly (QuickPickItem | string)[], options: QuickPickOptions) {
  if (!options.canPickMany) {
    const chosen = items.includes('Edit Profile') ? 'Edit Profile' : 'Python';
    ok(items.includes(chosen));

    return Promise.resolve(chosen);
  }

  const extensions = items.filter((item): item is QuickPickItem => typeof item !== 'string');
  const python = extensions.find(({ label }) => label === 'ms-python.python');
  const debugpy = extensions.find(({ label }) => label === 'ms-python.debugpy');
  ok(python?.picked);
  ok(debugpy?.picked);
  ok(!extensions.some(({ label }) => label === 'eamodio.gitlens'));

  return Promise.resolve(
    extensions.filter(
      ({ label }) => label === 'ms-python.python' || label === 'editorconfig.editorconfig',
    ),
  );
}

function reviewProfileEdit(message: string, options?: { detail?: string }, action?: string) {
  if (action) {
    ok(message.includes('Python'));
    ok(options?.detail?.includes('editorconfig.editorconfig'));
    ok(options?.detail?.includes('ms-python.debugpy'));
  }

  return Promise.resolve(undefined);
}

async function acceptProfileEdit(message: string, options?: { detail?: string }, action?: string) {
  await reviewProfileEdit(message, options, action);

  return action;
}

function pickRemoval(items: readonly string[]) {
  const choice = items.includes('Remove from Code Loadout') ? 'Remove from Code Loadout' : 'Python';
  ok(items.includes(choice));

  return Promise.resolve(choice);
}

function confirmRemoval(message: string, options?: { detail?: string }, action?: string) {
  if (action) {
    ok(message.includes('Python'));
    ok(options?.detail?.includes('VS Code profile'));
    equal(action, 'Remove from Code Loadout');
  }

  return Promise.resolve(action);
}

function selectProjectExtensions(items: readonly QuickPickItem[], options: QuickPickOptions) {
  if (options.canPickMany) {
    ok(items.some(({ label, picked }) => label === 'oxc.oxc-vscode' && picked));
    const python = items.find(({ label }) => label === 'ms-python.python');
    ok(python);

    return Promise.resolve([python]);
  }

  const group = items.find(({ label }) => label === 'oxc');
  ok(group);

  return Promise.resolve(group);
}

async function verifyEditProjectExtensions(folder: string) {
  const file = join(folder, '.vscode', 'extension-groups.json');
  const moved = `${file}.bak`;
  const lintConfig = join(folder, '.oxlintrc.json');
  renameSync(file, moved);
  writeFileSync(lintConfig, '{}');
  const picker = mock.method(window, 'showQuickPick', () => Promise.resolve(undefined));
  const command = 'code-loadout.editProjectExtensions';

  try {
    await commands.executeCommand(command);
    equal(existsSync(file), false);

    picker.mock.mockImplementation(
      selectProjectExtensions as unknown as typeof window.showQuickPick,
    );
    await commands.executeCommand(command);
    deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
      version: 1,
      groups: { oxc: ['ms-python.python'] },
    });
  } finally {
    picker.mock.restore();
    renameSync(moved, file);
    rmSync(lintConfig);
  }

  console.log(
    'Edit Project Extensions preselects detected extensions and saves only after selection.',
  );
}
