/**
 * Lightweight reactive application store for Mapping Elf.
 *
 * Designed for incremental extraction of domain controllers out of src/main.js
 * without introducing third-party state dependencies or changing persisted
 * localStorage keys (see src/modules/stateKeys.js).
 */

const DEFAULT_STATE = () => ({
  route: {
    mode: 'walking',
    roundTrip: false,
    oLoop: false,
    waypoints: [],
    coordinates: [],
    distanceMeters: 0,
    elevationGain: 0,
    elevationLoss: 0,
  },
  weather: {
    busy: false,
    anchorTime: null,
    selectedPointKey: null,
  },
  catchment: {
    blockEnabled: true,
    infoEnabled: true,
    busy: false,
  },
  ui: {
    language: 'zh-TW',
    theme: 'dark',
    bottomPanelView: 'elev',
    activeTool: null,
  },
  pace: {
    unit: 'kmh',
    activity: 'hiking',
    calibrationEnabled: false,
    calibrationFactor: 1,
    calibrationTrackCount: 0,
  },
  favorites: {
    count: 0,
    max: 10,
    currentSavedId: null,
  },
  elevationMarkers: {
    count: 0,
    showWpIcon: true,
    showImIcon: true,
  },
  versions: {
    route: 0,
    waypoint: 0,
    pace: 0,
    elevation: 0,
    weather: 0,
    catchment: 0,
  },
});

export function createAppStore(initialOverrides = {}) {
  const state = DEFAULT_STATE();
  for (const [slice, value] of Object.entries(initialOverrides)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && state[slice]) {
      state[slice] = { ...state[slice], ...value };
    } else {
      state[slice] = value;
    }
  }

  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();

  function emit(slice, prevSlice) {
    const sliceListeners = listeners.get(slice);
    if (sliceListeners) {
      for (const fn of sliceListeners) {
        fn(state[slice], prevSlice, state);
      }
    }
    const wildcard = listeners.get('*');
    if (wildcard) {
      for (const fn of wildcard) {
        fn(slice, state[slice], prevSlice, state);
      }
    }
  }

  return {
    /** Return the full live state object (read-only by convention). */
    getState() {
      return state;
    },

    /** Return a specific state slice (e.g. 'route', 'weather', 'ui', 'versions'). */
    getSlice(slice) {
      return state[slice];
    },

    /**
     * Shallow-merge a partial update into a slice and notify subscribers.
     * Optionally bumps a monotonic version counter (e.g. { bumpVersion: 'route' }).
     */
    patch(slice, partial, options = {}) {
      if (!(slice in state)) {
        throw new Error(`Unknown appStore slice: "${slice}"`);
      }
      const prev = state[slice];
      state[slice] = { ...prev, ...partial };
      if (options.bumpVersion) {
        this.bumpVersion(options.bumpVersion);
      }
      emit(slice, prev);
      return state[slice];
    },

    /**
     * Increment and return a monotonic async guard version counter.
     * Replaces ad-hoc module-level counters for stale-response cancellation.
     */
    bumpVersion(key) {
      if (!(key in state.versions)) {
        state.versions[key] = 0;
      }
      const prev = { ...state.versions };
      state.versions[key] += 1;
      emit('versions', prev);
      return state.versions[key];
    },

    /** Read a monotonic version counter without mutating it. */
    getVersion(key) {
      return state.versions[key] || 0;
    },

    /**
     * Subscribe to updates on a specific slice (or '*' for all slices).
     * Returns an unsubscribe function.
     */
    subscribe(slice, listener) {
      if (!listeners.has(slice)) {
        listeners.set(slice, new Set());
      }
      const set = listeners.get(slice);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(slice);
      };
    },

    /** Reset store state (useful in unit tests). */
    reset() {
      const fresh = DEFAULT_STATE();
      for (const key of Object.keys(fresh)) {
        const prev = state[key];
        state[key] = fresh[key];
        emit(key, prev);
      }
    },
  };
}

export const appStore = createAppStore();
