import { UNHANDLED, assertReadOnly, assertWrite } from './commands.js';

const REPORT_SIZE = 32;

/**
 * An error the interface can explain. `code` is a translation key.
 */
export class DeviceError extends Error {
  /**
   * @param {string} code
   * @param {string} [detail]
   */
  constructor(code, detail = '') {
    super(detail || code);
    this.name = 'DeviceError';
    this.code = code;
  }
}

/**
 * Sends one request at a time over WebHID and waits for its answer.
 *
 * The firmware repeats the request at the start of its answer. That echo is
 * what tells our answer apart from others, for instance when VIA is open in
 * another tab and is talking to the same keyboard.
 */
export class HidTransport {
  /**
   * @param {HIDDevice} device
   * @param {{ timeout?: number, attempts?: number }} [options]
   */
  constructor(device, { timeout = 700, attempts = 3 } = {}) {
    this.device = device;
    this.timeout = timeout;
    this.attempts = attempts;
    this.queue = Promise.resolve();
  }

  /** Take the keyboard, unless another program has it. */
  async open() {
    if (this.device.opened) return;
    try {
      await this.device.open();
    } catch (error) {
      throw new DeviceError('errorBusy', String(error));
    }
  }

  /** Let go of it. */
  async close() {
    if (this.device.opened) await this.device.close();
  }

  /**
   * Send a command that only reads.
   *
   * @param {number[]} bytes Request, up to 32 bytes.
   * @returns {Promise<Uint8Array>} The whole answer, echo included.
   */
  request(bytes) {
    return this.#enqueue(bytes, assertReadOnly);
  }

  /**
   * Send a command that changes the keyboard. Trying again is safe because
   * each one sets a value: doing it twice gives the same result.
   *
   * @param {number[]} bytes
   */
  write(bytes) {
    return this.#enqueue(bytes, assertWrite);
  }

  /** One request at a time, in the order they came. */
  #enqueue(bytes, check) {
    const run = () => this.#attempt(bytes, check);
    // A failed request must not block the ones that come after it.
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Send it until there is an answer, a few times at most. */
  async #attempt(bytes, check) {
    check(bytes[0]);
    for (let attempt = 1; attempt <= this.attempts; attempt += 1) {
      const answer = await this.#exchange(bytes);
      if (answer) {
        if (answer[0] === UNHANDLED) {
          throw new DeviceError('errorUnsupportedCommand', `0x${bytes[0].toString(16)}`);
        }
        return answer;
      }
    }
    throw new DeviceError('errorTimeout', `0x${bytes[0].toString(16)}`);
  }

  /** One send and one wait. Resolves to null when time runs out. */
  #exchange(bytes) {
    const { device, timeout } = this;
    return new Promise((resolve, reject) => {
      const finish = (settle, value) => {
        clearTimeout(timer);
        device.removeEventListener('inputreport', onReport);
        settle(value);
      };
      const onReport = (event) => {
        const { buffer, byteOffset, byteLength } = event.data;
        const answer = new Uint8Array(buffer.slice(byteOffset, byteOffset + byteLength));
        const isEcho = bytes.every((value, index) => answer[index] === value);
        const isRefusal = answer[0] === UNHANDLED
          && bytes.slice(1).every((value, index) => answer[index + 1] === value);
        if (isEcho || isRefusal) finish(resolve, answer);
      };
      const timer = setTimeout(() => finish(resolve, null), timeout);
      device.addEventListener('inputreport', onReport);

      const report = new Uint8Array(REPORT_SIZE);
      report.set(bytes);
      device.sendReport(0, report).catch((error) => {
        finish(reject, new DeviceError('errorLost', String(error)));
      });
    });
  }
}
