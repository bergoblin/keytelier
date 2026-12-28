/**
 * Talks to an RK S98 connected by cable, over WebHID.
 *
 * The S98 does not use VIA. Each message is feature report 9: seven bytes of
 * header and up to 512 of data. `READ` and `WRITE` are all the commands that
 * can be sent: the ones that erase or update the firmware are not here.
 */
import { DeviceError } from './transport.js';

export const VENDOR = 0x258a;
export const REGIONS = {
  0x01af: 'US', 0x01bf: 'UK', 0x0223: 'TH', 0x0224: 'DE', 0x022b: 'ES', 0x022f: 'JP', 0x0230: 'RU', 0x023f: 'TW', 0x0241: 'FR',
};
/** The wireless receiver, which takes other messages. */
export const RECEIVER = 0x0150;
const REPORT = 9;
const REPORT_BYTES = 519;
const HEADER = 7;
const PICTURE_PART = 512;
/** Some firmware cuts long answers short, but always sends at least this much. */
const SURE_BYTES = 128;
const TRIES = 8;
/** Sending a report takes this long, in milliseconds, only through some hubs. */
const SLOW_PORT = 100;

/**
 * Two more are left out on purpose: 0x8a for the table of colors and 0x86 for
 * the color of each key. Through a hub, a real one lost its table when it was
 * asked for it, and stayed dark until the colors were sent again.
 */
export const READ = Object.freeze({
  INFO: 0x82, KEYS: 0x83, SETTINGS: 0x84,
});
export const WRITE = Object.freeze({
  KEYS: 0x03, SETTINGS: 0x04, PAINT: 0x06, COLORS: 0x0a, CLOCK: 0x0b, PICTURE: 0x0c, SCREEN: 0x0d,
});
const BLOCKS = [WRITE.KEYS, WRITE.SETTINGS, WRITE.PAINT, WRITE.COLORS];
/** The keyboard says with this number that a message arrived. */
const DONE = 0x06;
/** Messages that take longer than this, in milliseconds, are kept for the report. */
const SLOW = 200;
const ALLOWED = new Set([...Object.values(READ), ...Object.values(WRITE)]);

/** Let some milliseconds go by. */
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The whole report. `length` is the size of the data, sent or asked for. */
export function packet(command, {
  first = 0, second = 0, count = 1, index = 0, data = [], length = data.length,
} = {}) {
  if (!ALLOWED.has(command)) throw new Error(`Command 0x${command.toString(16)} is not allowed`);
  const report = new Uint8Array(REPORT_BYTES);
  report.set([command, first, second, count, index, length & 0xff, length >> 8]);
  report.set(data, HEADER);
  return report;
}

/** Local date and time. The first three bytes are volume, CPU and memory, which a page cannot know. */
export function clockPacket(date) {
  const year = date.getFullYear();
  return packet(WRITE.CLOCK, {
    data: [0, 0, 0, year & 0xff, year >> 8, date.getMonth() + 1, date.getDate(),
      date.getHours(), date.getMinutes(), date.getSeconds(), date.getDay(), 0, 0, 0],
  });
}

/**
 * The data of an answer, or null if it is not one. The keyboard sometimes
 * sends a status message or an empty header instead: those are not settings.
 */
function answerData(received, request, length) {
  // Chrome may or may not include the report number in front.
  const starts = [0, 1].find((skip) => (skip === 0 || received[0] === REPORT)
    && request.slice(0, HEADER).every((value, index) => received[skip + index] === value));
  if (starts === undefined) return null;
  const data = received.slice(starts + HEADER, starts + HEADER + length);
  return data.length >= Math.min(length, SURE_BYTES) ? data : null;
}

/** A group of reports and all the ones inside it. */
const inside = (group) => [group, ...(group.children ?? []).flatMap(inside)];
/** The feature reports of a device, wherever they are. */
const featureReports = (device) => device.collections.flatMap(inside).flatMap((group) => group.featureReports ?? []);
/** Bytes that a report takes. */
const sizeOf = (report) => report.items.reduce((bits, item) => bits + item.reportSize * item.reportCount, 0) / 8;

/** The part of the keyboard that has report 9, out of the ones Chrome gives. */
export function findPart(devices) {
  return devices.find((device) => device.vendorId === VENDOR
    && featureReports(device).some((report) => report.reportId === REPORT && sizeOf(report) === REPORT_BYTES));
}

/** Whether it is an S98 by cable, of any region. */
export const isS98 = (device) => device.vendorId === VENDOR && Object.hasOwn(REGIONS, device.productId);

/** The feature reports of each part, as number:size, to understand a keyboard that is not as expected. */
export function describeParts(devices) {
  return devices.map((device) => `[${featureReports(device).map((report) => `${report.reportId}:${sizeOf(report)}`).join(' ')}]`).join(' ');
}

/** One conversation with the keyboard after another. See the top of the file. */
export class S98 {
  /** @param {HIDDevice} device */
  constructor(device, { pause = 15, ackTime = 1000 } = {}) {
    Object.assign(this, { device, pause, ackTime, queue: Promise.resolve() });
    /** The last slow messages: which one, how long it took and how many tries failed. */
    this.slow = [];
    this.failed = 0;
    /** The least time that sending a report took. */
    this.fastest = Infinity;
  }

  /** Take the keyboard, unless another program has it. */
  async open() {
    try {
      if (!this.device.opened) await this.device.open();
    } catch (error) {
      throw new DeviceError('errorBusy', String(error));
    }
  }

  /** Let go of it. */
  async close() {
    if (this.device.opened) await this.device.close();
  }

