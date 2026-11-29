// A chat takes its agent terminal's place in the tab, and the terminal moves to
// a settled tab of its own. The tab's other panes stay put. Switching back
// returns the terminal to the chat's place and closes the chat. During each
// move both share the tab for a command or two because Herdr can't change
// what a pane shows.
// Herdr places a terminal by its labels (herdr.space, herdr.tab): parking
// takes its pane and those labels away, and labelling it again adopts it
// into that tab, still running. `chat.tab` on the terminal remembers the
// chat's tab while it's away.
// Only the tab bar runs these moves. Other mods send it chat-tabs.switch:<pane>
// because a move can take away their pane, and a mod's tasks end with its pane.

import { exec, hc, panes, terminals } from "herdr";

// An app command through the CLI, awaited: run() from a mod returns nothing
// and doesn't keep calls in order.
export async function herdr(command, args) {
  const r = await exec("sh", ["-c", 'H=$(command -v herdr-app || echo "$HOME/.local/bin/herdr-app"); exec "$H" do "$1" "$2"', "sh", command, JSON.stringify(args)]);
  let out = null;
  try { out = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0 || !out || out.error) throw new Error(out?.error ?? (r.stderr.trim() || `${command} failed`));
  return out;
}

const local = (id) => String(id).split("/").pop();
const machine = (address) => (address.includes("/") ? address.split("/")[0] : null);
const pause = (s) => exec("sh", ["-c", `sleep ${s}`]);
// A tab id on the terminal's machine, in the form panes() and spaces() use.
const named = (term, id) => (id && machine(term.address) ? `${machine(term.address)}/${id}` : id ?? null);

async function labels(address) {
  const r = await hc(["get", address, "--json"]);
  try { return JSON.parse(r.stdout).labels ?? {}; } catch { return {}; }
}

// `space` and `tab` are ids on the terminal's machine.
async function moveTo(address, space, tab, ...more) {
  await herdr("terminal.park", { terminal: address });
  // The park lands once the machine replies: until then, new labels would be lost.
  for (let i = 0; i < 60 && (await labels(address))["herdr.tab"]; i++) await pause(0.05);
  await hc(["label", address, `herdr.space=${space}`, `herdr.tab=${tab}`, ...more]);
}

// The tab whose chat this terminal belongs to.
export function chatTab(term) {
  return named(term, term?.labels?.["chat.tab"]);
}

// The tab the terminal waits in while its chat shows.
export function awayTab(term) {
  return named(term, term?.labels?.["herdr.tab"]);
}

// Whether the terminal is out of the chat's tab, in its own.
export function away(term) {
  const id = term?.labels?.["chat.tab"];
  return Boolean(id && term.labels["herdr.tab"] && term.labels["herdr.tab"] !== id);
}

// Moves the terminal out of `fromTab` (the chat's) into a new settled tab.
async function hide(term, fromTab) {
  const space = term?.labels?.["herdr.space"];
  if (!space) throw new Error("The terminal isn't in a space");
  const tab = "tb" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  await moveTo(term.address, space, tab, `chat.tab=${local(fromTab)}`);
  // Herdr adopts it on its next look: settle the tab once it exists.
  for (let i = 0; i < 30; i++) {
    await pause(0.1);
    try { return await herdr("tab.settle", { id: named(term, tab) }); } catch {}
  }
}

// Opens a chat in place of the agent terminal `term` in `pane`.
export async function openChat(term, pane) {
  await herdr("pane.split", { direction: "right", pane: pane.pane, mod: "chat", props: { terminal: term.address } });
  await hide(term, pane.tab);
}

// Brings the terminal back into the chat's tab.
export async function show(term) {
  const tab = term?.labels?.["chat.tab"];
  if (!tab) return;
  await moveTo(term.address, term.labels["herdr.space"], tab);
  await hc(["label", term.address, "chat.tab="]);
}

// A chat pane's agent terminal: in its tab, or away in a tab of its own.
export function chatTerminal(chat) {
  const here = panes().find((p) => p.tab === chat.tab && p.terminal && (p.program?.agent || p.status));
  return terminals().find((x) => x.state === "live"
    && (here ? x.address === here.terminal : x.labels?.["chat.tab"] === local(chat.tab) && away(x))) ?? null;
}

// Switches from the chat pane `chat` back to its terminal `term`, which takes
// the chat's place.
export async function restore(term, chat) {
  if (away(term)) await moveTo(term.address, term.labels["herdr.space"], local(chat.tab));
  // Herdr adopts a returning terminal on its next look and puts it last in the tab.
  let pane = null;
  for (let i = 0; i < 150 && !pane; i++) {
    pane = panes().find((p) => p.terminal === term.address && p.tab === chat.tab)?.pane;
    if (!pane) await pause(0.02);
  }
  const others = panes().some((p) => p.tab === chat.tab && p.pane !== chat.pane && p.pane !== pane);
  if (pane && others) await herdr("pane.swap", { pane, target: chat.pane }).catch(() => {});
  await herdr("pane.close", { pane: chat.pane });
  if (pane) await herdr("pane.focus", { pane }).catch(() => {});
  if (term.labels?.["chat.tab"]) await hc(["label", term.address, "chat.tab="]);
}
