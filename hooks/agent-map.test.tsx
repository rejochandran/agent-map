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
    title: 'Agents',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const spawn = (description: string, extra: object = {}) => ({
  tool_use_id: 'u',
  prompt: `Please ${description}`,
  description,
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-haiku',
  background: true,
  fork: false,
  ...extra,
})

const done = (agentId: string) => ({
  turnId: 't',
  agentId,
  reason: 'answer',
  answer: 'ok',
  durationMs: 10,
  isAborted: false,
})

// Three agents: a parent and its child still running, one finished.
async function seed($: any, on: any) {
  let next = 0
  on('clock.now', () => ({ value: 1000 }))
  on('agent.spawn', () => ({ model: 'claude-haiku', agentId: ['p', 'c', 'f'][next++] }))
  on('turn.complete', () => ({ text: '' }))
  on('session.messages', () => ({
    value: [
      {
        role: 'assistant',
        text: 'Found three callers.',
        toolUses: [{ tool_use_id: 'x', tool: 'Grep', input: { pattern: 'authMiddleware' } }],
      },
    ],
  }))
  on('ui.view', () => ({ value: {} }))
  await $.agent.spawn(spawn('plan the refactor'))
  await $.agent.spawn(spawn('find callers', { parentAgentId: 'p' }))
  await $.agent.spawn(spawn('old lookup'))
  await $.turn.complete(done('f'))
}

test('the band counts working background agents on every surface', async ($, on) => {
  await seed($, on)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /working/ }))?.text).toMatch(/^2 background agents/)
    await ui.unmount()
  }
})

test('finished agents are hidden until All is chosen', async ($, on) => {
  await seed($, on)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Button', key: 'row:p' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'row:c' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'row:f' })).toBeUndefined()

    await ui.press({ key: 'tab-all' })
    expect(await ui.find({ type: 'Button', key: 'row:f' })).toBeDefined()
    await ui.press({ key: 'tab-active' })
    await ui.unmount()
  }
})

test('pressing an agent opens its details', async ($, on) => {
  await seed($, on)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /Found three callers/ })).toBeUndefined()

    await ui.press({ key: 'row:c' })
    expect(await ui.find({ type: 'Text', text: /Found three callers/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /authMiddleware/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Please find callers/ })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'view' })).toBeDefined()

    await ui.press({ key: 'close' })
    expect(await ui.find({ type: 'Button', key: 'view' })).toBeUndefined()
    await ui.unmount()
  }
})

test('a widget shows a glance', async ($, on) => {
  await seed($, on)
  const ui = await $.ui.mount({
    ...PANE,
    surface: 'desktop',
    props: { ...PANE.props, placement: 'widget' },
  })
  expect((await ui.find({ type: 'Text', text: /working/ }))?.text).toMatch(/2 working/)
  await ui.unmount()
})
