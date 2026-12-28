import { APP } from './config.js';

/**
 * A folder of the computer where the profiles are kept too. The browser lends
 * it after the person picks it, and may ask again when the app is opened later.
 */
const DATABASE = APP.slug;
const STORE = 'folders';
const KEY = 'backup';
const ACCESS = { mode: 'readwrite' };

/** Wait for a request to the database. */
const finished = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Text and numbers go in localStorage. A folder can only be kept here. */
async function withStore(mode, use) {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await finished(opening);
  try {
    return await finished(use(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

/** Remembers which folder it is. */
const folderMemory = {
  read: () => withStore('readonly', (store) => store.get(KEY)),
  write: (folder) => withStore('readwrite', (store) => store.put(folder, KEY)),
  clear: () => withStore('readwrite', (store) => store.delete(KEY)),
};

/** Whether the file is just not there. */
const isMissing = (error) => error?.name === 'NotFoundError';

/** The folder in use, and whether the browser lets us in. */
export class Folder {
  /**
   * @param {{ pick?: Function, memory?: typeof folderMemory }} browser
   */
  constructor({ pick = globalThis.showDirectoryPicker?.bind(globalThis), memory = folderMemory } = {}) {
    this.pick = pick;
    this.memory = memory;
    this.handle = null;
    /** @type {'off'|'paused'|'on'} */
    this.state = 'off';
  }

  /** Only Chrome, Edge and the like can do this. */
  get available() {
    return typeof this.pick === 'function';
  }

  /** Name of the folder, empty when there is none. */
  get name() {
    return this.handle?.name ?? '';
  }

  /** Take the folder of the last time, if the browser still allows it. */
  async remember() {
    if (!this.available) return;
    try {
      this.handle = await this.memory.read() ?? null;
      if (this.handle) this.state = await this.handle.queryPermission(ACCESS) === 'granted' ? 'on' : 'paused';
    } catch (error) {
      console.error(error);
      this.handle = null;
      this.state = 'off';
    }
  }

  /** @returns {Promise<boolean>} False when the person changed their mind. */
  async choose() {
    let handle;
    try {
      handle = await this.pick({ id: APP.slug, ...ACCESS });
    } catch (error) {
      if (error?.name === 'AbortError') return false;
      throw error;
    }
    this.handle = handle;
    this.state = 'on';
    try {
      await this.memory.write(handle);
    } catch (error) {
      // It works all the same until the app is closed.
      console.error(error);
    }
    return true;
  }

  /** Ask for permission again. It needs a click. */
  async resume() {
    if (this.handle && await this.handle.requestPermission(ACCESS) === 'granted') this.state = 'on';
    return this.state === 'on';
  }

  /** Stop using it. Its files stay where they are. */
  async forget() {
    this.handle = null;
    this.state = 'off';
    await this.memory.clear();
  }

  /** @returns {Promise<string|null>} Null when there is no such file. */
  async read(file) {
    try {
      const handle = await this.handle.getFileHandle(file);
      return await (await handle.getFile()).text();
    } catch (error) {
      if (isMissing(error) && await this.#exists()) return null;
      throw error;
    }
  }

  /** Write a file and make sure it was kept. The old one stays until the new one is complete. */
  async write(file, text) {
    const handle = await this.handle.getFileHandle(file, { create: true });
    const stream = await handle.createWritable();
    try {
      await stream.write(text);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
    if (await (await handle.getFile()).text() !== text) throw new Error(`${file} was not kept`);
  }

  /** A folder that is gone, such as a drive without connection, is not an empty one. */
  async #exists() {
    try {
      await this.handle.keys().next();
      return true;
    } catch {
      return false;
    }
  }
}
