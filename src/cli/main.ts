#!/usr/bin/env node
import { statSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { readUserConfig } from '@/config/user';
import { formatExplanation } from '@/project/explain';
import { resolveProject } from '@/project/resolve';
import { openProject, runCode } from '@/vscode/cli';

const USAGE = [
  'Usage: code-loadout explain [--review] [--config <file>] [folder]',
  '       code-loadout launch [--config <file>] [--code <executable>] -- [VS Code arguments]',
  '       code-loadout open [--review] [--config <file>] [--code <executable>] [folder]',
].join('\n');

async function requestOpen(project: ReturnType<typeof resolveProject>, code: string) {
  const profile = await openProject(project, code);
  console.log(`Requested VS Code profile "${profile}" for ${project.folder}`);
}

async function launch(args: string[], options: { code: string; config?: string; review: boolean }) {
  const [folder] = args;

  if (
    args.length !== 1 ||
    !folder ||
    folder.startsWith('-') ||
    !statSync(folder, { throwIfNoEntry: false })?.isDirectory()
  ) {
    return runCode(options.code, args);
  }

  const user = readUserConfig(options.config);

  if (user.profiles.length === 0) {
    return runCode(options.code, args);
  }

  await requestOpen(resolveProject(folder, options.review, user), options.code);

  return 0;
}

async function main(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      code: { type: 'string', default: 'code' },
      config: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      review: { type: 'boolean', default: false },
    },
  });

  if (values.help || positionals.length === 0) {
    console.log(USAGE);

    return 0;
  }

  const [command, folder = '.'] = positionals;

  if (command === 'launch') {
    return launch(positionals.slice(1), values);
  }

  if ((command !== 'explain' && command !== 'open') || positionals.length > 2) {
    throw new Error(USAGE);
  }

  const project = resolveProject(folder, values.review, readUserConfig(values.config));

  if (command === 'open') {
    await requestOpen(project, values.code);

    return 0;
  }

  console.log(formatExplanation(project));

  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
