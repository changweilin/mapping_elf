/**
 * Mapping Elf — Shape Solver Web Worker
 *
 * Hosts heavy road-graph loading and layered shape-routing computations off
 * the main thread.
 */
import { createShapeSolverHandlers } from './shapeSolverCore.js';

const handlers = createShapeSolverHandlers();

self.onmessage = async (event) => {
  const { id, action, payload } = event.data || {};
  const handler =
    typeof action === 'string' && Object.prototype.hasOwnProperty.call(handlers, action)
      ? handlers[action]
      : null;

  if (typeof handler !== 'function') {
    self.postMessage({
      id,
      type: 'error',
      error: {
        name: 'Error',
        message: `Unknown shape solver action: ${String(action)}`,
      },
    });
    return;
  }

  try {
    const result = await handler(payload, {
      onProgress: (info) => {
        self.postMessage({ id, type: 'progress', payload: info });
      },
    });
    self.postMessage({ id, type: 'result', payload: result });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      error: {
        name: err?.name || 'Error',
        message: err?.message || String(err),
      },
    });
  }
};
