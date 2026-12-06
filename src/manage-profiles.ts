import { window } from 'vscode';

import { readUserConfig } from './config';
import { editProfile } from './edit-profile';
import { isEditableProfileName, prepareNamedProfile, promptProfileName } from './profile';
import { listDefaultExtensions, listProfileExtensions } from './vscode';

export async function manageProfiles(extensionId: string) {
  try {
    const { baseExtensions, profiles } = readUserConfig();
    const editable = profiles.filter(isEditableProfileName);
    const action = await window.showQuickPick(
      editable.length > 0 ? ['New Profile', 'Edit Profile'] : ['New Profile'],
      { title: 'Manage Profiles' },
    );

    if (!action) {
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
