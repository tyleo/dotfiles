-- Rex configuration.
--
-- ctrl+b starts the same prefix commands as herdr and the Herdr app, each run
-- in the focused terminal's directory.

local home = os.getenv("HOME")
local shell = "com.superlogical.terminal.shell"

-- The focused terminal's directory: its foreground program's, else the
-- nearest ancestor's that the server can read, else home.
local function cwd(ctx)
  local p = rex.block.call("com.superlogical.terminal", "process", { block_id = ctx.block_id })
  if not p then
    return home
  end
  local procs = p.ancestors or {}
  if p.foreground then
    table.insert(procs, 1, p.foreground)
  end
  for _, proc in ipairs(procs) do
    if proc.cwd then
      return proc.cwd
    end
  end
  return home
end

-- Terminal options to run `command` in `dir`. A login shell skips .zshrc, so
-- ~/.local/bin is put on PATH here.
local function terminal(command, dir, exit)
  return {
    command = { "sh", "-c", command },
    cwd = dir,
    exit = exit,
    path_prepend = { home .. "/.local/bin" },
  }
end

-- Runs `command` in a terminal no window shows, closing it on any exit.
local function background(ctx, command)
  local _, err = rex.session.new_block{
    flavor = shell,
    label = command:sub(1, 128),
    options = terminal(command, cwd(ctx), { on_completion = true, quick_exit_threshold_ms = 0 }),
  }
  if err ~= nil then
    error(err, 0)
  end
end

-- Runs `command` in a floating pane that closes once Enter is pressed.
local function popup(ctx, command)
  local _, err = rex.session.new_layer{
    bounds = { 0.1, 0.1, 0.8, 0.8 },
    focus = true,
    layout = rex.layout.block{
      flavor = shell,
      options = terminal(command .. "; echo; echo 'Press Enter to continue...'; read _", cwd(ctx)),
    },
  }
  if err ~= nil then
    error(err, 0)
  end
end

local commands = {
  { name = "code", key = "i", run = background, command = "code ." },
  { name = "forklift", key = "o", run = background, command = "open -a ForkLift ." },
  { name = "git_ddth", key = "d", run = background, command = "git ddth" },
  { name = "git_ddtp", key = "u", run = background, command = "git ddtp" },
  { name = "git_pull", key = "a", run = popup, command = "git pull" },
  { name = "git_push", key = "z", run = popup, command = "git push" },
  { name = "git_push_force", key = "shift+z", run = popup, command = "git push --force-with-lease" },
}

for _, c in ipairs(commands) do
  rex.action{
    name = c.name,
    title = c.command,
    run = function(ctx)
      c.run(ctx, c.command)
    end,
  }
  rex.bind("ctrl+b>" .. c.key, c.name)
end
