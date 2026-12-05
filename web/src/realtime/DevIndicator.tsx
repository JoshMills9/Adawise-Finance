// Dev-only WebSocket connection state badge — stripped from production builds.
import { useSyncExternalStore } from 'react'
import { connectionManager, type ConnectionState } from './connectionManager'

function useConnectionState(): ConnectionState {
  return useSyncExternalStore(
    cb => connectionManager.subscribe(cb),
    () => connectionManager.getState(),
  )
}

const BG: Record<ConnectionState, string> = {
  idle: '#6b7280',
  connecting: '#d97706',
  connected: '#16a34a',
  degraded: '#b45309',
  disabled: '#dc2626',
}

export function DevIndicator() {
  const state = useConnectionState()
  return (
    <div
      style={{
        // Pinned to the top so it overlays the thread, never the composer/keyboard,
        // and never adds to a chat screen's layout height.
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top) + 6px)',
        right: 10,
        zIndex: 9999,
        background: BG[state],
        color: '#fff',
        fontSize: 10,
        fontFamily: 'monospace',
        padding: '2px 7px',
        borderRadius: 4,
        pointerEvents: 'none',
        opacity: 0.85,
        letterSpacing: '0.02em',
      }}
    >
      ws:{state}
    </div>
  )
}
