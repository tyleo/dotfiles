#!/usr/bin/env bash

# Set up Rex: deploy its config folder, then apply the Settings choices it keeps
# in its macOS preferences rather than in a file. Rex reads those at launch, so
# restart it after a run that changes one.

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$DIR/lib.sh"

# Repo root, located via `git` so it survives moving this script.
REPO="$(git -C "$DIR" rev-parse --show-toplevel)"

install_dotfile_dir "$REPO/mac-os/usr/.config/rex" "$HOME/.config/rex"

# Write one Rex preference, skipping it when it already holds the value.
#
# Args:
# $1 - preference key
# $2 - `defaults write` type flag, such as `-bool`, `-float` or `-string`
# $3 - value
set_rex_pref() {
  local key="$1" type="$2" value="$3" want="$3"
  # `defaults read` prints a boolean as 1 or 0.
  if [ "$type" = "-bool" ]; then
    case "$value" in
    true) want=1 ;;
    false) want=0 ;;
    esac
  fi
  if [ "$(defaults read com.superlogical.rex "$key" 2>/dev/null)" = "$want" ]; then
    return
  fi
  defaults write com.superlogical.rex "$key" "$type" "$value"
  echo "Set Rex $key to $value"
}

# Keys and types as Rex's Settings window writes them. The font matches the
# Herdr app's terminals.
prefs=(
  "Workspace.terminalFontName"
  "-string"
  "FiraCode Nerd Font Mono"

  "Workspace.terminalFontPointSize"
  "-float"
  "13"

  "Workspace.terminalFontSmoothing"
  "-bool"
  "true"

  "Workspace.terminalFontStyle"
  "-string"
  "Medium"
)

install_rows 3 set_rex_pref "${prefs[@]}"
