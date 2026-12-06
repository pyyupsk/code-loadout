# Code Loadout

See which VS Code extensions belong to a project before opening it.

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

## Development

Run `bun run check` for lint, format and type checks, or `bun run test` for CLI tests.
Git hooks are installed by `bun install`. They check staged whitespace and validate commit messages.
