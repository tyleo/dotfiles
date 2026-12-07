// Keeps the Mac awake: Off, Awake (the screen may still sleep) or Screen on.
// It goes in any layout block and shows the fullest form its block has room
// for. The block's props:
//   form   "labels" (the default): the three modes by name
//          "icons": the three modes as icons
//          "menu": one button that opens the three modes
//   align  "start", "center" (the default) or "end"
//   line   true draws the line a bar has along its top
//   rail   the id of a layout node, such as the sidebar, that folds to a rail:
//          while it is folded the control is a centered button with no line
//   top    px of space above, to meet a bar whose row sits low
// The palette and keys set a mode by name: caffeinate.off, caffeinate.awake,
// caffeinate.screen.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { terminals, theme, window, settings, hc, home, notify, props, openOverlay, closeOverlay, nextCommand, checking, layout } from "herdr";

// Each mode runs caffeinate in a core terminal by the mode's name. Without
// Herdr's labels it shows on no screen. It outlives the window and ends when
// switched off or when the Mac restarts.
const MODES = [
  { key: "off", label: "Off", tip: "Off: the Mac sleeps as usual", icon: "moon" },
  { key: "awake", label: "Awake", tip: "Awake: the Mac stays awake, the screen still sleeps", icon: "coffee", name: "caffeinate-awake", flags: ["-i"] },
  { key: "screen", label: "Screen on", tip: "Screen on: the Mac and its screen stay awake", icon: "sun", name: "caffeinate-screen", flags: ["-di"] },
];

// The width each form needs, its padding included.
const ROOM = { labels: 214, icons: 92 };

function running() {
  return terminals().filter((x) => x.state === "live" && !x.address.includes("/") && MODES.some((m) => m.name === x.name));
}

function current() {
  const names = new Set(running().map((x) => x.name));
  return MODES.find((m) => names.has(m.name)) ?? MODES[0];
}

async function apply(mode) {
  const old = running().filter((x) => x.name !== mode.name);
  // The new mode starts before the old one ends so the Mac can't sleep in between.
  if (mode.name && !running().some((x) => x.name === mode.name)) {
    const r = await hc(["run", "--bg", "--rm", "--no-parent", "--name", mode.name, "--cwd", home(), "--", "caffeinate", ...mode.flags]);
    if (r.code !== 0) return notify({ title: "Couldn't start caffeinate", body: r.stderr.trim(), level: "error" });
  }
  // --rm removes each terminal as it ends, so a kill's "not found" is success.
  for (const x of old) await hc(["kill", x.address]);
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Herdr's sidebar is a rail while it is narrower than this.
const RAIL = 160;

const icon = (mode, size) => svg(`mods/caffeinate/${mode.icon}.svg`).size(size).flex_none();
// A press on a control must not drag the window from a bar that does.
const stop = (_e, cx) => cx.stop_propagation();

export default class Caffeinate extends View {
  init(_props, cx) {
    this.width = null;
    if (checking() || props()?.menu) return;
    cx.spawn(async () => {
      for (;;) {
        const name = await nextCommand();
        const mode = MODES.find((m) => m.key === name);
        if (mode) await apply(mode);
      }
    });
  }

  segments(t, shown, labels) {
    const segment = (m) => {
      const on = m === shown;
      return h_flex().id(`caffeinate-${m.icon}`).h(20).px(labels ? 8 : 6).flex_none().items_center().rounded(5).cursor_pointer()
        .when(on, (el) => el.bg(m.name ? t.accent : t.selected).text_color(m.name ? t.accent_foreground : t.foreground))
        .when(!on, (el) => el.text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .tooltip(m.tip).on_mouse_down("left", stop)
        .on_click((_e, cx) => cx.spawn(async () => { await apply(m); }))
        .child(labels ? m.label : icon(m, 13));
    };
    return h_flex().flex_none().p(1).gap(1).items_center().rounded(7).border(1).border_color(t.border).children(MODES.map(segment));
  }

  button(t, shown, folded) {
    return h_flex().id("caffeinate-button").size(26).when(folded, (el) => el.w(22)).flex_none().items_center().justify_center().rounded(7).cursor_pointer()
      .text_color(shown.name ? t.accent : t.dim)
      .hover((s) => s.bg(t.hover).text_color(shown.name ? t.accent : t.foreground))
      .tooltip(`Keep awake. ${shown.tip}`).on_mouse_down("left", stop)
      .on_click(() => openOverlay({ mod: "caffeinate", kind: "popup", width: 190, height: 103, props: { menu: true } }))
      .child(icon(shown, 15));
  }

  // What the button opens: this mod again, as a popup.
  menu(t, shown) {
    return v_flex().id("caffeinate-menu").w_full().p(5).bg(t.popover).text_size(12.8).children(MODES.map((m) =>
      h_flex().id(`caffeinate-row-${m.icon}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
        .text_color(t.foreground).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip(m.tip)
        // A popup's tasks end with it, so it closes after the change is made.
        .on_click((_e, cx) => cx.spawn(async () => { await apply(m); closeOverlay(props().overlay); }))
        .child(icon(m, 14).text_color(m === shown && m.name ? t.accent : t.muted))
        .child(div().flex_1().truncate().child(m.label))
        .when(m === shown, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none()))));
  }

  render() {
    const t = theme();
    const shown = current();
    const o = props() ?? {};
    if (o.menu) return this.menu(t, shown);
    // caffeinate is a macOS program.
    if (window() && window().platform !== "macos") return div();
    const folded = Boolean(o.rail) && find(layout(), o.rail)?.size?.px < RAIL;
    const room = this.width ?? Infinity;
    const want = o.form ?? "labels";
    const form = want === "labels" && room >= ROOM.labels ? "labels" : want !== "menu" && room >= ROOM.icons ? "icons" : "menu";
    const align = folded ? "center" : o.align;
    const control = form === "menu" ? this.button(t, shown, folded)
      : form === "icons" ? this.segments(t, shown, false)
      : h_flex().flex_none().gap(7).items_center()
        .child(icon(MODES[1], 13).text_color(shown.name ? t.foreground : t.dim))
        .child(this.segments(t, shown, true));
    // The button pads only the side it leans on, to sit a gap from its neighbor.
    return h_flex().id("caffeinate").size_full().items_center().text_size(11.8)
      .when(form !== "menu", (el) => el.px(8))
      .when(align === "start", (el) => el.justify_start().when(form === "menu", (el) => el.pl(8)))
      .when(align === "end", (el) => el.justify_end().when(form === "menu", (el) => el.pr(8)))
      .when(align !== "start" && align !== "end", (el) => el.justify_center())
      .when(Boolean(o.line) && !folded, (el) => el.border_t(1).border_color(t.border))
      .when(o.top > 0, (el) => el.pt(o.top))
      .on_size_change(({ width }, cx) => {
        const now = width / (settings()?.zoom || 1);
        if (now === this.width) return;
        this.width = now;
        cx.notify();
      })
      .child(control);
  }
}
