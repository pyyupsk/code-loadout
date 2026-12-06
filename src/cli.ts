#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { resolveProject } from './config';
import { openProject } from './vscode';

const USAGE = [
  'Usage: code-loadout explain [--review] [--config <file>] [folder]',
  '       code-loadout open [--review] [--config <file>] [--code <executable>] [folder]',
].join('\n');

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

    return;
  }

  const [command, folder = '.'] = positionals;

  if ((command !== 'explain' && command !== 'open') || positionals.length > 2) {
    throw new Error(USAGE);
  }

  const project = resolveProject(folder, values);

  if (command === 'open') {
    const profile = openProject(project, values.code);
    console.log(`Requested VS Code profile "${profile}" for ${project.folder}`);

    return;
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
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
