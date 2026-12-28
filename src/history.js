const LONGEST = 100;

/** Undo and redo, apart for each profile. It lasts while the page is open. */
export class History {
  #past = new Map();

  /** The two lists of a profile, empty the first time. */
  #of(id) {
    if (!this.#past.has(id)) this.#past.set(id, { undo: [], redo: [] });
    return this.#past.get(id);
  }

  /** Remember how a profile was before a change. */
  add(id, setup) {
    const past = this.#of(id);
    past.undo = [...past.undo.slice(1 - LONGEST), setup];
    past.redo = [];
  }

  /** Which of the two buttons have something to do. */
  can(id) {
    const { undo, redo } = this.#of(id);
    return { undo: undo.length > 0, redo: redo.length > 0 };
  }

  /**
   * @param {'undo'|'redo'} way
   * @param {object} now How the profile is now, to be able to come back.
   * @returns {object|null} How it has to be, or null when there is nothing.
   */
  go(id, way, now) {
    const past = this.#of(id);
    const setup = past[way].pop();
    if (setup === undefined) return null;
    past[way === 'undo' ? 'redo' : 'undo'].push(now);
    return setup;
  }
}
