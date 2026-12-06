import { realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

import { EXTENSION_ID, readConfig } from '@/config/read';
import type { readUserConfig } from '@/config/user';

import { detectTooling } from './detect';

export const PROJECT_CONFIG_PATH = '.vscode/extension-groups.json';
const PROJECT_SCHEMA = z.strictObject({
  version: z.literal(1),
  groups: z.record(z.string().min(1), z.array(EXTENSION_ID)),
});
const PACKAGE_SCHEMA = z.object({
  scripts: z.record(z.string(), z.string()).default({}),
});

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
