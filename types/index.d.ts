export type AgentState =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'idle'
  | 'completed'
  | 'failed'
  | 'killed'

export type AgentNode = {
  id: string
  parentId?: string
  type: string
  description: string
  name?: string
  prompt?: string
  status: AgentState
  isBackground: boolean
  isTeammate: boolean
  workflowRunId?: string
  spawnedBy?: string
  model?: string
  effort?: string
  cwd?: string
  activity?: string
  startTime: number
  endTime?: number
  tokens: number
  contextWindow?: number
  samples: number[]
  tools: number
  toolCounts?: Record<string, number>
  lastTool?: string
  costUsd?: number
}

export type Filter = 'active' | 'all'

declare module 'claude-code' {
  interface PluginState {
    'agent-map': {
      agents: Shaped<AgentNode[]>
      now: number
      filter: Filter
      selected: string
    }
  }
}
