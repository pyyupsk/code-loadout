import { readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import envPaths from 'env-paths';
import { lock } from 'proper-lockfile';
import writeFileAtomic from 'write-file-atomic';
import { z } from 'zod';

import { detectTooling } from './detect';

export const PROJECT_CONFIG_PATH = '.vscode/extension-groups.json';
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

export function defaultUserConfigPath() {
  return join(envPaths('code-loadout', { suffix: '' }).config, 'config.json');
}

export function readUserConfig(config?: string) {
  const userFile = config === undefined ? defaultUserConfigPath() : resolve(config);
  const user = readConfig(userFile, USER_SCHEMA);

  if (!user && config !== undefined) {
    throw new Error(`User config not found: ${userFile}`);
  }

  return {
    baseExtensions: [...new Set(user?.base)],
    baseSource: user ? userFile : 'No user config; using an empty base',
    profiles: [...new Set(user?.profiles)],
  };
}

async function updateUserConfig(
  update: (
    current: z.infer<typeof USER_SCHEMA>,
  ) => Promise<z.infer<typeof USER_SCHEMA> | undefined>,
) {
  const file = defaultUserConfigPath();
  await mkdir(dirname(file), { recursive: true });

  const release = await lock(file, {
    realpath: false,
    retries: { retries: 5, minTimeout: 100, maxTimeout: 500 },
  });

  try {
    const current = readConfig(file, USER_SCHEMA) ?? { version: 1, base: [], profiles: [] };
    const updated = await update(current);

    if (updated) {
      await writeFileAtomic(
        file,
        `${JSON.stringify(USER_SCHEMA.parse(updated), null, 2)}\n`,
        'utf8',
      );
    }
  } finally {
    await release();
  }
}

export async function saveUserBase(base: string[]) {
  await updateUserConfig(async (current) => ({ ...current, base }));
}

export async function savePreparedProfile(profile: string, prepare: () => Promise<boolean>) {
  await updateUserConfig(async (current) => {
    if (!(await prepare())) {
      return undefined;
    }

    return { ...current, profiles: [...new Set([...current.profiles, profile])] };
  });
}

export async function removeManagedProfile(name: string) {
  await updateUserConfig(async (current) =>
    current.profiles.includes(name)
      ? { ...current, profiles: current.profiles.filter((profile) => profile !== name) }
      : undefined,
  );
}

export async function updateManagedProfileExtensions(
  name: string,
  update: (base: string[]) => Promise<void>,
) {
  await updateUserConfig(async (current) => {
    if (!current.profiles.includes(name)) {
      throw new Error(`Profile "${name}" is no longer managed by Code Loadout.`);
    }

    await update([...new Set(current.base)]);

    return undefined;
  });
}

export function resolveProject(
  path: string,
  review: boolean,
  user: ReturnType<typeof readUserConfig>,
) {
  const folder = realpathSync(path);

  if (!statSync(folder).isDirectory()) {
    throw new Error(`Expected a project folder: ${folder}`);
  }

  const project = review
    ? undefined
    : readConfig(join(folder, PROJECT_CONFIG_PATH), PROJECT_SCHEMA);
  const detected =
    review || project
      ? undefined
      : detectTooling(
          folder,
          readConfig(join(folder, 'package.json'), PACKAGE_SCHEMA)?.scripts ?? {},
        );
  const extensionGroups = project?.groups ?? detected?.groups ?? {};
  const base = new Set(user.baseExtensions);
  const projectExtensions = new Set(
    Object.values(extensionGroups)
      .flat()
      .filter((id) => !base.has(id)),
  );
  let source = `No ${PROJECT_CONFIG_PATH}; using the base`;

  if (review) {
    source = 'Review mode; using the base';
  } else if (project) {
    source = PROJECT_CONFIG_PATH;
  } else if (detected && detected.evidence.length > 0) {
    source = `Detected tooling from ${detected.evidence.join(', ')}`;
  }

  return {
    folder,
    source,
    groups: Object.keys(extensionGroups),
    extensionGroups,
    ...user,
    projectExtensions: [...projectExtensions],
  };
}
