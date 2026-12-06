import { ProgressLocation, window } from 'vscode';

import { savePreparedProfile } from '@/config/user';
import type { resolveProject } from '@/project/resolve';
import { createProfile, installProfileExtensions, listProfileExtensions } from '@/vscode/cli';

function extraExtensions(installed: string[], expected: string[]) {
  const extra = installed.filter((id) => !expected.includes(id));

  if (extra.length > 0) {
    throw new Error(
      `Profile contains extra extensions: ${extra.join(', ')}. Choose another profile name.`,
    );
  }
}

export function isEditableProfileName(name: string) {
  return Boolean(name) && !/^-|^default$/i.test(name) && !/[\r\n\0]/u.test(name);
}

export async function selectCodeLoadoutVsix() {
  const [file] =
    (await window.showOpenDialog({
      title: 'Select the Code Loadout VSIX for this profile',
      openLabel: 'Use VSIX',
      filters: { 'VS Code Extension': ['vsix'] },
    })) ?? [];

  if (file && file.scheme !== 'file') {
    throw new Error('Select a local Code Loadout VSIX file.');
  }

  return file?.fsPath;
}

export async function promptProfileName(title: string) {
  const entered = await window.showInputBox({
    title,
    prompt: 'Enter a name for the VS Code profile',
    validateInput: (value) =>
      !isEditableProfileName(value.trim())
        ? 'Enter a profile name other than Default. Start the name with a character other than a dash.'
        : undefined,
  });

  return entered?.trim();
}

export async function prepareNamedProfile(
  name: string,
  expected: string[],
  {
    extensionId,
    acceptDependencies = false,
  }: { extensionId: string; acceptDependencies?: boolean },
) {
  const installed = await listProfileExtensions(name);
  extraExtensions(installed ?? [], expected);

  let localVsix: string | undefined;

  if (expected.includes(extensionId) && !installed?.includes(extensionId)) {
    localVsix = await selectCodeLoadoutVsix();

    if (!localVsix) {
      return;
    }
  }

  const action = 'Prepare Profile';
  const description = installed
    ? 'Install any missing extensions and register this profile.'
    : 'Open an empty VS Code window to create the profile, then install its extensions.';
  const confirmed = await window.showInformationMessage(
    `Prepare profile "${name}"?`,
    { modal: true, detail: `${description}\n\nExtensions:\n${expected.join('\n') || '(none)'}` },
    action,
  );

  if (confirmed !== action) {
    return;
  }

  let registered = false;

  await window.withProgress(
    { location: ProgressLocation.Notification, title: `Preparing profile "${name}"` },
    async () => {
      await savePreparedProfile(name, async () => {
        const current = (await listProfileExtensions(name)) ?? (await createProfile(name));
        extraExtensions(current, expected);
        await installProfileExtensions(
          name,
          expected
            .filter((id) => !current.includes(id))
            .map((id) => (id === extensionId && localVsix ? localVsix : id)),
        );

        const verified = await listProfileExtensions(name);

        if (!verified) {
          throw new Error(`VS Code could not verify profile "${name}".`);
        }

        const missing = expected.filter((id) => !verified.includes(id));

        if (missing.length > 0) {
          throw new Error(`Profile is missing extensions: ${missing.join(', ')}.`);
        }

        if (!acceptDependencies) {
          extraExtensions(verified, expected);
        }

        const added = verified.filter((id) => !expected.includes(id));

        if (added.length > 0) {
          const keep = 'Register Profile';
          const keepConfirmed = await window.showInformationMessage(
            `VS Code added extensions to "${name}".`,
            {
              modal: true,
              detail: `Keep these extensions and register the profile?\n\n${added.join('\n')}`,
            },
            keep,
          );

          if (keepConfirmed !== keep) {
            return false;
          }
        }

        registered = true;

        return true;
      });
    },
  );

  if (registered) {
    void window.showInformationMessage(`Profile "${name}" is ready.`);
  }
}

export async function prepareProfile(
  project: ReturnType<typeof resolveProject>,
  extensionId: string,
) {
  const name = await promptProfileName('Prepare Profile');

  if (name) {
    await prepareNamedProfile(
      name,
      [...project.baseExtensions, ...project.projectExtensions].toSorted(),
      { extensionId },
    );
  }
}
