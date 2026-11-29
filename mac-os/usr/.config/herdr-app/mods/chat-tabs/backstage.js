// A chat takes its agent terminal's place in the tab: the terminal steps out
// into a tab of its own, settled and never shown (the tab bar shows the chat
// instead), and whatever else sits beside the chat stays. Switching back
// returns the terminal to the chat's place and closes the chat. Each move
// leaves both in the tab for a command or two (25 ms each), since Herdr
// can't swap what a pane shows in place.
// Herdr places a terminal by its labels (herdr.space, herdr.tab): parking
// takes its pane and those labels away, and labelling it again adopts it
// into that tab, still running. `chat.tab` on the terminal remembers the
// chat's tab while it's away. Only the tab bar runs these moves (others send
// it chat-tabs.switch:<pane>): it's always up, while a move started from a
// pane it takes away would stop halfway, its tasks ending with the pane.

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
// A tab id on the terminal's machine, as panes() and spaces() name tabs.
const named = (term, id) => (id && machine(term.address) ? `${machine(term.address)}/${id}` : id ?? null);

async function labels(address) {
  const r = await hc(["get", address, "--json"]);
  try { return JSON.parse(r.stdout).labels ?? {}; } catch { return {}; }
}

// Parks the terminal and labels it into `tab` of `space` (ids on its machine),
// with any `more` labels.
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

// Opens a chat in place of the agent's terminal `term`, whose pane is `pane`:
// the chat splits off it and the terminal steps out right after.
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

// Switches from the chat `chat` (its pane) back to its terminal: the terminal
// returns to the chat's place, and the chat closes. `chat.tab` goes last, so
// the tab bar never takes the move for a chat closed some other way.
export async function restore(term, chat) {
  if (away(term)) await moveTo(term.address, term.labels["herdr.space"], local(chat.tab));
  // Herdr adopts a returning terminal on its next look, last in the tab.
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
