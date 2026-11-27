import { expect, test } from 'claude-code/testing'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const BAND = {
  plugin: 'agent-map',
  component: 'AbovePrompt',
  requestId: 'above',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const PANE = {
  plugin: 'agent-map',
  component: 'Pane',
  requestId: 'agent-map',
  props: {
    title: 'Agent map',
    isFocused: false,
    bodyColumns: 76,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const agent = (id: string, extra: object) => ({
  id,
  type: 'Explore',
  description: `task <${id}> & more`,
  status: 'running',
  isBackground: true,
  isTeammate: false,
  startTime: 0,
  tokens: 1200,
  samples: [1, 5, 9],
  tools: 2,
  ...extra,
})

const stored = [
  agent('a', {}),
  agent('b', { parentId: 'a', type: 'general-purpose' }),
  agent('c', { status: 'completed', endTime: 5000 }),
  agent('d', { isBackground: false }),
]

test('the band counts working background agents on every surface', async ($, on) => {
  on('state.get', (_, e) => ({
    value: {
      value: e.key === 'agents' ? { shape: 'agents-1', value: stored } : undefined,
      version: 1,
    },
  }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /background agent/ })).toBeDefined()
    await ui.unmount()
  }
})

test('the pane draws on every surface', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /working/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a spawn then its end moves the count', async ($, on) => {
  on('clock.now', () => ({ value: 1000 }))
  on('agent.spawn', () => ({ model: 'claude-haiku', agentId: 'x1' }))
  on('turn.complete', () => ({ text: '' }))

  await $.agent.spawn({
    tool_use_id: 'u',
    prompt: 'look',
    description: 'look around',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-haiku',
    background: true,
    fork: false,
  })

  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await band.find({ type: 'Text', text: /working/ }))?.text).toMatch(/^1 background agent /)

  await $.turn.complete({
    turnId: 't',
    agentId: 'x1',
    reason: 'answer',
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
  })
  expect((await band.find({ type: 'Text', text: /working/ }))?.text).toMatch(/^0 background/)
  await band.unmount()
})
