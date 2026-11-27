# agent-map

A Claude Code mod that shows how many background agents are working, in a line
that stays above the prompt, and draws a map of how they are connected.

## Use

- The line above the prompt counts working background agents. Background shells
  and other tasks are not counted.
- Press **Map** or type `/agent-map` for the full view: the spawn tree, each
  agent's status, model, elapsed time, tokens, context share, tool calls and
  estimated cost.
- The terminal draws a text tree. Desktop, VS Code and mobile draw a graphic.

Agents that were already running when the mod loaded appear as background
agents, since only the spawn says which they are. Cost figures are client-side
estimates.

## Remote sessions

- **Remote Control:** the mod runs on your machine. The line and the map are not
  drawn in the web or phone viewer; `/agent-map` also answers in text.
- **Cloud sessions:** a mod installed only on your machine is not there. Add the
  plugin to your claude.ai account (claude.ai/customize/plugins) or have your
  organization distribute it. Its drawing may not show in every session.

## Install

At the prompt of a terminal session:

```
/plugin install agent-map --marketplace rejochandran/agent-map
```

Answer `y` to add the marketplace, then choose a scope.

From a shell:

```
claude plugin install agent-map --marketplace rejochandran/agent-map
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box,
then Plugins, Add marketplace with `rejochandran/agent-map`, then Add plugin.