  /** One conversation at a time: messages that overlap get mixed answers. */
  #inTurn(task) {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Do something with one message, and keep how long it took if it was slow. */
  async #timed(command, task) {
    const [start, failed] = [performance.now(), this.failed];
    try {
      return await task();
    } finally {
      const took = Math.round(performance.now() - start);
      if (took > SLOW) {
        this.slow = [...this.slow.slice(-99), {
          at: new Date().toISOString(), command: `0x${command.toString(16)}`, took, failed: this.failed - failed,
        }];
      }
    }
  }

  /** After a rest the keyboard can miss the first message, so it is sent once more. */
  async #send(make) {
    try {
      const start = performance.now();
      await this.device.sendFeatureReport(REPORT, make());
      this.fastest = Math.min(this.fastest, performance.now() - start);
    } catch {
      this.failed += 1;
      await wait(this.pause);
      try {
        await this.device.sendFeatureReport(REPORT, make());
      } catch (error) {
        throw new DeviceError('errorSilent', String(error));
      }
    }
  }

  /** Ask for something, again if what comes back is not the answer. */
  #read(command, options) {
    const request = packet(command, options);
    return this.#inTurn(() => this.#timed(command, async () => {
      for (let attempt = 0; attempt < TRIES; attempt += 1) {
        await this.#send(() => request);
        const view = await this.device.receiveFeatureReport(REPORT).catch((error) => { throw new DeviceError('errorSilent', String(error)); });
        const data = answerData(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), request, options.length);
        if (data) return data;
        this.failed += 1;
        await wait(this.pause);
      }
      throw new DeviceError('errorUnexpected');
    }));
  }

  /**
   * Whether the port is one of those where long answers never come, and asking
   * for them can spoil what the keyboard has. Known after any message.
   */
  get slowPort() { return Number.isFinite(this.fastest) && this.fastest > SLOW_PORT; }

  /** Version, as four digits. */
  async firmware() {
    const data = await this.#read(READ.INFO, { first: 1, length: 10 });
    return [data[8], data[9]].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  /** All the settings, 128 bytes. */
  settings(profile = 0) { return this.#read(READ.SETTINGS, { second: profile, length: 128 }); }

  /**
   * What each key does. Some versions only give the first part.
   *
   * @param {number} layer 0 alone, 1 with Fn.
   */
  keys(layer) { return this.#read(READ.KEYS, { first: layer, length: 504 }); }

  /**
   * Send something and wait for the keyboard to say it arrived.
   *
   * @param {() => Uint8Array} make Called at the last moment.
   * @param {number} [most] How long to wait, in milliseconds.
   * @returns {Promise<number|null>} What it answered, 1 when it is fine, or null for nothing.
   */
  async #tell(make, most = this.ackTime) {
    let settle;
    const confirmed = new Promise((resolve) => { settle = resolve; });
    const onReport = ({ reportId, data }) => {
      if (reportId === REPORT && data.byteLength > 3 && data.getUint8(1) === DONE) settle(data.getUint8(3));
    };
    this.device.addEventListener('inputreport', onReport);
    try {
      await this.#send(make);
      setTimeout(settle, most, null);
      return await confirmed;
    } finally {
      this.device.removeEventListener('inputreport', onReport);
    }
  }

  /**
   * Set the clock. The time is taken at the last moment, on a whole second.
   *
   * @returns {Promise<boolean>} Whether the keyboard confirmed it.
   */
  setClock(now = () => new Date()) {
    return this.#inTurn(async () => {
      await wait(1000 - now().getMilliseconds());
      return (await this.#tell(() => clockPacket(now()))) !== null;
    });
  }

  /** Send one message of a picture, again if the keyboard asks for it. */
  async #sure(report) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const answer = await this.#tell(() => report, this.ackTime * 3);
      if (answer === 1) return;
      if (answer === null) break;
    }
    throw new DeviceError('errorScreen');
  }

  /**
   * Put a picture on the screen, or several that move. It takes about 13
   * seconds for each one: the keyboard sets the pace.
   *
   * @param {Uint8Array[]} frames 320 by 172 points of two bytes.
   * @param {number} delay Milliseconds between frames, besides what it takes to draw them.
   * @param {{ onProgress: (done: number) => void, signal: AbortSignal }} options
   */
  showFrames(frames, delay, { onProgress, signal }) {
    const control = (mode) => packet(WRITE.SCREEN, { data: [mode << 6, frames.length, 0, delay & 0xff, delay >> 8] });
    return this.#inTurn(async () => {
      await this.#sure(control(1));
      try {
        for (const [second, frame] of frames.entries()) {
          for (let start = 0; start < frame.length; start += PICTURE_PART) {
            if (signal.aborted) throw new DeviceError('errorScreenStopped');
            const data = frame.slice(start, start + PICTURE_PART);
            const sum = data.reduce((all, byte) => (all + byte) & 0xff, 0);
            await this.#sure(packet(WRITE.PICTURE, { second, count: start / PICTURE_PART, index: sum, data }));
            onProgress((second + (start + data.length) / frame.length) / frames.length);
          }
        }
        await this.#sure(control(0));
      } catch (error) {
        await this.#tell(() => control(2)).catch(() => {});
        throw error;
      }
    });
  }

  /**
   * Write a whole block. The keyboard does not answer to all of them, so what
   * can be read again has to be checked by reading it.
   */
  write(command, data, first = 0) {
    if (!BLOCKS.includes(command)) throw new Error('Not a block');
    const report = packet(command, { first, data });
    return this.#inTurn(() => this.#timed(command, async () => {
      await this.#tell(() => report, Math.min(this.ackTime, 300));
      // It saves the block before it can listen again.
      await wait(this.pause * 10);
    }));
  }
}
