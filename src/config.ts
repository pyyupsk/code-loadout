import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import envPaths from 'env-paths';
import { z } from 'zod';

import { detectTooling } from './detect';

const PROJECT_CONFIG_PATH = '.vscode/extension-groups.json';
const EXTENSION_ID = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/i, {
    error: ({ input }) => `Expected publisher.extension, got ${JSON.stringify(input)}`,
  })
  .transform((id) => id.toLowerCase());
const PROJECT_SCHEMA = z.strictObject({
  version: z.literal(1),
  groups: z.record(z.string().min(1), z.array(EXTENSION_ID)),
});
const USER_SCHEMA = z.strictObject({
  version: z.literal(1),
  base: z.array(EXTENSION_ID),
  profiles: z.array(z.string().trim().min(1)).default([]),
});
const PACKAGE_SCHEMA = z.object({
  scripts: z.record(z.string(), z.string()).default({}),
});

function readConfig<Schema extends z.ZodType>(file: string, schema: Schema) {
  let text: string;

  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }

    throw error;
  }

  let data: unknown;

  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON in ${file}`, { cause: error });
  }

  const result = schema.safeParse(data);

  if (!result.success) {
    const issues = result.error.issues.map(
      ({ path, message }) => `  ${path.join('.') || 'config'}: ${message}`,
    );

    throw new Error(`Invalid config in ${file}\n${issues.join('\n')}`);
  }

  return result.data;
}

export function resolveProject(path: string, options: { review: boolean; config?: string }) {
  const folder = realpathSync(path);

  if (!statSync(folder).isDirectory()) {
    throw new Error(`Expected a project folder: ${folder}`);
  }

  const userFile =
    options.config === undefined
      ? join(envPaths('code-loadout', { suffix: '' }).config, 'config.json')
      : resolve(options.config);
  const user = readConfig(userFile, USER_SCHEMA);

  if (!user && options.config !== undefined) {
    throw new Error(`User config not found: ${userFile}`);
  }

  const project = options.review
    ? undefined
    : readConfig(join(folder, PROJECT_CONFIG_PATH), PROJECT_SCHEMA);
  const detected =
    options.review || project
      ? undefined
      : detectTooling(
          folder,
          readConfig(join(folder, 'package.json'), PACKAGE_SCHEMA)?.scripts ?? {},
        );
  const extensionGroups = project?.groups ?? detected?.groups ?? {};
  const base = new Set(user?.base);
  const projectExtensions = new Set(
    Object.values(extensionGroups)
      .flat()
      .filter((id) => !base.has(id)),
  );
  let source = `No ${PROJECT_CONFIG_PATH}; using the base`;

  if (options.review) {
    source = 'Review mode; using the base';
  } else if (project) {
    source = PROJECT_CONFIG_PATH;
  } else if (detected && detected.evidence.length > 0) {
    source = `Detected tooling from ${detected.evidence.join(', ')}`;
  }

  return {
    folder,
    source,
    baseSource: user ? userFile : 'No user config; using an empty base',
    groups: Object.keys(extensionGroups),
    profiles: [...new Set(user?.profiles)],
    baseExtensions: [...base],
    projectExtensions: [...projectExtensions],
  };
}
