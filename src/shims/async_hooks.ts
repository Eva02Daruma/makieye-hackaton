// Browser shim for node:async_hooks AsyncLocalStorage
// Minimal no-op implementation sufficient for client-side bundling
export class AsyncLocalStorage<T> {
  private store: T | undefined;

  run<R>(store: T, callback: (...args: any[]) => R, ...args: any[]): R {
    this.store = store;
    try {
      return callback(...args);
    } finally {
      // leave last store available; server code may rely on getStore()
    }
  }

  getStore(): T | undefined {
    return this.store;
  }

  enterWith(store: T): void {
    this.store = store;
  }

  disable(): void {
    this.store = undefined;
  }

  // Node API includes AsyncResource/exit; not needed for client
}
