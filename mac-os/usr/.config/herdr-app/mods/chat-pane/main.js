// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "chat-pane" } } } }
// Shows the program's icon (the app's program table), the agent's name or
// the terminal's title, the folder, and the agent's status; buttons split, zoom and close
// this pane. Props from the app: { pane, terminal }. Click: focus the pane.
// A Claude or Codex terminal gets a chat button, which opens a chat zoomed
// over it, and a chat gets a terminal button, which closes the chat. A chat is
// a view in place of its terminal, so it has no split or zoom buttons.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, panes, props, run, theme, home, terminals, notify } from "herdr";

// An app command through the CLI, awaited: run() from a mod returns nothing
// and doesn't keep calls in order.
async function herdr(command, args) {
  const r = await exec("sh", ["-c", 'H=$(command -v herdr-app || echo "$HOME/.local/bin/herdr-app"); exec "$H" do "$1" "$2"', "sh", command, JSON.stringify(args)]);
  let out = null;
  try { out = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0 || !out || out.error) throw new Error(out?.error ?? (r.stderr.trim() || `${command} failed`));
  return out;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

// Claude Code or Codex: the agents the chat mod can show.
function chatAgent(p) {
  const term = p.terminal && terminals().find((x) => x.address === p.terminal);
  const argv0 = term?.argv?.[0]?.split("/").pop() ?? "";
  const what = `${term?.report?.app ?? ""} ${term?.foreground?.name ?? ""} ${term?.program?.key ?? ""} ${argv0}`.toLowerCase();
  return what.includes("claude") || what.includes("codex");
}

export default class Pane extends View {
  init() {
    this.hovered = false;
  }

  // Shows the chat in place of this agent's terminal: the one already there, else a new one.
  toChat(p, cx) {
    if (this.switching) return;
    this.switching = true;
    cx.spawn(async () => {
      try {
        const pane = panes().find((x) => x.tab === p.tab && x.mod === "chat")?.pane
          ?? (await herdr("pane.split", { direction: "right", pane: p.pane, mod: "chat", props: { terminal: p.terminal } })).pane;
        // pane.zoom on the zoomed pane would unzoom it.
        if (!panes().find((x) => x.pane === pane)?.zoomed) await herdr("pane.zoom", { pane });
      } catch (e) {
        notify({ title: "Couldn't switch", body: String(e?.message ?? e), level: "error" });
      }
      this.switching = false;
    });
  }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/chat-pane/${icon}.svg`).size(14));
  }

  render(cx) {
    const t = theme();
    const p = this.me();
    if (!p) return div();
    const name = ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, t.dim);
    const st = p.status;
    const pane = p.pane;
    const chat = p.mod === "chat";
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.background)
      .border_b(1)
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(t.foreground).child(name))
      .child(div().flex_1().truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .when(this.hovered, el => el
        .when(chat || chatAgent(p), (el) => el.child(this.switchButton(t, p)))
        .when(!chat, (el) => el
          .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
          .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
          .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane })))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane })));
  }

  // A chat icon on an agent's terminal, a terminal icon on its chat.
  switchButton(t, p) {
    const chat = p.mod === "chat";
    return div().id(`ph-s-${p.pane}`).p(3).rounded(4).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(chat ? "Switch to terminal" : "Switch to chat")
      .on_click((_e, cx) => { cx.stop_propagation(); if (chat) run("pane.close", { pane: p.pane }); else this.toChat(p, cx); })
      .child(svg(`mods/chat-pane/${chat ? "terminal" : "chat"}.svg`).size(14));
  }
}
