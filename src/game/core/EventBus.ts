/** Barramento de eventos tipado para desacoplar os módulos do jogo. */
export interface GameEvents {
  toast: { text: string; tone?: 'info' | 'good' | 'warn' | 'bad' };
  itemGained: { id: string; amount: number };
  crafted: { recipeId: string };
  built: { moduleId: string };
  moduleDestroyed: { moduleId: string };
  meteorCaptured: { type: string };
  scanned: { fragmentId: string; complete: boolean };
  unlocked: { recipeId: string };
  showerWarning: { seconds: number };
  showerStart: Record<string, never>;
  showerEnd: Record<string, never>;
  playerDied: { cause: string };
  logFound: { logId: string };
  explosion: { x: number; y: number; z: number; radius: number };
  regionEntered: { regionId: string };
  wired: Record<string, never>;
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<string, Handler<never>[]>();
  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>) {
    const list = this.handlers.get(type) ?? [];
    list.push(fn as Handler<never>);
    this.handlers.set(type, list);
  }
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]) {
    this.handlers.get(type)?.forEach((fn) => (fn as Handler<GameEvents[K]>)(payload));
  }
}

export const bus = new EventBus();
