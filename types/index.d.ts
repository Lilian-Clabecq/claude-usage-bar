// One window. at: when its figure was read (ms); none, older than any. isUnknown: no reading has given it yet,
// so it shows a dash and not a figure. was, changedAt: the figure before its last change and when that came,
// which the drawing rolls from.
export type Limit = {
  kind: string
  percentUsed: number
  resetsAt?: string
  at?: number
  isUnknown?: boolean
  was?: number
  changedAt?: number
}

// fetchedAt: when a conversation last had the server's figures, so the others need not ask again that minute.
export type Usage = {
  limits: Limit[]
  fetchedAt?: number
}

declare module 'claude-code' {
  interface PluginState {
    'barre-usage': { usage: Shaped<Usage | null> }
  }
}
