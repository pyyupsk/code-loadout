import { window } from 'vscode';

import { readUserConfig, removeManagedProfile } from '@/config/user';
import { listDefaultExtensions, listProfileExtensions } from '@/vscode/cli';

import { editProfile } from './edit';
import { isEditableProfileName, prepareNamedProfile, promptProfileName } from './prepare';

async function removeProfile(profiles: string[]) {
  const action = 'Remove from Code Loadout';
  const name = await window.showQuickPick(profiles, { title: action });

  if (!name) {
    return;
  }

  const confirmed = await window.showInformationMessage(
    `Remove "${name}" from Code Loadout?`,
    {
      modal: true,
      detail:
        'Code Loadout will stop selecting it when opening projects. The VS Code profile and its extensions and settings will stay available in VS Code.',
    },
    action,
  );

  if (confirmed === action) {
    await removeManagedProfile(name);
    void window.showInformationMessage(`Removed "${name}" from Code Loadout.`);
  }
}

export async function manageProfiles(extensionId: string) {
  try {
    const { baseExtensions, profiles } = readUserConfig();
    const editable = profiles.filter(isEditableProfileName);
    const actions = ['New Profile'];

    if (editable.length > 0) {
      actions.push('Edit Profile');
    }

    if (profiles.length > 0) {
      actions.push('Remove from Code Loadout');
    }

    const action = await window.showQuickPick(actions, { title: 'Manage Profiles' });

    if (!action) {
      return;
    }

    if (action === 'Remove from Code Loadout') {
      await removeProfile(profiles);

      return;
    }

    const editing = action === 'Edit Profile';
    const name = editing
      ? await window.showQuickPick(editable, { title: 'Edit Profile' })
      : await promptProfileName('New Profile');

    if (!name) {
      return;
    }

    const [available, existing] = await Promise.all([
      listDefaultExtensions(),
      listProfileExtensions(name),
    ]);

    if (editing && !existing) {
      throw new Error(`VS Code profile "${name}" no longer exists.`);
    }

    const installed = new Set(existing);
    const items = [...new Set([...available, ...installed])]
      .filter((id) => !baseExtensions.includes(id))
      .toSorted()
      .map((label) => ({ label, picked: installed.has(label) }));
    const selection = await window.showQuickPick(items, {
      canPickMany: true,
      title: `Extensions for ${name}`,
      placeHolder: `${baseExtensions.length} base extensions will be included automatically`,
    });

    if (!selection) {
      return;
    }

    const expected = [...baseExtensions, ...selection.map(({ label }) => label)].toSorted();

    if (editing && existing) {
      await editProfile({ name, existing, expected, baseExtensions, extensionId });
    } else {
      await prepareNamedProfile(name, expected, { extensionId, acceptDependencies: true });
    }
  } catch (error) {
    void window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
