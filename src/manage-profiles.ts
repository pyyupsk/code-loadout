import { window } from 'vscode';

import { readUserConfig } from './config';
import { prepareNamedProfile, promptProfileName } from './profile';
import { listDefaultExtensions, listProfileExtensions } from './vscode';

export async function manageProfiles(extensionId: string) {
  const action = await window.showQuickPick(['New Profile'], { title: 'Manage Profiles' });

  if (action !== 'New Profile') {
    return;
  }

  try {
    const name = await promptProfileName('New Profile');

    if (!name) {
      return;
    }

    const { baseExtensions } = readUserConfig();
    const [available, existing] = await Promise.all([
      listDefaultExtensions(),
      listProfileExtensions(name),
    ]);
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

    await prepareNamedProfile(
      name,
      [...baseExtensions, ...selection.map(({ label }) => label)].toSorted(),
      { extensionId, acceptDependencies: true },
    );
  } catch (error) {
    void window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
