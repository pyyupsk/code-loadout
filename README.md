# Code Loadout

Open projects with a VS Code profile that matches their extensions.

## Usage

```sh
bun install
bun run code-loadout explain .
bun run code-loadout explain --review .
```

Add `.vscode/extension-groups.json` to a project. Give each group a name
and list its VS Code extension IDs so anyone can use the same project groups.

```json
{
  "version": 1,
  "groups": {
    "astro": ["astro-build.astro-vscode"],
    "tooling": ["oxc.oxc-vscode"]
  }
}
```

## Personal base

On Linux, put extensions you want in every project in
`~/.config/code-loadout/config.json` or
`$XDG_CONFIG_HOME/code-loadout/config.json` if you set that variable.
Pass `--config <file>` to use another file.

```json
{
  "version": 1,
  "base": ["editorconfig.editorconfig"]
}
```

A new user starts with an empty base. The project groups still work without
a personal config. Review mode uses the personal base alone.

When a project has no groups file, Code Loadout looks for Oxc and Biome
config files and commands in its `package.json` lint, format, or check
scripts. It reads the scripts without running them. An explicit groups
file takes priority, including one with an empty `groups` object.

## Open in VS Code

Run **Code Loadout: Prepare Profile** in VS Code to set up a profile for the
current project. For manual setup, create profiles in VS Code, install the
extensions shown by `explain`, and add the profile names to your user config
in the order you want to check them:

```json
{
  "version": 1,
  "base": ["editorconfig.editorconfig"],
  "profiles": ["Review", "Astro"]
}
```

```sh
bun run code-loadout open .
bun run code-loadout open --review .
```

`open` picks the first profile whose installed extensions exactly match
the base and project extensions. It checks that the profile exists before
opening the folder. Leave optional extensions in another profile.

VS Code's CLI reports installed extensions. Keep the extensions enabled in
the profiles you use here. If the folder is already open, close its window
before running `open` with a different profile.

The CLI uses `code` from `PATH`. Pass `--code <executable>` to select another
VS Code CLI. For a standalone CLI build, run `bun run build` and execute
`node dist/code-loadout.js` with Node.js 24 or later.

## Use `code .` from your shell

Build and link the CLI locally:

```sh
bun run build
bun link
```

With the Bun bin directory on your PATH, add this function to your Zsh
or Bash config:

```sh
code() {
  command code-loadout launch -- "$@"
}
```

A single folder uses profile selection when your user config lists
managed profiles. Other calls, including `code --diff`, `code --wait`,
`code --profile` and individual files, pass through to VS Code.
Use `command code .` to bypass the shell function for a call.

## Code Loadout commands in VS Code

The status bar shows the number of required extensions for the current local
project. Hover over **Loadout · N** to see the project, config source, and counts.
In a multi-root workspace, the status follows the active editor's folder and
uses the first local folder when no editor identifies one.

Click **Loadout · N** to explain the project, choose base extensions, open the
project config, prepare or manage profiles, or switch projects. If the config file is
missing, **Open Project Config** opens a draft with the detected groups. Save
the draft to apply those groups to the project.

Open this repository in VS Code and run **Run Extension** from the Run and
Debug panel. In the Extension Development Host, open a local project and
run **Code Loadout: Explain Current Project** from the Command Palette.
The **Code Loadout** output channel shows the same report as the CLI.

Run **Code Loadout: Choose Base Extensions** to edit your personal base.
The picker lists extensions installed in the Default profile and includes
your current base selections. It uses the VS Code `code` command on your
PATH. Saving keeps your configured profile names. Press Escape to cancel.

Run **Code Loadout: Prepare Profile** to preview the base and project extensions
before making changes. Confirm to create the profile in an empty VS Code window
or install missing extensions in an existing profile. Code Loadout saves the
profile name only after the installed extensions match the preview. If an
extension pack adds extra extensions, review the profile in VS Code before
running Prepare Profile again.

Run **Code Loadout: Manage Profiles** from the Command Palette or status bar
to create a profile from any local window. Choose **New Profile**, name it,
and select additional extensions from the Default profile. Base extensions
are included automatically. Review the final list before creating the
profile. If it includes Code Loadout, select the local Code Loadout VSIX
when prompted. If VS Code installs extra dependencies, confirm the final
list to register the profile. Canceling that confirmation leaves the VS Code
profile available for inspection.

In **Manage Profiles → Edit Profile**, select a managed profile. Its current
extensions are already selected, and Base extensions stay included. Review the
list of additions and removals before applying changes. Code Loadout installs
additions first. If you cancel a second prompt about extra dependencies, those
additions stay installed and planned removals do not run.

In **Manage Profiles → Remove from Code Loadout**, select a profile to remove
from automatic selection. You can still open it from VS Code's **Profiles**
view. Use **Delete Profile** there if you also want to delete it from VS Code.

Run **Code Loadout: Switch Project** and select a local folder. Code Loadout
requests the active VS Code window with the first configured profile that
matches the selected project's loadout. Close any other window for the target
folder before switching to a different profile. If no profile matches, use
**Prepare Profile** from that project to set one up.

## Install the VS Code extension

Download the VSIX from the **code-loadout-vsix** artifact in GitHub Actions,
or build it with `bun install --frozen-lockfile` and
`bun run package:extension`. Install it in VS Code with
**Extensions: Install from VSIX...**, or from your terminal:

```sh
code --install-extension dist/code-loadout.vsix
```

If you downloaded the artifact, unzip it and pass the path to the extracted
`code-loadout.vsix`.

## Development

Run `bun run check` for lint, format and type checks, or `bun run test` for CLI tests.
Git hooks are installed by `bun install`. They check staged whitespace and validate commit messages.

On Arch Linux, run the Extension Host smoke test with the installed VS Code:

```sh
bun run test:extension --code /usr/share/code/code --headless
```
