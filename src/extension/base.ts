import { window } from 'vscode';

import { readUserConfig, saveUserBase } from '@/config/user';
import { listDefaultExtensions } from '@/vscode/cli';

export async function chooseBaseExtensions() {
  try {
    const base = new Set(readUserConfig().baseExtensions);
    const installed = await listDefaultExtensions();
    const items = [...new Set([...installed, ...base])]
      .toSorted()
      .map((label) => ({ label, picked: base.has(label) }));

    const selected = await window.showQuickPick(items, {
      canPickMany: true,
      title: 'Code Loadout: Choose Base Extensions',
      placeHolder: 'Select extensions to include in every project',
    });

    if (!selected) {
      return;
    }

    await saveUserBase(selected.map(({ label }) => label));
    void window.showInformationMessage(
      `Code Loadout saved ${selected.length} extensions in your base.`,
    );
  } catch (error) {
    void window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
