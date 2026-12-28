/**
 * An R65 made of code. It answers like the real one, with the factory data
 * read from a real keyboard. It has no imports, so browser tests can load it
 * into the page too.
 */
const L0 = '29,1e,1f,20,21,22,23,24,25,26,27,2d,2e,2a,0,a8/2b,14,1a,8,15,17,1c,18,c,12,13,2f,30,31,4c,0/39,4,16,7,9,a,b,d,e,f,33,34,28,0,4b,0/e1,1d,1b,6,19,5,11,10,36,37,38,e5,0,52,4e,0/';
const F_ROW = '29,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,2a,0,a8/';
const FN_TOP = '1,7e00,7e01,7e02,1,1,1,1,1,5228,7e05,4a,47,7821,49,0/';
const FN_TOP_F = '1,7e00,7e01,7e02,1,7e06,1,1,1,5228,7e05,4a,47,7821,49,0/';
const FN_LOW = '1,1,1,1,1,7013,1,1,7823,1,1,5228,0,7827,4d,0/';
const WIN_END = '7e58,700b,1,0,0,7c03,0,0,0,1,1,782a,0,7828,7829,0';
const MAC_END = '7e58,1,1,0,0,7c03,0,0,0,1,1,782a,0,7828,7829,0';
const REST = '1,1,1,1,1,1,5228,1,46,7e07,0,48,0/';
const rest = L0.slice(L0.indexOf('/') + 1);

const LAYERS = [
  `${L0}e0,e3,e2,0,0,2c,0,0,0,e6,5221,50,0,51,4f,0`,
  `35,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,1,0,1/${FN_TOP}1,0,5202,${REST}${FN_LOW}${WIN_END}`,
  `${L0}e0,e2,e3,0,0,2c,0,0,0,e7,5223,50,0,51,4f,0`,
  `35,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,1,0,1/${FN_TOP}1,5200,0,${REST}${FN_LOW}${MAC_END}`,
  `${F_ROW}${rest}e0,e3,e2,0,0,2c,0,0,0,e6,5225,50,0,51,4f,0`,
  `35,b3,b5,b1,b2,af,ad,ac,ae,ab,a8,aa,a9,1,0,1/${FN_TOP_F}1,0,5206,${REST}${FN_LOW}${WIN_END}`,
  `${F_ROW}${rest}e0,e2,e3,0,0,2c,0,0,0,e7,5227,50,0,51,4f,0`,
  `35,be,bd,3c,3d,7828,7827,ac,ae,ab,a8,aa,a9,1,0,1/${FN_TOP_F}1,5204,0,${REST}${FN_LOW}${MAC_END}`,
  '7c00,1,1,1,1,1,1,1,1,1,1,1,1,1,0,1/1,1,7e55,1,1,1,1,1,1,7e54,1,1,1,1,1,0/1,1,1,1,1,1,1,1,1,7e54,1,1,1,0,1,0/1,1,1,1,1,1,1,1,1,1,1,1,0,1,1,0/1,1,1,0,0,1,0,0,0,1,1,1,0,1,1,0',
];

export const FACTORY_KEYMAP = LAYERS.join('/').split(/[/,]/).map((code) => parseInt(code, 16));

export class FakeKeyboard extends EventTarget {
  constructor() {
    super();
    this.vendorId = 0x342d;
    this.productId = 0xe453;
    this.productName = 'R65';
    this.collections = [{ usagePage: 0xff60, usage: 0x61 }];
    this.opened = false;
    this.keymap = [...FACTORY_KEYMAP];
    this.knob = Array.from({ length: 9 }, () => [0xaa, 0xa9]);
    this.macros = new Array(100).fill(0);
    this.lighting = { 1: [255], 2: [6], 3: [153], 4: [0, 255] };
    /** Every request received, for the tests to look at. */
    this.sent = [];
    this.silent = 0;
    this.noise = false;
    /** When true it accepts new keys but forgets them. */
    this.forgetful = false;
    this.savedLighting = null;
    /** Null for the factory firmware, a list of colors for the one that paints. */
    this.paint = null;
    this.savedPaint = null;
  }

  async open() { this.opened = true; }

  async close() { this.opened = false; }

  async sendReport(_id, data) {
    if (!this.opened) throw new Error('not open');
    const request = [...data];
    this.sent.push(request);
    if (this.silent > 0) {
      this.silent -= 1;
      return;
    }
    const answer = this.answer(request);
    setTimeout(() => {
      if (this.noise) this.emit([0x12, 0xff, 0xff, 1, 0x99]);
      this.emit(answer);
    }, 0);
  }

  emit(bytes) {
    const report = new Uint8Array(32);
    report.set(bytes);
    const event = new Event('inputreport');
    event.data = new DataView(report.buffer);
    this.dispatchEvent(event);
  }

  /** Behave like a keyboard with the firmware that paints each key. */
  installPaint(version = 2) {
    this.version = version;
    this.paint = this.keymap.slice(0, 80).map((code) => (code === 0 || code === 0xa8 ? 0 : 0xffffff));
  }

  answer(request) {
    const [command, a, b, c, d, e] = request;
    const colors = Array.from({ length: c ?? 0 }, (_, i) => a * 16 + b + i);
    if (this.paint && command === 0xf4) {
      colors.forEach((at, i) => {
        const [red, green, blue] = request.slice(4 + i * 3);
        if (this.keymap[at] !== 0 && at !== 15) this.paint[at] = (red << 16) | (green << 8) | blue;
      });
      return request;
    }
    if (this.paint && command === 0xf5) {
      this.savedPaint = [...this.paint];
      return request;
    }
    if (this.paint && command === 0xf6) {
      return [command, a, b, c, ...colors.flatMap((at) => [this.paint[at] >> 16, (this.paint[at] >> 8) & 255, this.paint[at] & 255])];
    }
    if (this.paint && command === 0xf7 && this.version >= 2) return [command, this.lamps ?? 0, this.layerNow ?? 0, this.version >= 3 ? this.battery ?? 255 : c];
    const pair = (n) => [n >> 8, n & 0xff];
    switch (command) {
      case 0x01: return [command, ...pair(12)];
      case 0x02: return this.paint ? [command, a, 0x4b, 0x50, 0x00, this.version] : [command, a, 0, 0, 0, 0];
      case 0x05:
        if (!this.forgetful) this.keymap[(a * 5 + b) * 16 + c] = (d << 8) | e;
        return [command, a, b, c, d, e];
      case 0x07:
        // The real one keeps the brightness in 115 steps.
        this.lighting[b] = b === 4 ? [c, d] : [b === 1 ? Math.floor((((c * 116) >> 8) * 255) / 115) : c];
        return [command, a, b, c, d];
      case 0x09:
        this.savedLighting = structuredClone(this.lighting);
        return [command, a];
      case 0x15:
        this.knob[a][c] = (d << 8) | e;
        return [command, a, b, c, d, e];
      case 0x08: return [command, a, b, ...this.lighting[b]];
      case 0x0d: return [command, ...pair(this.macros.length)];
      case 0x0e: return [command, a, b, c, ...this.macros.slice(a * 256 + b, a * 256 + b + c)];
      case 0x11: return [command, this.keymap.length / 80];
      case 0x12: {
        const at = a * 256 + b;
        return [command, a, b, c, ...this.keymap.flatMap(pair).slice(at, at + c)];
      }
      case 0x14: return [command, a, b, c, ...pair(this.knob[a][c])];
      default: return [0xff, a, b, c];
    }
  }
}
