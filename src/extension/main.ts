import { commands, type ExtensionContext, window, workspace, type WorkspaceFolder } from 'vscode';

import { readUserConfig } from '@/config/user';
import { manageProfiles } from '@/extension/profiles/manage';
import { prepareProfile } from '@/extension/profiles/prepare';
import { formatExplanation } from '@/project/explain';
import { resolveProject } from '@/project/resolve';
import { openProject } from '@/vscode/cli';

import { chooseBaseExtensions } from './base';
import { editProjectExtensions } from './edit-project';
import { showStatusActions } from './status-actions';
import { createLoadoutStatus } from './status-bar';

async function selectProjectFolder(target?: WorkspaceFolder) {
  const folders = workspace.workspaceFolders ?? [];

  if (folders.length === 0) {
    void window.showInformationMessage('Open a project folder to use Code Loadout.');

    return;
  }

  const activeDocument = window.activeTextEditor?.document;
  const activeFolder = activeDocument
    ? workspace.getWorkspaceFolder(activeDocument.uri)
    : undefined;
  const folder =
    target ??
    activeFolder ??
    (folders.length === 1 ? folders[0] : await window.showWorkspaceFolderPick());

  if (!folder) {
    return;
  }

  if (folder.uri.scheme !== 'file') {
    void window.showInformationMessage('Code Loadout supports local project folders.');

    return;
  }

  return folder;
}

export function activate(context: ExtensionContext) {
  const extensionId = context.extension.id.toLowerCase();
  const output = window.createOutputChannel('Code Loadout');
  const explain = commands.registerCommand(
    'code-loadout.explainCurrentProject',
    async (target?: WorkspaceFolder) => {
      const folder = await selectProjectFolder(target);

      if (!folder) {
        return;
      }

      try {
        const project = resolveProject(folder.uri.fsPath, false, readUserConfig());
        const explanation = formatExplanation(project);
        output.clear();
        output.appendLine(explanation);
        output.show(true);

        return explanation;
      } catch (error) {
        void window.showErrorMessage(error instanceof Error ? error.message : String(error));
      }
    },
  );

  const chooseBase = commands.registerCommand(
    'code-loadout.chooseBaseExtensions',
    chooseBaseExtensions,
  );
  const prepare = commands.registerCommand(
    'code-loadout.prepareProfile',
    async (target?: WorkspaceFolder) => {
      const folder = await selectProjectFolder(target);

      if (!folder) {
        return;
      }

      try {
        await prepareProfile(
          resolveProject(folder.uri.fsPath, false, readUserConfig()),
          extensionId,
        );
      } catch (error) {
        void window.showErrorMessage(error instanceof Error ? error.message : String(error));
      }
    },
  );
  const switchProject = commands.registerCommand('code-loadout.switchProject', async () => {
    const [folder] =
      (await window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        openLabel: 'Switch Project',
        title: 'Choose a project folder',
      })) ?? [];

    if (!folder) {
      return;
    }

    if (folder.scheme !== 'file') {
      void window.showInformationMessage('Code Loadout supports local project folders.');

      return;
    }

    try {
      const user = readUserConfig();

      if (user.profiles.length === 0) {
        await commands.executeCommand('vscode.openFolder', folder, { forceReuseWindow: true });

        return;
      }

      await openProject(resolveProject(folder.fsPath, false, user), 'code', '--reuse-window');
    } catch (error) {
      void window.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  });
  const statusActions = commands.registerCommand(
    'code-loadout.showStatusActions',
    showStatusActions,
  );
  const manage = commands.registerCommand('code-loadout.manageProfiles', () =>
    manageProfiles(extensionId),
  );
  const editProject = commands.registerCommand(
    'code-loadout.editProjectExtensions',
    async (target?: WorkspaceFolder) => {
      const folder = await selectProjectFolder(target);

      if (!folder) {
        return;
      }

      try {
        await editProjectExtensions(folder);
      } catch (error) {
        void window.showErrorMessage(error instanceof Error ? error.message : String(error));
      }
    },
  );
  context.subscriptions.push(
    output,
    explain,
    chooseBase,
    prepare,
    switchProject,
    statusActions,
    manage,
    editProject,
    createLoadoutStatus(),
  );
}
