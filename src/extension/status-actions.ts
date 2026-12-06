import { statSync } from 'node:fs';

import { commands, Position, Uri, window, workspace, WorkspaceEdit } from 'vscode';

import { readUserConfig } from '@/config/user';
import { PROJECT_CONFIG_PATH } from '@/project/config';
import { resolveProject } from '@/project/resolve';

import { statusProjectFolder } from './status-bar';

async function openProjectConfig(folder: Uri) {
  const file = Uri.joinPath(folder, PROJECT_CONFIG_PATH);

  if (statSync(file.fsPath, { throwIfNoEntry: false })) {
    await window.showTextDocument(file);

    return;
  }

  const document = await workspace.openTextDocument(file.with({ scheme: 'untitled' }));

  if (document.getText() === '') {
    const { extensionGroups } = resolveProject(folder.fsPath, false, readUserConfig());
    const content = JSON.stringify({ version: 1, groups: extensionGroups }, null, 2);
    const edit = new WorkspaceEdit();
    edit.insert(document.uri, new Position(0, 0), `${content}\n`);

    if (!(await workspace.applyEdit(edit))) {
      throw new Error('VS Code could not fill in the project config draft.');
    }
  }

  await window.showTextDocument(document);
}

export async function showStatusActions() {
  const folder = statusProjectFolder();

  if (folder?.uri.scheme !== 'file') {
    return;
  }

  const actions = [
    {
      label: 'Explain Current Project',
      run: () => commands.executeCommand('code-loadout.explainCurrentProject', folder),
    },
    {
      label: 'Choose Base Extensions',
      run: () => commands.executeCommand('code-loadout.chooseBaseExtensions'),
    },
    {
      label: 'Open Project Config',
      run: () => openProjectConfig(folder.uri),
    },
    {
      label: 'Edit Project Extensions',
      run: () => commands.executeCommand('code-loadout.editProjectExtensions', folder),
    },
    {
      label: 'Prepare Profile',
      run: () => commands.executeCommand('code-loadout.prepareProfile', folder),
    },
    {
      label: 'Manage Profiles',
      run: () => commands.executeCommand('code-loadout.manageProfiles'),
    },
    {
      label: 'Switch Project',
      run: () => commands.executeCommand('code-loadout.switchProject'),
    },
  ];
  const selected = await window.showQuickPick(actions, { title: `Code Loadout · ${folder.name}` });

  try {
    await selected?.run();
  } catch (error) {
    void window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
