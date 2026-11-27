<p align="center">
  <img src=".claude-plugin/icon.png" width="96" alt="agent-map icon">
</p>

<h1 align="center">agent-map</h1>

<p align="center">
  A Claude Code mod that shows how many background agents are working, right above the prompt,<br>
  and opens a live map of how they connect.
</p>

<p align="center">
  <a href="https://github.com/rejochandran/agent-map/releases"><img alt="Release" src="https://img.shields.io/github/v/release/rejochandran/agent-map"></a>
  <a href="https://github.com/rejochandran/agent-map/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/rejochandran/agent-map/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/rejochandran/agent-map"></a>
</p>

## Features

- **Always-visible count.** A line above the prompt shows how many background
  agents are working. Background shells and other tasks are not counted.
- **Spawn tree.** Press **Agents** in that line, or type `/agent-map`, to see
  every agent under the main session, nested under the agent that started it.
- **Details on click.** Select an agent to see its task prompt, model and
  effort, time, tokens and estimated cost, tool calls by tool, its recent tool
  calls, its latest output, its context usage, and its parent and children.
  **Open transcript** switches the main view to that agent.
- **Finished agents out of the way.** The **Active** tab hides finished agents;
  **All** shows them, and **Clear finished** removes them.
- **Works on every surface.** Terminal, desktop app, VS Code and mobile. It
  follows the light or dark theme, and shows a compact glance when the desktop
  pane is minimized.

## Install

Requires Claude Code 2.1.287 or later.

At the prompt of a terminal session:

```
/plugin install agent-map --marketplace rejochandran/agent-map
```

Answer `y` to add the marketplace, then choose a scope.

From a shell:

```
claude plugin install agent-map --marketplace rejochandran/agent-map
```

**Desktop app:** click **+** next to the prompt box, then **Plugins**, add the
marketplace `rejochandran/agent-map`, then add the plugin.

**Cloud sessions:** plugins installed on your computer are not available there.
Add the plugin to your claude.ai account at
[claude.ai/customize/plugins](https://claude.ai/customize/plugins), then start
a new session. On Team and Enterprise plans an Owner controls which plugins you
can add.

## Usage

| Where | What |
| --- | --- |
| Line above the prompt | Count of working background agents, plus foreground, idle and failed counts |
| **Agents** button or `/agent-map` | Opens the agent map |
| Agent row | Opens or closes its detail card |
| **Active** / **All** | Hide or show finished agents |
| **Open transcript** | Switches the main view to that agent |

## Remote sessions

- **Remote Control:** the mod runs on your machine, and the line and the map are
  drawn there, not in the web or phone viewer. `/agent-map` also answers in
  text, which the viewer does show.
- **Cloud sessions:** see Install. The docs say a mod's drawing may not show in
  every session; `/agent-map` text works regardless.

## Notes

- Agents already running when the mod loads are counted as background agents,
  since only the spawn says which kind they are.
- Token and cost figures are client-side estimates. Billing is the authority.
- Workflow agents are tracked from their spawn; the engine's agent list does not
  include them.

## Development

```
git clone https://github.com/rejochandran/agent-map
claude --plugin-dir ./agent-map
```

Check and test:

```
claude plugin validate .
claude plugin test .
```

Edits reload when saved in an interactive session. See
[CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE)
