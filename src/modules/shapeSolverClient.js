/**
 * Mapping Elf — Shape Solver Client
 *
 * Thin RPC wrapper around shapeSolver.worker.js with a lazy in-process
 * fallback when Worker is unavailable (e.g. Node unit tests). Intentionally
 * avoids statically importing shapeSolverCore.js so shapeLayeredSolver.js
 * stays out of the main entry chunk.
 */

function createAbortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function reviveError(errPayload) {
  const err = new Error(errPayload?.message || 'Shape solver worker error');
  err.name = errPayload?.name || 'Error';
  return err;
}

export function createShapeSolverClient({ workerFactory } = {}) {
  const useWorker = typeof workerFactory === 'function' || typeof Worker !== 'undefined';

  let worker = null;
  let nextId = 1;
  const pending = new Map();
  let handlersPromise = null;

  function rejectAllPending(err) {
    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) {
      entry.cleanup?.();
      entry.reject(err);
    }
  }

  function resetWorker() {
    const current = worker;
    worker = null;
    if (current) {
      current.onmessage = null;
      current.onerror = null;
      current.onmessageerror = null;
      current.terminate();
    }
  }

  function terminate() {
    resetWorker();
    if (pending.size > 0) {
      rejectAllPending(createAbortError());
    }
  }

  function ensureWorker() {
    if (worker) return worker;
    const instance =
      typeof workerFactory === 'function'
        ? workerFactory()
        : new Worker(new URL('./shapeSolver.worker.js', import.meta.url), { type: 'module' });

    instance.onmessage = (event) => {
      const msg = event.data || {};
      const entry = pending.get(msg.id);
      if (!entry) return;

      if (msg.type === 'progress') {
        entry.onProgress?.(msg.payload);
        return;
      }

      pending.delete(msg.id);
      entry.cleanup?.();
      if (msg.type === 'result') {
        entry.resolve(msg.payload);
      } else {
        entry.reject(reviveError(msg.error));
      }
    };

    instance.onerror = (event) => {
      const err = new Error(event?.message || 'Shape solver worker crashed');
      resetWorker();
      rejectAllPending(err);
    };

    instance.onmessageerror = () => {
      const err = new Error('Shape solver worker message error');
      resetWorker();
      rejectAllPending(err);
    };

    worker = instance;
    return instance;
  }

  async function callInProcess(action, payload, { signal, onProgress } = {}) {
    if (signal?.aborted) throw createAbortError();
    if (!handlersPromise) {
      handlersPromise = import('./shapeSolverCore.js').then((mod) => mod.createShapeSolverHandlers());
    }
    const handlers = await handlersPromise;
    if (signal?.aborted) throw createAbortError();

    const handler =
      typeof action === 'string' && Object.prototype.hasOwnProperty.call(handlers, action)
        ? handlers[action]
        : null;
    if (typeof handler !== 'function') {
      throw new Error(`Unknown shape solver action: ${String(action)}`);
    }

    const result = await handler(payload, { onProgress, signal });
    if (signal?.aborted) throw createAbortError();
    return result;
  }

  function call(action, payload, { signal, onProgress } = {}) {
    if (!useWorker) {
      return callInProcess(action, payload, { signal, onProgress });
    }
    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    const id = nextId++;
    const activeWorker = ensureWorker();

    return new Promise((resolve, reject) => {
      const onAbort = () => {
        // Terminate immediately so synchronous Dijkstra/KD-Tree loops stop.
        terminate();
      };
      const cleanup = () => {
        if (signal && typeof signal.removeEventListener === 'function') {
          signal.removeEventListener('abort', onAbort);
        }
      };

      pending.set(id, { resolve, reject, onProgress, cleanup });

      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      try {
        activeWorker.postMessage({ id, action, payload });
      } catch (err) {
        pending.delete(id);
        cleanup();
        reject(err);
      }
    });
  }

  return { call, terminate };
}

export const shapeSolverClient = createShapeSolverClient();
