import { equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { commands, workspace } from 'vscode';

export async function run() {
  const [folder] = workspace.workspaceFolders ?? [];
  ok(folder, 'The fixture workspace should be open');

  const expected = readFileSync(join(folder.uri.fsPath, 'expected-loadout.txt'), 'utf8').trimEnd();
  const actual = await commands.executeCommand<string>('code-loadout.explainCurrentProject');

  equal(actual, expected);
  console.log('Explain Current Project matches the CLI output.');
}
