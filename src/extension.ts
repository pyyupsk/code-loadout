import { commands, type ExtensionContext, window, workspace } from 'vscode';

import { chooseBaseExtensions } from './base';
import { readUserConfig, resolveProject } from './config';
import { formatExplanation } from './explain';

export function activate(context: ExtensionContext) {
  const output = window.createOutputChannel('Code Loadout');
  const explain = commands.registerCommand('code-loadout.explainCurrentProject', async () => {
    const folders = workspace.workspaceFolders ?? [];

    if (folders.length === 0) {
      void window.showInformationMessage('Open a project folder to explain its loadout.');

      return;
    }

    const activeDocument = window.activeTextEditor?.document;
    const activeFolder = activeDocument
      ? workspace.getWorkspaceFolder(activeDocument.uri)
      : undefined;
    const folder =
      activeFolder ?? (folders.length === 1 ? folders[0] : await window.showWorkspaceFolderPick());

    if (!folder) {
      return;
    }

    if (folder.uri.scheme !== 'file') {
      void window.showInformationMessage('Code Loadout supports local project folders.');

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
  });

  const chooseBase = commands.registerCommand(
    'code-loadout.chooseBaseExtensions',
    chooseBaseExtensions,
  );
  context.subscriptions.push(output, explain, chooseBase);
}
