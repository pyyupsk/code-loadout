import { unwatchFile, watchFile } from 'node:fs';

import { Disposable, RelativePattern, StatusBarAlignment, window, workspace } from 'vscode';

import { defaultUserConfigPath, readUserConfig } from '@/config/user';
import { TOOLING_CONFIG_FILES } from '@/project/detect';
import { PROJECT_CONFIG_PATH, resolveProject } from '@/project/resolve';

const PROJECT_FILES = [PROJECT_CONFIG_PATH, 'package.json', ...TOOLING_CONFIG_FILES];

function watch(pattern: RelativePattern, refresh: () => void) {
  const watcher = workspace.createFileSystemWatcher(pattern);

  return Disposable.from(
    watcher,
    watcher.onDidChange(refresh),
    watcher.onDidCreate(refresh),
    watcher.onDidDelete(refresh),
  );
}

export function statusProjectFolder() {
  const activeDocument = window.activeTextEditor?.document;
  const activeFolder = activeDocument
    ? workspace.getWorkspaceFolder(activeDocument.uri)
    : undefined;

  return activeFolder ?? workspace.workspaceFolders?.find(({ uri }) => uri.scheme === 'file');
}

export function createLoadoutStatus() {
  const item = window.createStatusBarItem('code-loadout.status', StatusBarAlignment.Right);
  item.name = 'Code Loadout';
  item.command = 'code-loadout.showStatusActions';

  let projectWatchers: Disposable[] = [];

  function refresh() {
    const folder = statusProjectFolder();

    if (folder?.uri.scheme !== 'file') {
      item.hide();

      return;
    }

    try {
      const project = resolveProject(folder.uri.fsPath, false, readUserConfig());
      const count = project.baseExtensions.length + project.projectExtensions.length;
      const groups = Object.entries(project.extensionGroups).map(
        ([name, extensions]) => `${name} (${new Set(extensions).size})`,
      );
      item.text = `$(layers) Loadout · ${count}`;
      item.tooltip = [
        `Project: ${project.folder}`,
        `Required extensions: ${count}`,
        `Base: ${project.baseExtensions.length}`,
        `Project additions: ${project.projectExtensions.length}`,
        `Groups: ${groups.join(', ') || 'none'}`,
        `Project source: ${project.source}`,
        `Base source: ${project.baseSource}`,
      ].join('\n');
    } catch (error) {
      item.text = '$(warning) Loadout · !';
      item.tooltip = error instanceof Error ? error.message : String(error);
    }

    item.show();
  }

  function watchProjects() {
    Disposable.from(...projectWatchers).dispose();
    projectWatchers = (workspace.workspaceFolders ?? [])
      .filter(({ uri }) => uri.scheme === 'file')
      .map((folder) => watch(new RelativePattern(folder, `{${PROJECT_FILES.join(',')}}`), refresh));
    refresh();
  }

  const userConfig = defaultUserConfigPath();
  watchFile(userConfig, { interval: 500, persistent: false }, refresh);
  watchProjects();

  return Disposable.from(
    item,
    new Disposable(() => unwatchFile(userConfig, refresh)),
    window.onDidChangeActiveTextEditor(refresh),
    workspace.onDidChangeWorkspaceFolders(watchProjects),
    new Disposable(() => Disposable.from(...projectWatchers).dispose()),
  );
}
