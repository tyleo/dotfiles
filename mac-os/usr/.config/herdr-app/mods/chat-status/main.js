import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, panes, terminals, focused, theme, run, window, keys, hc, home, notify } from "herdr";

// A mod pane (a chat) has no folder, so the space has no branch while one is
// focused. The branch comes from the chat's agent terminal, even while the
// terminal waits in another tab (label chat.tab).
function tabBranch() {
  const f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  if (!pane || pane.terminal) return null;
  const inTab = panes().filter((p) => p.tab === pane.tab && p.terminal);
  const here = inTab.find((p) => p.program?.agent || p.status) ?? inTab[0];
  if (here) return here.branch;
  const tab = pane.tab.split("/").pop();
  const hidden = terminals().find((x) => x.state === "live" && x.labels?.["chat.tab"] === tab);
  return (hidden && panes().find((p) => p.terminal === hidden.address)?.branch) || null;
}

// Each mode runs caffeinate in a core terminal by the mode's name. Without
// Herdr's labels it shows on no screen. It outlives the window and ends when
// switched off or when the Mac restarts.
const MODES = [
  { label: "Off", tip: "The Mac sleeps as usual" },
  { label: "Awake", tip: "The Mac stays awake. The screen still sleeps", name: "caffeinate-awake", flags: ["-i"] },
  { label: "Screen on", tip: "The Mac and its screen stay awake", name: "caffeinate-screen", flags: ["-di"] },
];

function running() {
  return terminals().filter((x) => x.state === "live" && !x.address.includes("/") && MODES.some((m) => m.name === x.name));
}

export default class WorkspaceStatus extends View {
  setMode(mode, cx) {
    const old = running().filter((x) => x.name !== mode.name);
    const started = running().some((x) => x.name === mode.name);
    cx.spawn(async () => {
      // The new mode starts before the old one ends so the Mac can't sleep in between.
      if (mode.name && !started) {
        const r = await hc(["run", "--bg", "--rm", "--no-parent", "--name", mode.name, "--cwd", home(), "--", "caffeinate", ...mode.flags]);
        if (r.code !== 0) return notify({ title: "Couldn't start caffeinate", body: r.stderr.trim(), level: "error" });
      }
      // --rm removes each terminal as it ends, so a kill's "not found" is success.
      for (const x of old) await hc(["kill", x.address]);
    });
  }

  caffeinate(t) {
    const names = new Set(running().map((x) => x.name));
    const shown = MODES.find((m) => names.has(m.name)) ?? MODES[0];
    const segment = (m) => {
      const on = m === shown;
      return div().id(`caffeinate-${m.label}`).h(18).px(7).flex().items_center().rounded(4).cursor_pointer()
        .bg(on ? (m.name ? t.accent : t.raised) : t.chrome).text_color(on ? (m.name ? t.accent_foreground : t.foreground) : t.dim)
        .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .tooltip(m.tip).on_click((_e, cx) => this.setMode(m, cx)).child(m.label);
    };
    return h_flex().gap(6).items_center()
      .child(svg("mods/chat-status/coffee.svg").size(13).text_color(shown.name ? t.foreground : t.dim))
      .child(h_flex().p(1).gap(1).items_center().rounded(5).border(1).border_color(t.border).children(MODES.map(segment)));
  }

  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const branch = space?.branch || tabBranch();
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"))
      .when(Boolean(branch), el => el.child(label("branch", branch)))
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(div().flex_1())
      .when(window()?.platform === "macos", (el) => el.child(this.caffeinate(t)))
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint(t)));
  }
}
