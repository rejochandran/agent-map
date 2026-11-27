# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-11-27

### Added
- Click any agent to open a detail card: task prompt, model and effort, time,
  tokens and estimated cost, tool calls by tool, recent tool calls, latest
  output, parent and children, working folder, and a context-usage bar.
- **Open transcript** button that switches the main view to that agent.
- **Active** and **All** tabs. Finished agents are hidden by default.
- Compact glance when the pane is minimized to a widget in the desktop app.
- Plugin icon, MIT license, CI.

### Changed
- The map is drawn with native elements instead of a fixed dark image, so it
  follows the light or dark theme and every row is clickable.

### Removed
- The SVG card graph.

## [0.1.0] - 2026-11-27

### Added
- Line above the prompt counting working background agents.
- Agent map pane with the spawn tree, status and usage per agent.
- `/agent-map` command, which also answers in text for remote viewers.

[0.2.0]: https://github.com/rejochandran/agent-map/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/rejochandran/agent-map/releases/tag/v0.1.0
