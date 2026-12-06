import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { lock } from 'proper-lockfile';
import writeFileAtomic from 'write-file-atomic';
import { z } from 'zod';

import { EXTENSION_ID, readConfig } from '@/config/read';

export const PROJECT_CONFIG_PATH = '.vscode/extension-groups.json';

const PROJECT_SCHEMA = z.strictObject({
  version: z.literal(1),
  groups: z.record(z.string().min(1), z.array(EXTENSION_ID)),
});

export function readProjectConfig(folder: string) {
  return readConfig(join(folder, PROJECT_CONFIG_PATH), PROJECT_SCHEMA);
}

export async function saveProjectGroups(
  folder: string,
  groups: Record<string, string[]>,
  previous: ReturnType<typeof readProjectConfig>,
) {
  const file = join(folder, PROJECT_CONFIG_PATH);
  await mkdir(dirname(file), { recursive: true });

  const release = await lock(file, { realpath: false });

  try {
    if (JSON.stringify(readProjectConfig(folder)) !== JSON.stringify(previous)) {
      throw new Error('The project configuration changed. Open Edit Project Extensions again.');
    }

    const updated = PROJECT_SCHEMA.parse({ version: 1, groups });
    await writeFileAtomic(file, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  } finally {
    await release();
  }
}
