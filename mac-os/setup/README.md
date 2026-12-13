# macOS setup

Provisions a new Mac: GUI apps, command-line tools, language toolchains, and editor config. Everything is idempotent, so it is safe to re-run any time to pick up newly added tools.

## Run it

```sh
mac-os/setup/setup.sh
```

`setup.sh` runs every step in `internal/` in order. You do not need to install anything first.

### Before you run

- **Sign in to the Mac App Store** (App menu, or System Settings). `mas` can no longer sign in from the CLI, and each App Store app must already be in your purchase history, or its install is skipped.
- Expect **password prompts** and a long first run.
- When it finishes, **restart your terminal** so the new shell config and PATH entries take effect.

### Run a single step

Every step is self-contained and safe to run on its own - handy for refreshing just one thing without redoing the whole setup:

```sh
mac-os/setup/internal/vscode.sh   # just refresh VS Code extensions
mac-os/setup/internal/homebrew.sh # just sync the Brewfile
```

## What it installs

`homebrew.sh` runs first and `dotfiles.sh` last; the steps in between are independent and alphabetical.

| Step                | Installs                                                                        |
| ------------------- | ------------------------------------------------------------------------------- |
| `android.sh`        | Android SDK `platform-tools` (`adb`) via Google's `android` CLI                 |
| `apps-app-store.sh` | Mac App Store apps via `mas` (Xcode, GarageBand, TestFlight, ...)               |
| `apps-dmg.sh`       | GUI apps shipped as `.dmg`, downloaded straight into `/Applications`            |
| `apps-zip.sh`       | GUI apps shipped as `.zip`, downloaded straight into `/Applications`            |
| `apps-manual.sh`    | Prints reminders for apps it will not auto-install (bot-gated, paid, iOS-only)  |
| `apps-steam.sh`     | Prints reminders for apps installed through Steam (Aseprite, Resprite)          |
| `cargo.sh`          | Rust toolchain (rustup) plus the listed cargo crates                            |
| `cli.sh`            | Vendor install scripts (Claude Code, Codex, herdr, Herdr app, yt-dlp, ...)      |
| `dotfiles.sh`       | Copies the tracked dotfiles into `$HOME` (shell rc, git, VS Code, Ghostty, ...) |
| `homebrew.sh`       | Everything in the `Brewfile` (CLIs, casks, fonts)                               |
| `moshi.sh`          | Moshi hooks for Claude Code and Codex, plus a reminder to pair this Mac         |
| `node.sh`           | nvm + an LTS Node, with Corepack enabled                                        |
| `pkg.sh`            | CLI tools from a vendor's signed `.pkg` (PowerShell)                            |
| `rex.sh`            | Rex's config folder and terminal font, which matches the Herdr app's            |
| `vscode.sh`         | The listed VS Code extensions                                                   |

Directly-downloaded apps (`apps-dmg.sh` / `apps-zip.sh`) own their own updates; `apps-manual.sh` and `apps-steam.sh` only nudge you - nothing is installed for those.

## Herdr chat layout

`dotfiles.sh` also deploys a chat layout for the Herdr app into `~/.config/herdr-app`: `layouts/chat.json`, the mods it uses, and the `ctrl-b` `c` key that switches a tab between an agent's chat and its terminal. The mods come from [naruse/herdr-chat](https://github.com/naruse/herdr-chat) (MIT) and Herdr's own shipped mods, with local edits. The chat's settings are in `mods/chat/config.js`.

To set it up on a machine:

1. Install the Claude app first (`apps-manual.sh` prints the link). The chat's font is Anthropic Sans, which `dotfiles.sh` copies from `/Applications/Claude.app` into `~/Library/Fonts`. Without the app the chat falls back to Herdr's interface font.
2. Run `mac-os/setup/internal/dotfiles.sh`.
3. Quit and reopen Herdr if the step copied fonts, since Herdr only finds a new font after a restart. Its terminals and agents keep running.
4. Pick the layout: press `cmd-shift-l` in Herdr until it shows, or run `herdr-app do layout.switch '{"name":"chat"}'`.

The chat needs `python3` and `claude` (or `codex`) on the machine. The live files are copies, so an edit made in `~/.config/herdr-app` has to be copied back into this repo to be kept.
