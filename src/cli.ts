#!/usr/bin/env node
import { statSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { readUserConfig, resolveProject } from './config';
import { openProject, runCode } from './vscode';

const USAGE = [
  'Usage: code-loadout explain [--review] [--config <file>] [folder]',
  '       code-loadout launch [--config <file>] [--code <executable>] -- [VS Code arguments]',
  '       code-loadout open [--review] [--config <file>] [--code <executable>] [folder]',
].join('\n');

function requestOpen(project: ReturnType<typeof resolveProject>, code: string) {
  const profile = openProject(project, code);
  console.log(`Requested VS Code profile "${profile}" for ${project.folder}`);
}

function launch(args: string[], options: { code: string; config?: string; review: boolean }) {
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

  requestOpen(resolveProject(folder, options.review, user), options.code);

  return 0;
}

function main(args: string[]) {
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
    requestOpen(project, values.code);

    return 0;
  }

  const lines = [
    `Project: ${project.folder}`,
    `Source: ${project.source}`,
    `Base source: ${project.baseSource}`,
    '',
    `Base extensions (${project.baseExtensions.length}):`,
    ...project.baseExtensions.map((id) => `  ${id}`),
    '',
    `Project groups: ${project.groups.join(', ') || 'none'}`,
  ];

  if (project.projectExtensions.length > 0) {
    lines.push(
      `Project extensions (${project.projectExtensions.length}):`,
      ...project.projectExtensions.map((id) => `  ${id}`),
    );
  }

  console.log(lines.join('\n'));

  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
