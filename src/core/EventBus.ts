export type EventHandler<T = unknown> = (payload: T) => void;

/**
 * Lightweight typed EventBus for decoupling 3D engine state from DOM UI updates.
 * Per SPEC.md & AGENTS.md, requestAnimationFrame must never query or mutate DOM directly.
 */
export class EventBus<Events extends Record<string, unknown> = Record<string, unknown>> {
  private listeners = new Map<keyof Events, Set<EventHandler<unknown>>>();

  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => this.off(event, handler);
  }

  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      handler(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export interface SandboxEvents extends Record<string, unknown> {
  'character:changed': {
    presetId: string;
    roleLabel: string;
    hasLabCoat: boolean;
    hasGloves: boolean;
    propLabel: string;
    motionLabel: string;
    heightMeters: number;
  };
  'metrics:updated': {
    fps: number;
    triangles: number;
    drawCalls: number;
  };
}

export interface GameEvents extends Record<string, unknown> {
  'zone:changed': {
    zoneId: string;
    zoneName: string;
    zoneSubtitle: string;
    accentColor: string;
  };
  'room:transition': {
    phase: 'start' | 'end';
    targetRoomName: string;
  };
  'portal:hint': {
    visible: boolean;
    label: string;
    locked?: boolean;
  };
  'interact:hint': {
    visible: boolean;
    label: string;
    isQuestTarget: boolean;
    screenX: number;
    screenY: number;
  };
  'game:progress': {
    stepCode: string;
    objective: string;
    nextLocation: string;
    nextTarget: string;
    approval: number;
    sanity: number;
    enrollmentPhase: 'prospect' | 'newly_accepted' | 'active_member';
    handsWashed: boolean;
    hasLabCoat: boolean;
    hasGloves: boolean;
    isCompleted: boolean;
    trashDutyActive: boolean;
    trashCollectedCount: number;
    trashTotalCount: number;
    trashCarryingCount: number;
  };
  'clock:updated': {
    fullLabel: string;
    presentCount: number;
    profPresent: boolean;
  };
  'toast:show': {
    message: string;
    tone: 'info' | 'success' | 'warn' | 'danger';
  };
  'duty:overdue': {
    message: string;
  };
  'player:profile': {
    name: string;
    hasLabCoat: boolean;
  };
  'player:telemetry': {
    x: number;
    y: number;
    z: number;
    headingDeg: number;
    speed: number;
    isGrounded: boolean;
    hasLabCoat: boolean;
  };
  'metrics:updated': {
    fps: number;
    triangles: number;
    drawCalls: number;
  };
}
