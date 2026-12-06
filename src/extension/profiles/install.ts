import { window } from 'vscode';

import { installProfileExtensions } from '@/vscode/cli';

function isExtensionNotFound(error: unknown, id: string) {
  if (!(error instanceof Error) || !('code' in error) || error.code !== 1) {
    return false;
  }

  const expected = `Extension '${id}' not found.`.toLowerCase();

  return ['stdout' in error && error.stdout, 'stderr' in error && error.stderr].some(
    (output) =>
      typeof output === 'string' &&
      output.split(/\r?\n/).some((line) => line.trim().toLowerCase() === expected),
  );
}

async function installCodeLoadout(profile: string, id: string) {
  try {
    await installProfileExtensions(profile, [id]);

    return true;
  } catch (error) {
    if (!isExtensionNotFound(error, id)) {
      throw error;
    }
  }

  const [file] =
    (await window.showOpenDialog({
      title: 'Select the Code Loadout VSIX for this profile',
      openLabel: 'Use VSIX',
      filters: { 'VS Code Extension': ['vsix'] },
    })) ?? [];

  if (!file) {
    return false;
  }

  if (file.scheme !== 'file') {
    throw new Error('Select a local Code Loadout VSIX file.');
  }

  await installProfileExtensions(profile, [file.fsPath]);

  return true;
}

export async function installManagedExtensions(
  profile: string,
  ids: string[],
  extensionId: string,
) {
  if (ids.includes(extensionId) && !(await installCodeLoadout(profile, extensionId))) {
    return false;
  }

  await installProfileExtensions(
    profile,
    ids.filter((id) => id !== extensionId),
  );

  return true;
}
