import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentNode, AgentState, Filter } from '../types'
import {
  LOOK,
  clip,
  counts,
  duration,
  inputSummary,
  isEnded,
  isWorking,
  oneLine,
  shortModel,
  sparkSvg,
  tags,
  tokens,
  tree,
  upsert,
  visible,
  withStatus,
} from './model'

const PANE = 'agent-map'

const agents = atom({ plugin: 'agent-map', key: 'agents' } as const, [], {
  shape: 'agents-1',
})
const clock = atom({ plugin: 'agent-map', key: 'now' } as const, 0)
const filter = atom({ plugin: 'agent-map', key: 'filter' } as const, 'active' as Filter)
const selected = atom({ plugin: 'agent-map', key: 'selected' } as const, '')

const SPARK = '#8b93a7'

async function change(
  $: EngineInterface,
  id: string,
  fn: (a: AgentNode, now: number) => AgentNode,
) {
  const now = await $.clock.now()
  await update($, agents, list => upsert(list, id, now, a => fn(a, now)))
  await update($, clock, () => now)
}

/** Merges what the engine lists, which is the truth for status and usage. */
async function refresh($: EngineInterface) {
  const listed = await $.agent.list()
  const known = await read($, agents)
  const isLive = (status: AgentState) => !isEnded({ status })
  // Nothing moving on either side: write nothing, so nothing redraws.
  if (!listed.some(one => isLive(one.status)) && !known.some(a => isLive(a.status))) return

  const now = await $.clock.now()
  await update($, agents, list => {
    let next = [...list]
    for (const one of listed) {
      // An ended agent not on the map stays off it, so "Clear finished" holds.
      if (!isLive(one.status) && !next.some(a => a.id === one.id)) continue
      next = upsert(next, one.id, now, a =>
        withStatus(
          {
            ...a,
            parentId: one.parentId ?? a.parentId,
            type: one.type,
            description: one.description || a.description,
            name: one.name ?? a.name,
            isTeammate: one.kind === 'in_process_teammate',
            spawnedBy: one.spawnedBy ?? a.spawnedBy,
            model: one.model ?? a.model,
            effort: one.effort === undefined ? a.effort : String(one.effort),
            cwd: one.cwd || a.cwd,
            activity: one.label !== one.description ? oneLine(one.label) : a.activity,
            startTime: one.startTime,
            tokens: one.tokenCount || a.tokens,
            contextWindow: one.contextWindowSize ?? a.contextWindow,
            samples: one.tokenSamples.length ? one.tokenSamples : a.samples,
            costUsd: one.cost?.usd ?? a.costUsd,
          },
          one.status,
          now,
        ),
      )
    }
    // An agent the engine dropped has ended. Workflow agents are never listed.
    const ids = new Set(listed.map(one => one.id))
    return next.map(a =>
      ids.has(a.id) || a.workflowRunId || isEnded(a) ? a : withStatus(a, 'completed', now),
    )
  })
  await update($, clock, () => now)
}

function open($: EngineInterface) {
  return $.ui.open({ id: PANE, title: 'Agents', columns: 72 })
}

