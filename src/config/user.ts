import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import envPaths from 'env-paths';
import { lock } from 'proper-lockfile';
import writeFileAtomic from 'write-file-atomic';
import { z } from 'zod';

import { EXTENSION_ID, readConfig } from './read';

const USER_SCHEMA = z.strictObject({
  version: z.literal(1),
  base: z.array(EXTENSION_ID),
  profiles: z.array(z.string().trim().min(1)).default([]),
});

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
