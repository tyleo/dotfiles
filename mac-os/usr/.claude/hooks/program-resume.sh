#!/usr/bin/env bash

# Claude Code `SessionStart` hook. Tell the terminal how to bring this session
# back, so one that restarts programs (herdr-core after a reboot) resumes it in
# the pane instead of leaving a bare shell. Claude Code does not send this
# itself yet (herdrdev/herdr-core#510).
#
# The report is OSC 7577, the Program Resume Protocol:
# https://www.superlogical.com/rex/docs/build/program-resume
#
# Usage:
# program-resume.sh                           - the hook, fed its JSON on stdin
# program-resume.sh resume <id> <transcript>  - the command the hook reports

set -u

# Claude Code saves a session at its first message, and resuming an unsaved one
# fails, so that one starts fresh.
if [ "${1:-}" = resume ]; then
  [ -s "$3" ] && exec claude --resume "$2"
  exec claude
fi

# Only a terminal that speaks the protocol sets the token.
[ -n "${OSC7577_TOKEN:-}" ] || exit 0

# In Rex, Rex's own hook already reports a trusted `claude --resume <id>`, and a
# report from here would replace it with an untrusted one.
[ -z "${REX_BLOCK:-}" ] || exit 0

{
  IFS= read -r session
  IFS= read -r transcript
  IFS= read -r cwd
  IFS= read -r agent
} < <(jq -r '.session_id // "", .transcript_path // "", .cwd // "", .agent_id // ""' 2>/dev/null)

# A subagent's session is not one to bring back.
[ -n "$session" ] && [ -n "$transcript" ] && [ -z "$agent" ] || exit 0

# The terminal drops the record when the process it names exits, so name
# Claude Code, the nearest ancestor that is not a shell, and not this hook.
pid=$PPID
while :; do
  comm="$(ps -o comm= -p "$pid")" || exit 0
  case "${comm##*/}" in
    bash | -bash | dash | fish | sh | -sh | zsh | -zsh) ;;
    *) break ;;
  esac
  pid="$(ps -o ppid= -p "$pid" | tr -d ' ')"
done

# Claude Code runs hooks without a controlling terminal, so write to its own.
# One that another program runs has none, and its session is not the pane's.
tty="/dev/$(ps -o tty= -p "$pid" | tr -d ' ')"
[ -c "$tty" ] && [ -w "$tty" ] || exit 0

b64() {
  printf '%s' "$1" | base64 | tr -d '\n'
}

# The protocol takes the command as an absolute path or a bare name.
self="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/${BASH_SOURCE[0]##*/}"
body="pid=$pid:time=$(date +%s)"
body="$body:argv=$(b64 "$self"),$(b64 resume),$(b64 "$session"),$(b64 "$transcript")"

# Claude Code finds a session only from the folder it started in.
dir="${CLAUDE_PROJECT_DIR:-$cwd}"
case "$dir" in
  /*) body="$body:cwd=$(b64 "$dir")" ;;
esac

# The mac proves this hook knows the token without sending it.
mac="$(printf '%s:%s' "$body" "$OSC7577_TOKEN" | shasum -a 256)"
printf '\033]7577;%s:mac=%s\033\\' "$body" "${mac%% *}" >"$tty"
