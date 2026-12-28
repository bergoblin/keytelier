/** The clock of the keyboard drifts, so it is set again from time to time. */
const PERIOD = 10 * 60 * 1000;

/** The clock on the screen of an S98 while it is connected. */
export class Clock {
  /** @param {import('./device/s98.js').S98} link */
  constructor(link) {
    this.link = link;
    this.busy = false;
    /** Last time it was set, and whether the keyboard confirmed it. */
    this.setAt = null;
    this.confirmed = false;
  }

  /** Set it now, and remember when. */
  async set() {
    this.confirmed = await this.link.setClock();
    this.setAt = new Date();
  }

  /** Call `action` every few minutes, until it is stopped. */
  every(action) {
    this.timer = setInterval(action, PERIOD);
  }

  /** No more calls. Used when the keyboard is gone. */
  stop() {
    clearInterval(this.timer);
  }
}