/** What the agent's own transcript says lately: its recent tool calls and last words. */
async function recent($: EngineInterface, id: string) {
  try {
    const rows = await $.session.messages({ agentId: id, last: 40 })
    if (!Array.isArray(rows)) return undefined
    const calls = rows.flatMap(r => r.toolUses).slice(-6)
    const said = [...rows].reverse().find(r => r.role === 'assistant' && r.text.trim())
    return { calls, said: said ? said.text.trim() : '' }
  } catch {
    return undefined
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'agent-map',
      description: 'Show the agents of this session and how they are connected',
    })
    $.clock.every(2000, () => void refresh($).catch(() => {}))
    void refresh($).catch(() => {})

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await update($, agents, () => [])
      await update($, selected, () => '')
    }

    return next(e)
  })

  on('command.run', { command: 'agent-map' }, async $ => {
    await refresh($).catch(() => {})
    await open($)

    // A Remote Control viewer sees the command's text but not the pane, and
    // `isPlaced` speaks for the local screen, so the words are always sent.
    const now = await $.clock.now()
    const list = await read($, agents)
    const n = counts(list)
    const rows = tree(list).map(
      ({ agent: a, depth }) =>
        `${'  '.repeat(depth)}${LOOK[a.status].mark} ${a.name ?? a.type}: ${a.description} (${LOOK[a.status].word}, ${duration((a.endTime ?? now) - a.startTime)}${a.tokens ? `, ${tokens(a.tokens)} tok` : ''})`,
    )
    const head = `${n.background} background agent${n.background === 1 ? '' : 's'} working`
    return { text: [head, ...rows].join('\n') }
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined && result.agentId) {
      await change($, result.agentId, a => ({
        ...a,
        parentId: e.parentAgentId,
        type: e.subagentType,
        description: e.description,
        name: e.name,
        prompt: e.prompt ? e.prompt.slice(0, 2000) : a.prompt,
        isBackground: e.background,
        isTeammate: e.isTeammate === true,
        workflowRunId: e.workflow?.runId,
        model: result.model,
      }))
    }

    return result
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId) await change($, e.agentId, (a, now) => withStatus(a, 'running', now))

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId) {
      const tool = String(e.tool)
      await change($, e.agentId, a => ({
        ...a,
        tools: a.tools + 1,
        lastTool: tool,
        toolCounts: { ...a.toolCounts, [tool]: (a.toolCounts?.[tool] ?? 0) + 1 },
      }))
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId) {
      const end =
        e.reason === 'answer' ? 'completed' : e.reason === 'aborted' ? 'killed' : 'failed'
      const used = e.usage ? e.usage.input_tokens + e.usage.output_tokens : 0
      await change($, e.agentId, (a, now) =>
        withStatus(
          { ...a, tokens: a.tokens || used },
          a.isTeammate && end === 'completed' ? 'idle' : end,
          now,
        ),
      )
    }

    return next(e)
  })

  // The band above the prompt: always visible, one line.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, agents)
    const n = counts(list)
    const names = list.filter(a => isWorking(a) && a.isBackground).map(a => a.name ?? a.type)
    const extra = [
      n.foreground ? `${n.foreground} foreground` : '',
      n.idle ? `${n.idle} idle` : '',
      n.failed ? `${n.failed} failed` : '',
    ].filter(Boolean)

    return (
      <Box flexDirection="row" gap={1}>
        <Text color={n.background ? 'success' : undefined} dimColor={!n.background}>
          {n.background ? '●' : '○'}
        </Text>
        <Text weight="semibold" dimColor={!n.background}>
          {n.background} background agent{n.background === 1 ? '' : 's'} working
        </Text>
        {extra.length > 0 && <Text dimColor>· {extra.join(' · ')}</Text>}
        {names.length > 0 && e.props.bodyColumns > 90 && (
          <Text dimColor wrap="truncate-end">
            · {names.slice(0, 3).join(', ')}
            {names.length > 3 ? ` +${names.length - 3}` : ''}
          </Text>
        )}
        <Button key="open" label="Agents" onPress={() => void open($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text, Progress } = $.ui.resolve(e)
    const list = await read($, agents)
    const now = (await read($, clock)) || (await $.clock.now())
    const view = await read($, filter)
    const pick = await read($, selected)
    const n = counts(list)
    const live = n.background + n.foreground
    const ended = list.filter(isEnded).length
    const cols = Math.max(30, e.props.bodyColumns)

    // Small form of a minimized pane: a glance, no presses.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          <Text weight="semibold" color={live ? 'success' : undefined} dimColor={!live}>
            {live ? '●' : '○'} {live} working
          </Text>
          {list
            .filter(isWorking)
            .slice(0, 4)
            .map(a => (
              <Text dimColor wrap="truncate-end">
                {a.name ?? a.type} · {duration(now - a.startTime)}
              </Text>
            ))}
        </Box>
      )
    }

    const shown = visible(list, view === 'all')
    const rows = tree(shown)
    const focus = list.find(a => a.id === pick)

    const select = (id: string) => () =>
      void update($, selected, cur => (cur === id ? '' : id))

    const header = (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text size="heading" weight="bold" color={live ? 'success' : undefined}>
            {live}
          </Text>
          <Text weight="semibold">{live === 1 ? 'agent working' : 'agents working'}</Text>
        </Box>
        <Text dimColor wrap="truncate-end">
          {[
            n.idle ? `${n.idle} idle` : '',
            n.done ? `${n.done} done` : '',
            n.failed ? `${n.failed} failed` : '',
            n.tokens ? `${tokens(n.tokens)} tokens` : '',
            n.costUsd ? `~$${n.costUsd.toFixed(2)} est.` : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Nothing has run yet'}
        </Text>
      </Box>
    )

    const tabs = (
      <Box flexDirection="row" gap={1}>
        <Button
          key="tab-active"
          variant={view === 'active' ? 'primary' : 'secondary'}
          onPress={() => void update($, filter, () => 'active' as Filter)}
        >
          Active {list.length - ended}
        </Button>
        <Button
          key="tab-all"
          variant={view === 'all' ? 'primary' : 'secondary'}
          onPress={() => void update($, filter, () => 'all' as Filter)}
        >
          All {list.length}
        </Button>
        {view === 'all' && ended > 0 && (
          <Button
            key="clear"
            plain
            onPress={() => {
              void update($, agents, l => l.filter(a => !isEnded(a)))
              void update($, filter, () => 'active' as Filter)
            }}
          >
            Clear finished
          </Button>
        )}
      </Box>
    )

    const empty =
      rows.length === 0 ? (
        <Box flexDirection="column" paddingY={1}>
          <Text dimColor>
            {list.length === 0
              ? 'No agents yet. They show up here as soon as one is spawned.'
              : 'No agents working right now.'}
          </Text>
          {view === 'active' && ended > 0 && (
            <Button key="show-ended" plain onPress={() => void update($, filter, () => 'all' as Filter)}>
              Show {ended} finished
            </Button>
          )}
        </Box>
      ) : null

    // The spawn tree: one pressable row per agent, connectors showing who started whom.
    const treeView = (
      <Box flexDirection="column">
        {rows.length > 0 && (
          <Text dimColor>◆ main session</Text>
        )}
        {rows.map(({ agent: a, isLast, rails }) => {
          const look = LOOK[a.status]
          const lead = `${rails.map(more => (more ? '│ ' : '  ')).join('')}${isLast ? '└ ' : '├ '}`
          const name = a.name ?? a.type
          const age = duration((a.endTime ?? now) - a.startTime)
          const room = cols - lead.length - name.length - age.length - 8
          const isPicked = a.id === pick
          return (
            <Button key={`row:${a.id}`} plain onPress={select(a.id)}>
              <Text dimColor>{lead}</Text>
              <Text color={look.color}>{look.mark}</Text>{' '}
              <Text weight={isPicked ? 'bold' : 'semibold'} dimColor={isEnded(a)}>
                {name}
              </Text>{' '}
              <Text dimColor>{room > 6 ? clip(a.description, room) : ''}</Text>{' '}
              <Text dimColor mono>
                {age}
              </Text>
            </Button>
          )
        })}
      </Box>
    )

    let card = null
    if (focus) {
      const look = LOOK[focus.status]
      const said = await recent($, focus.id)
      const kids = list.filter(a => a.parentId === focus.id).length
      const parent = focus.parentId ? list.find(a => a.id === focus.parentId) : undefined
      const share = focus.contextWindow ? focus.tokens / focus.contextWindow : undefined
      const byTool = Object.entries(focus.toolCounts ?? {})
        .sort((x, y) => y[1] - x[1])
        .slice(0, 5)
        .map(([t, c]) => `${t} ${c}`)
        .join(' · ')
      const field = (label: string, value: string) =>
        value ? (
          <Box flexDirection="row" gap={1}>
            <Box width={10} flexShrink={0}>
              <Text dimColor>{label}</Text>
            </Box>
            <Text wrap="truncate-end">{value}</Text>
          </Box>
        ) : null
      const spark =
        e.surface !== 'terminal' && focus.samples.length > 2
          ? sparkSvg(focus.samples, 120, 24, SPARK)
          : ''
      const { Svg } = e.surface === 'terminal' ? { Svg: undefined } : $.ui.resolve(e)

      card = (
        <Box flexDirection="column" borderStyle="round" borderDimColor paddingX={1} gap={1}>
          <Box flexDirection="row" justifyContent="space-between" gap={1}>
            <Text weight="bold" wrap="truncate-end">
              <Text color={look.color}>{look.mark}</Text> {focus.name ?? focus.type}
            </Text>
            <Text color={look.color} weight="semibold">
              {look.word}
            </Text>
          </Box>
          <Text>{focus.description}</Text>

          <Box flexDirection="column">
            {field('Type', focus.type)}
            {field('Runs', tags(focus).join(' · '))}
            {field('Model', [focus.model ? shortModel(focus.model) : '', focus.effort ? `effort ${focus.effort}` : ''].filter(Boolean).join(' · '))}
            {field('Time', `${duration((focus.endTime ?? now) - focus.startTime)}${isEnded(focus) ? '' : ' so far'}`)}
            {field('Tokens', focus.tokens ? `${tokens(focus.tokens)}${focus.costUsd ? `  ·  ~$${focus.costUsd.toFixed(2)} est.` : ''}` : '')}
            {field('Tools', focus.tools ? `${focus.tools} calls${byTool ? `  ·  ${byTool}` : ''}` : '')}
            {field('Parent', parent ? parent.name ?? parent.type : 'main session')}
            {field('Children', kids ? String(kids) : '')}
            {field('Folder', focus.cwd ?? '')}
          </Box>

          {share !== undefined && (
            <Progress
              label="Context used"
              value={Math.min(1, share)}
              valueText={`${Math.round(share * 100)}% of ${tokens(focus.contextWindow ?? 0)}`}
              color={share > 0.8 ? 'error' : share > 0.6 ? 'warning' : undefined}
            />
          )}
          {Svg && spark && <Svg source={spark} alt="Token use over the last minute" width={120} height={24} />}

          {focus.activity && (
            <Box flexDirection="column">
              <Text dimColor size="caption">NOW</Text>
              <Text maxLines={3}>{focus.activity}</Text>
            </Box>
          )}

          {said && said.calls.length > 0 && (
            <Box flexDirection="column">
              <Text dimColor size="caption">RECENT TOOLS</Text>
              {said.calls.map(c => (
                <Text wrap="truncate-end">
                  <Text color={c.isError ? 'error' : undefined}>{c.isError ? '✗' : '·'}</Text>{' '}
                  <Text weight="semibold">{c.tool}</Text>{' '}
                  <Text dimColor>{clip(inputSummary(c.input), cols)}</Text>
                </Text>
              ))}
            </Box>
          )}

          {said && said.said && (
            <Box flexDirection="column">
              <Text dimColor size="caption">{isEnded(focus) ? 'LAST REPLY' : 'LATEST OUTPUT'}</Text>
              <Text maxLines={5}>{said.said}</Text>
            </Box>
          )}

          {focus.prompt && (
            <Box flexDirection="column">
              <Text dimColor size="caption">TASK</Text>
              <Text maxLines={4} dimColor>
                {focus.prompt}
              </Text>
            </Box>
          )}

          <Box flexDirection="row" gap={1}>
            <Button
              key="view"
              variant="primary"
              onPress={() => void $.ui.view({ agentId: focus.id })}
            >
              Open transcript
            </Button>
            <Button key="close" role="dismiss" onPress={() => void update($, selected, () => '')}>
              Close
            </Button>
          </Box>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {header}
        {tabs}
        {empty}
        {treeView}
        {card}
        {!focus && rows.length > 0 && <Text dimColor size="caption">Select an agent for details.</Text>}
      </Box>
    )
  })
}
