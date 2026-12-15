/**
 * RxCanvas host bridge (added for the clinic app; not part of the original module).
 *
 * When this page is embedded by the app as  index.html?bridge=<key>, points are not kept in this
 * page's own localStorage: they are read from and written to the parent page (same origin), which
 * stores them in the intake form being edited. Opened on its own, the module works exactly as before.
 *
 * Parent contract:  window.__rxBodyMap[key] = { get(): Point[], set(points: Point[]): void, mode?: string }
 */
(function (root) {
  'use strict';
  const BodyMap = (root.BodyMap = root.BodyMap || {});
  const key = new URLSearchParams(root.location.search).get('bridge');
  let bridge = null;
  try {
    bridge = key && root.parent !== root && root.parent.__rxBodyMap ? root.parent.__rxBodyMap[key] : null;
  } catch {
    bridge = null; // cross-origin parent: no bridge
  }
  if (!bridge) return;

  document.documentElement.classList.add('rx-embedded');
  const { LocalStore, normalise, isValidPoint } = BodyMap.store;

  class HostStore extends LocalStore {
    constructor() {
      super();
      this.kind = 'host';
      this.available = true;
      this.label = 'Saved with the intake form';
    }
    read() {
      try {
        return JSON.parse(JSON.stringify(bridge.get() || []));
      } catch {
        return [];
      }
    }
    write(all) {
      bridge.set(JSON.parse(JSON.stringify(all)));
    }
    /** No seeding from data/points.js: each patient's map starts from what the form holds. */
    list() {
      return this.read().filter(isValidPoint).map(normalise);
    }
  }

  BodyMap.host = {
    createStore: () => new HostStore(),
    initialMode: bridge.mode || null,
  };
})(typeof window !== 'undefined' ? window : globalThis);
