/**
 * Bounded Undo/Redo History Stack for Mapping Elf.
 *
 * Pure, framework-agnostic state-snapshot stack with duplicate suppression
 * and fixed memory ceiling, ready for incremental controller extraction.
 */
export function createUndoHistory({ maxEntries = 50, isEqual = null } = {}) {
  const entries = [];
  let index = -1;

  const equal = isEqual || ((a, b) => JSON.stringify(a) === JSON.stringify(b));

  return {
    push(snapshot) {
      if (index >= 0 && equal(entries[index], snapshot)) {
        return false;
      }
      // Drop any redo tail after branching.
      if (index < entries.length - 1) {
        entries.length = index + 1;
      }
      entries.push(snapshot);
      if (entries.length > maxEntries) {
        entries.shift();
      }
      index = entries.length - 1;
      return true;
    },

    undo() {
      if (index <= 0) return null;
      index -= 1;
      return entries[index];
    },

    redo() {
      if (index < 0 || index >= entries.length - 1) return null;
      index += 1;
      return entries[index];
    },

    current() {
      return index >= 0 ? entries[index] : null;
    },

    replaceCurrent(snapshot) {
      if (index < 0) {
        entries.push(snapshot);
        index = 0;
      } else {
        entries[index] = snapshot;
      }
    },

    canUndo() {
      return index > 0;
    },

    canRedo() {
      return index >= 0 && index < entries.length - 1;
    },

    clear() {
      entries.length = 0;
      index = -1;
    },

    get size() {
      return entries.length;
    },
  };
}
