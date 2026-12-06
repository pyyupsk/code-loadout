import { ProgressLocation, window } from 'vscode';

import { updateManagedProfileExtensions } from '@/config/user';
import {
  installProfileExtensions,
  listProfileExtensions,
  uninstallProfileExtensions,
} from '@/vscode/cli';

import { selectCodeLoadoutVsix } from './prepare';

type ProfileEdit = {
  name: string;
  existing: string[];
  expected: string[];
  baseExtensions: string[];
  extensionId: string;
};

function sameExtensions(first: string[], second: string[]) {
  return first.length === second.length && first.every((id) => second.includes(id));
}

async function requireProfile(name: string) {
  const installed = await listProfileExtensions(name);

  if (!installed) {
    throw new Error(`VS Code profile "${name}" no longer exists.`);
  }

  return installed;
}

function requireExtensions(installed: string[], expected: string[]) {
  const missing = expected.filter((id) => !installed.includes(id));

  if (missing.length > 0) {
    throw new Error(`Profile is missing extensions: ${missing.join(', ')}.`);
  }
}

export async function editProfile(edit: ProfileEdit) {
  const { name, existing, expected, baseExtensions, extensionId } = edit;
  const add = expected.filter((id) => !existing.includes(id));
  const remove = existing.filter((id) => !expected.includes(id));

  if (add.length === 0 && remove.length === 0) {
    return;
  }

  const action = 'Apply Changes';
  const confirmed = await window.showInformationMessage(
    `Edit profile "${name}"?`,
    {
      modal: true,
      detail: `Add:\n${add.join('\n') || '(none)'}\n\nRemove from this profile:\n${remove.join('\n') || '(none)'}`,
    },
    action,
  );

  if (confirmed !== action) {
    return;
  }

  const vsix = add.includes(extensionId) ? await selectCodeLoadoutVsix() : undefined;

  if (add.includes(extensionId) && !vsix) {
    return;
  }

  let updated = false;

  await window.withProgress(
    { location: ProgressLocation.Notification, title: `Updating profile "${name}"` },
    async () => {
      await updateManagedProfileExtensions(name, async (base) => {
        const current = await requireProfile(name);

        if (!sameExtensions(base, baseExtensions) || !sameExtensions(current, existing)) {
          throw new Error(
            'The base or profile extensions changed. Reopen Edit Profile to review the current list.',
          );
        }

        await installProfileExtensions(
          name,
          add.map((id) => (id === extensionId && vsix ? vsix : id)),
        );

        const installed = await requireProfile(name);
        requireExtensions(installed, expected);

        const additional = installed.filter((id) => !expected.includes(id) && !remove.includes(id));

        if (additional.length > 0) {
          const keep = 'Keep and Continue';
          const reviewed = await window.showInformationMessage(
            `VS Code added extensions to "${name}".`,
            {
              modal: true,
              detail: `Keep these extensions and continue with the planned removals?\n\n${additional.join('\n')}`,
            },
            keep,
          );

          if (reviewed !== keep) {
            return;
          }
        }

        await uninstallProfileExtensions(name, remove);

        const final = await requireProfile(name);
        const desired = [...expected, ...additional];
        requireExtensions(final, desired);

        const remaining = final.filter((id) => !desired.includes(id));

        if (remaining.length > 0) {
          throw new Error(`Profile still has extra extensions: ${remaining.join(', ')}.`);
        }

        updated = true;
      });
    },
  );

  if (updated) {
    void window.showInformationMessage(`Profile "${name}" was updated.`);
  }
}
