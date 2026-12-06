import { statSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'shell-quote';

const TOOLING = {
  oxc: {
    files: ['.oxlintrc.json', '.oxlintrc.jsonc', '.oxfmtrc.json', '.oxfmtrc.jsonc'],
    commands: ['oxlint', 'oxfmt'],
    extension: 'oxc.oxc-vscode',
  },
  biome: {
    files: ['biome.json', 'biome.jsonc'],
    commands: ['biome', '@biomejs/biome'],
    extension: 'biomejs.biome',
  },
};

export const TOOLING_CONFIG_FILES = Object.values(TOOLING).flatMap((tool) => tool.files);

const TASK_NAME = /^(lint|format|fmt|check)(?:[:-]|$)/;
const COMMAND_SEPARATORS = new Set(['&&', '||', ';', '|', '|&', '&']);
const RUNNERS = [
  ['bunx'],
  ['npx'],
  ['bun', 'x'],
  ['npm', 'exec'],
  ['pnpm', 'exec'],
  ['pnpm', 'dlx'],
  ['yarn', 'exec'],
  ['yarn', 'dlx'],
];
const RUNNER_FLAGS = new Set(['--', '-y', '--yes', '--bun', '--no-install']);

function commandName(args: string[]) {
  const runner = RUNNERS.find((prefix) => prefix.every((part, index) => args[index] === part));
  const command = runner
    ? args.slice(runner.length).find((part) => !RUNNER_FLAGS.has(part))
    : args[0];

  return command?.replace(/@[^@/]+$/, '') ?? '';
}

function scriptCommands(script: string) {
  let tokens: ReturnType<typeof parse>;

  try {
    tokens = parse(script, {});
  } catch {
    return [];
  }

  const commands: string[] = [];
  let args: string[] = [];

  for (const token of tokens) {
    if (typeof token === 'string') {
      args.push(token);
    } else if ('op' in token && COMMAND_SEPARATORS.has(token.op)) {
      commands.push(commandName(args));
      args = [];
    }
  }

  commands.push(commandName(args));

  return commands;
}

export function detectTooling(folder: string, scripts: Record<string, string>) {
  const tasks = Object.entries(scripts)
    .filter(([name]) => TASK_NAME.test(name))
    .map(([name, script]) => ({ name, commands: scriptCommands(script) }));
  const groups: Record<string, string[]> = {};
  const evidence = new Set<string>();

  for (const [name, tool] of Object.entries(TOOLING)) {
    const files = tool.files.filter((file) =>
      statSync(join(folder, file), { throwIfNoEntry: false })?.isFile(),
    );
    const matchingTasks = tasks.filter(({ commands }) =>
      commands.some((command) => tool.commands.includes(command)),
    );

    if (files.length === 0 && matchingTasks.length === 0) {
      continue;
    }

    groups[name] = [tool.extension];

    for (const file of files) {
      evidence.add(file);
    }

    for (const { name: task } of matchingTasks) {
      evidence.add(`package.json scripts.${task}`);
    }
  }

  return { groups, evidence: [...evidence] };
}
