/**
 * Состояния приложения по заданию.
 * На этапе 3 используются START, LOADING, SCANNING, ERROR;
 * остальные подключаются на этапах 4–7.
 */
export type AppState =
  | 'START'
  | 'LOADING'
  | 'SCANNING'
  | 'AWAKENING'
  | 'PORTAL'
  | 'EAGLE'
  | 'NEW_WORLD'
  | 'IDLE'
  | 'LOST'
  | 'ERROR'
  | 'FALLBACK';

export type StateListener = (state: AppState, previous: AppState | null) => void;

/**
 * Небольшой наблюдаемый автомат без внешних зависимостей.
 * Переходы намеренно не ограничены жёсткой таблицей: сценарий AR
 * возвращается из LOST в прерванное состояние, а из ERROR — в START/LOADING.
 */
export class StateMachine {
  private current: AppState = 'START';
  private readonly listeners = new Set<StateListener>();

  get state(): AppState {
    return this.current;
  }

  set(next: AppState): void {
    if (next === this.current) return;
    const previous = this.current;
    this.current = next;
    for (const listener of this.listeners) listener(next, previous);
  }

  on(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
