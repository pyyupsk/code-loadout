# Code Loadout

[![CI](https://github.com/pyyupsk/code-loadout/actions/workflows/ci.yml/badge.svg)](https://github.com/pyyupsk/code-loadout/actions/workflows/ci.yml)

Choose the VS Code extensions you want for each project.

[Example](#example) · [Releases](https://github.com/pyyupsk/code-loadout/releases) · [Configuration](#configuration)

## Features

- Choose a personal base of extensions for all projects.
- Share extension groups with your team in a project configuration file.
- Detect Oxc and Biome when a project has no groups file.
- See required extensions in the status bar and open configuration from it.
- Use VS Code profiles to switch between installed extension sets.

## Usage

### Install

For Marketplace installs, search for `pyyupsk.code-loadout` in the VS Code Extensions view.

Use VS Code Desktop 1.146 or later. The profile commands need the VS Code `code` command on your `PATH`. Linux is the tested platform.

To build a local VSIX, use Bun and Node.js 24 or later.

```sh
bun install --frozen-lockfile
bun run package:extension
code --install-extension dist/code-loadout.vsix
```

GitHub Actions also packages the VSIX as the `code-loadout-vsix` artifact. If you download it, unzip it and install the extracted VSIX.

### Set up a project

1. Open a local project in VS Code.
2. In the Command Palette, run **Code Loadout: Choose Base Extensions**. The picker lists extensions from the Default profile.
3. Click **Loadout · N** in the status bar and choose **Edit Project Extensions**. Select a group or create one.
4. Select extensions and press Enter to save. The picker lists extensions from the Default profile and keeps existing group entries available.

Hover over the status item to see which required extensions are available in the current window. The count shows the number of required extensions.

Use **Open Project Config** to edit the JSON directly.

### Example

You open `shop-web`, a TypeScript project, with a base of Code Loadout and EditorConfig. The project uses Oxc and needs Markdown tools for its documentation.

#### See what the project needs

Code Loadout detects Oxc from `.oxlintrc.json`. Hover over **Loadout · 3** to see that Oxc is unavailable in this window.

![Loadout status shows that the project needs Oxc and the current window does not have it](assets/story/detect-oxc.png)

#### Add Markdown tools

Choose **Edit Project Extensions** from the status menu. Create a group named `docs`, select Markdown All in One, and save.

![The docs group picker shows Markdown All in One selected](assets/story/choose-markdown.png)

#### Share the result

Code Loadout saves both groups to `.vscode/extension-groups.json`. The status changes to **Loadout · 4**. Share the file so teammates can see the same project requirements with their own base.

![Loadout status shows four required extensions across the base, Oxc group, and docs group](assets/story/saved-loadout.png)

### Switch with profiles

To open the project with its own extension set, choose **Prepare Profile** and name it. Review the list before installation.

Choose **Switch Project** to select a folder in the current window. If you have no registered profiles, VS Code opens the folder and its usual extensions. If you have registered profiles, Code Loadout picks the first profile whose installed extensions match the required set. Close any other window for that folder before switching profiles.

Use **Manage Profiles** to create a profile from a checklist, edit its extensions, or remove it from automatic selection. Code Loadout installs itself in the new profile from the Marketplace when required. If the Marketplace does not list it, select your local VSIX when prompted. To delete a profile from VS Code, open the VS Code Profiles view.

## Configuration

Share groups in `.vscode/extension-groups.json`. Each group pairs a name with a list of VS Code extension IDs.

```json
{
  "version": 1,
  "groups": {
    "astro": ["astro-build.astro-vscode"],
    "tooling": ["oxc.oxc-vscode"]
  }
}
```

If the groups file is absent, Code Loadout reads Oxc or Biome configuration and tooling scripts in `package.json`. An explicit groups file takes priority, including an empty one. This configuration defines requirements. Profile commands apply them to installed extensions.

On Linux, Code Loadout saves your base and registered profiles in `~/.config/code-loadout/config.json`. If `XDG_CONFIG_HOME` is set, it uses `$XDG_CONFIG_HOME/code-loadout/config.json`. Pass `--config <file>` to the CLI to use a different file.

## CLI

```sh
bun run code-loadout explain .
bun run code-loadout explain --review .
bun run code-loadout open .
```

Use `--review` with `explain` or `open` to use only the base. Use `--code <executable>` with `open` or `launch` to select a VS Code executable.

To run the CLI with Node.js 24 or later, run `bun run build` and then `node dist/code-loadout.js --help`.

To route `code .` through Code Loadout, run `bun run build` and `bun link`. With Bun's bin directory on your `PATH`, add this function to your Zsh or Bash configuration.

```sh
code() {
  command code-loadout launch -- "$@"
}
```

A single folder uses profile selection when you have registered profiles. Other arguments pass through to VS Code. Run `command code .` to bypass the function.

## Development

Run the **Run Extension** launch configuration in VS Code to open an Extension Development Host.

```sh
bun run check
bun run test
bun run test:extension --code /usr/share/code/code --headless
```

### Release notes

Use [changelogithub](https://github.com/antfu/changelogithub) to draft the changelog from Conventional Commits. Review `CHANGELOG.md` before tagging a release.

```sh
bun run changelog --to HEAD
```

When you push a tag that matches `package.json`, GitHub Actions packages the checked-in changelog. It generates GitHub release notes with `changelogithub` and attaches the VSIX.

The Marketplace job then publishes that same VSIX through [Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing).
The Publisher policy for `pyyupsk` trusts `pyyupsk/code-loadout` and `release.yml`. GitHub Actions requests the Marketplace token during the job.

## License

[MIT License](LICENSE) © 2026 Pongsakorn Thipayanate.

You can use, copy, modify, and distribute Code Loadout, including for commercial use. Keep the copyright and license notices in copies or substantial portions of the software.
