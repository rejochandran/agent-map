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
  status: AgentState
  isBackground: boolean
  isTeammate: boolean
  workflowRunId?: string
  spawnedBy?: string
  model?: string
  activity?: string
  startTime: number
  endTime?: number
  tokens: number
  contextWindow?: number
  samples: number[]
  tools: number
  lastTool?: string
  costUsd?: number
}

declare module 'claude-code' {
  interface PluginState {
    'agent-map': {
      agents: Shaped<AgentNode[]>
      now: number
      showFinished: boolean
    }
  }
}
