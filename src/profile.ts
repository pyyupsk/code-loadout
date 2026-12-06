import { ProgressLocation, window } from 'vscode';

import { type resolveProject, savePreparedProfile } from './config';
import { createProfile, installProfileExtensions, listProfileExtensions } from './vscode';

function extraExtensions(installed: string[], expected: string[]) {
  const extra = installed.filter((id) => !expected.includes(id));

  if (extra.length > 0) {
    throw new Error(
      `Profile contains extra extensions: ${extra.join(', ')}. Choose another profile name.`,
    );
  }
}

export async function prepareProfile(project: ReturnType<typeof resolveProject>) {
  const entered = await window.showInputBox({
    title: 'Prepare Profile',
    prompt: 'Enter a name for the VS Code profile',
    validateInput: (value) =>
      !value.trim() || /^-|^default$/i.test(value.trim()) || /[\r\n\0]/u.test(value)
        ? 'Enter a profile name other than Default. Start the name with a character other than a dash.'
        : undefined,
  });

  if (entered === undefined) {
    return;
  }

  const name = entered.trim();
  const expected = [...project.baseExtensions, ...project.projectExtensions].toSorted();
  const installed = await listProfileExtensions(name);
  extraExtensions(installed ?? [], expected);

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

  await window.withProgress(
    { location: ProgressLocation.Notification, title: `Preparing profile "${name}"` },
    async () => {
      await savePreparedProfile(name, async () => {
        const current = (await listProfileExtensions(name)) ?? (await createProfile(name));
        extraExtensions(current, expected);
        await installProfileExtensions(
          name,
          expected.filter((id) => !current.includes(id)),
        );

        const verified = await listProfileExtensions(name);

        if (!verified) {
          throw new Error(`VS Code could not verify profile "${name}".`);
        }

        extraExtensions(verified, expected);

        const missing = expected.filter((id) => !verified.includes(id));

        if (missing.length > 0) {
          throw new Error(`Profile is missing extensions: ${missing.join(', ')}.`);
        }
      });
    },
  );

  void window.showInformationMessage(`Profile "${name}" is ready.`);
}
