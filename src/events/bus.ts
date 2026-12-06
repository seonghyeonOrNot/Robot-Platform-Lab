import type { CommandRecord, LogEvent, Observation } from '@/domain/models/runtime'

export type AppEvent =
  | { type: 'location.created' | 'location.updated' | 'location.deleted'; id: string }
  | { type: 'machine.created' | 'machine.updated'; id: string }
  | { type: 'machine.deleted'; id: string; partIds: string[] }
  | { type: 'command.executed'; machineId: string; command: CommandRecord }
  | { type: 'log.recorded'; log: LogEvent }
  | { type: 'observation.captured'; observation: Observation }
  | { type: 'config.saved'; partId: string; version: number; source: string }
  | { type: 'dataset.changed' }
  | { type: 'observation.updated'; id: string }
  | { type: 'training.updated'; jobId: string }
  | { type: 'model.registered'; modelId: string }
  | { type: 'fragment.changed'; fragmentId: string; partIds: string[] }
  | { type: 'org.changed' }
  | { type: 'machine.status_changed'; id: string; status: string }

type Listener = (e: AppEvent) => void

export class EventBus {
  private listeners = new Set<Listener>()
  subscribe(l: Listener) {
    this.listeners.add(l)
    return () => { this.listeners.delete(l) }
  }
  emit(e: AppEvent) {
    for (const l of this.listeners) l(e)
  }
}
