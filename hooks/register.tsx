import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentNode, AgentState } from '../types'
import { COLOR, graph } from './graph'
import {
  counts,
  duration,
  isEnded,
  isWorking,
  meta,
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
const showFinished = atom({ plugin: 'agent-map', key: 'showFinished' } as const, true)

const MARK = {
  pending: '◌',
  running: '●',
  waiting: '◐',
  idle: '○',
  completed: '✓',
  failed: '✗',
  killed: '■',
} as const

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
            activity: one.label !== one.description ? one.label.replace(/\s+/g, ' ') : a.activity,
            startTime: one.startTime,
            tokens: one.tokenCount || a.tokens,
            contextWindow: one.contextWindowSize ?? a.contextWindow,
            samples: one.tokenSamples,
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
  return $.ui.open({ id: PANE, title: 'Agent map', columns: 76 })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'agent-map',
      description: 'Show how the agents of this session are connected',
    })
    $.clock.every(2000, () => void refresh($).catch(() => {}))
    void refresh($).catch(() => {})

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await update($, agents, () => [])

    return next(e)
  })

  on('command.run', { command: 'agent-map' }, async $ => {
    await refresh($).catch(() => {})
    await open($)

    // A Remote Control viewer sees the command's text but not the pane, and
    // `isPlaced` speaks for the local screen, so the words are always sent.
    const now = await $.clock.now()
    const rows = tree(await read($, agents)).map(
      ({ agent: a, depth }) =>
        `${'  '.repeat(depth)}${MARK[a.status]} ${a.type}: ${a.description} (${[a.status, ...meta(a, now)].join(', ')})`,
    )
    const n = counts(await read($, agents))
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
      await change($, e.agentId, a => ({ ...a, tools: a.tools + 1, lastTool: String(e.tool) }))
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
    const names = list
      .filter(a => isWorking(a) && a.isBackground)
      .map(a => a.name ?? a.type)
    const extra = [
      n.foreground ? `${n.foreground} foreground` : '',
      n.idle ? `${n.idle} idle` : '',
      n.done ? `${n.done} done` : '',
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
        <Button key="open" label="Map" onPress={() => void open($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const list = await read($, agents)
    const now = await read($, clock)
    const all = await read($, showFinished)
    const shown = visible(list, all)
    const n = counts(list)

    const summary = [
      `${n.background + n.foreground} working`,
      `${n.idle} idle`,
      `${n.done} done`,
      `${n.failed} failed`,
      `${tokens(n.tokens)} tokens`,
      n.costUsd ? `~$${n.costUsd.toFixed(2)} est.` : '',
    ]
      .filter(Boolean)
      .join(' · ')

    const { Box, Button, Text } = $.ui.resolve(e)
    const controls = (
      <Box flexDirection="row" gap={1}>
        <Button
          key="finished"
          label={all ? 'Hide finished' : 'Show finished'}
          onPress={() => void update($, showFinished, v => !v)}
        />
        <Button
          key="clear"
          label="Clear finished"
          onPress={() => void update($, agents, l => l.filter(a => !isEnded(a)))}
        />
      </Box>
    )
    const empty = (
      <Text dimColor>
        {list.length ? 'No agent is active.' : 'No agents yet. They appear here once spawned.'}
      </Text>
    )

    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text dimColor>{summary}</Text>
          {controls}
          <Text bold>◆ Main session</Text>
          {shown.length === 0 && empty}
          {tree(shown).map(({ agent: a, isLast, rails }) => {
            const rail = rails.map(hasMore => (hasMore ? '│  ' : '   ')).join('')
            const under = `${rail}${isLast ? '   ' : '│  '}`
            return (
              <Box key={a.id} flexDirection="column">
                <Text wrap="truncate-end">
                  <Text dimColor>
                    {rail}
                    {isLast ? '└─ ' : '├─ '}
                  </Text>
                  <Text color={COLOR[a.status]}>{MARK[a.status]} </Text>
                  <Text bold>{a.name ?? a.type}</Text> {a.description}
                </Text>
                <Text dimColor wrap="truncate-end">
                  {under}
                  {[a.status, ...meta(a, now)].join(' · ')}
                </Text>
                <Text dimColor wrap="truncate-end">
                  {under}
                  {[...tags(a), a.activity || (a.lastTool ? `last: ${a.lastTool}` : '')]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Box>
            )
          })}
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const width = Math.min(760, Math.max(320, Math.round(e.props.bodyColumns * 8)))
    const drawing = graph(shown, now, width)
    const alt = [
      summary,
      ...tree(shown).map(
        ({ agent: a, depth }) =>
          `${'  '.repeat(depth)}${a.type}: ${a.description}, ${a.status}, ${duration((a.endTime ?? now) - a.startTime)}`,
      ),
    ].join('\n')

    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>{summary}</Text>
        {controls}
        <Svg source={drawing.source} alt={alt} width={drawing.width} height={drawing.height} />
        {shown.length === 0 && empty}
      </Box>
    )
  })
}
