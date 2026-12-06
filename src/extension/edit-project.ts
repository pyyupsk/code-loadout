import { Uri, window, workspace, type WorkspaceFolder } from 'vscode';

import { readUserConfig } from '@/config/user';
import { PROJECT_CONFIG_PATH, readProjectConfig, saveProjectGroups } from '@/project/config';
import { resolveProject } from '@/project/resolve';
import { listDefaultExtensions } from '@/vscode/cli';

function ensureConfigSaved(folder: Uri) {
  const file = Uri.joinPath(folder, PROJECT_CONFIG_PATH);

  if (
    workspace.textDocuments.some(
      (document) => document.isDirty && document.uri.fsPath === file.fsPath,
    )
  ) {
    throw new Error('Save or close the project configuration draft before editing extensions.');
  }
}

export async function editProjectExtensions(folder: WorkspaceFolder) {
  ensureConfigSaved(folder.uri);

  const previous = readProjectConfig(folder.uri.fsPath);
  const project = resolveProject(folder.uri.fsPath, false, readUserConfig());
  const groups = project.extensionGroups;
  const groupItems = Object.entries(groups).map(([name, ids]) => ({
    label: name,
    description: `${ids.length} extensions`,
    name,
  }));
  const picked = await window.showQuickPick(
    [...groupItems, { label: '$(add) New Group', description: '', name: undefined }],
    { title: `Edit Project Extensions · ${folder.name}`, placeHolder: 'Choose an extension group' },
  );

  if (!picked) {
    return;
  }

  const group =
    picked.name ??
    (
      await window.showInputBox({
        title: 'New Extension Group',
        prompt: 'Enter a group name for this project',
        validateInput: (value) =>
          !value.trim() || Object.hasOwn(groups, value.trim())
            ? 'Enter a new group name.'
            : undefined,
      })
    )?.trim();

  if (!group) {
    return;
  }

  const current = new Set(Object.hasOwn(groups, group) ? groups[group] : undefined);
  const available = await listDefaultExtensions();
  const items = [...new Set([...available, ...current])]
    .filter((id) => current.has(id) || !project.baseExtensions.includes(id))
    .toSorted()
    .map((label) => ({ label, picked: current.has(label) }));
  const selected = await window.showQuickPick(items, {
    canPickMany: true,
    title: `Extensions in ${group}`,
    placeHolder: 'Select project extensions, then press Enter to save',
  });

  if (!selected) {
    return;
  }

  ensureConfigSaved(folder.uri);
  await saveProjectGroups(
    project.folder,
    { ...groups, [group]: selected.map(({ label }) => label) },
    previous,
  );
}
