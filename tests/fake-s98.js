/** Settings and first colors of a real one with firmware 7001 and a color for each key. */
const SETTINGS = '00030304000013040b011320010000000000000000000099140000000000000000000000ff00000000000000000000000000ff0001000001ffff14171417141714171417141714171417141714171417141714171417141714171417141714171417141714171417141714171417141714171417141414141414141414145aa5';
const COLORS = '000000000000000000000000000000000000000000ffffff00ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ffffffffffff000000ff000000ffffff00ff00ff00ff';
/** What each key does, alone and with Fn, as its own program says. */
const KEYS = [
  '00000029000000350000002b000000390002000000010000000000000000001e00000014000000040000001d000800000000003a0000001f0000001a000000160000001b000400000000003b00000020000000080000000700000006000000000000003c00000021000000150000000900000019000000000000003d00000022000000170000000a000000050000002c0000003e000000230000001c0000000b00000011000000000000003f00000024000000180000000d000000100000000000000040000000250000000c0000000e00000036004000000000004100000026000000120000000f000000370d000000000000420000002700000013000000330000003800100000000000430000002d0000002f000000340000000000000000000000440000002e00000030000000310000006400000000000000450000002a000000000000002800200000000000500000004c0000004a0000004b0000004e000000520000005100000000000000530000005f0000005c000000590000004f0000000000000054000000600000005d0000005a000000620000000000000055000000610000005e0000005b00000063000000000000005600000057000000000000005800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000008091300070000050700002000000000070000010200019400000000070000060700002100000000000000000200022300000000070000070000000000000000000000000200018a00000000000000000000000000000000000000000200019200000000070000220700000a0000000008ff0000020001830000000000000000000000000000000000000000020000b70000000000000000000000000000000000000000020000b60000000000000000000000000802000000000000020000cd00000000070000120700000f0000000000000000020000b50000000007000008000000000000000000000000020000e20000000000000000000000000000000000000000020000ea0000000000000049080000000000000000000000020000e908070000000000000000000000000000080402000000004700000046000000480000004d0803010008030200000000000000000000000000000000000000000008040100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
];
const bytes = (text) => Uint8Array.from(text.match(/../g), (pair) => parseInt(pair, 16));

/** An S98 made of memory, with the bad habits of the real one. */
export class FakeS98 extends EventTarget {
  constructor({ productId = 0x022b, prefix = true, confirms = true, size = 519, badAnswers = ['status', 'empty'] } = {}) {
    super();
    Object.assign(this, {
      vendorId: 0x258a, productId, productName: 'RK-S98', prefix, confirms, opened: false,
      collections: [{ usagePage: 0xff00, featureReports: [{ reportId: 9, items: [{ reportSize: 8, reportCount: size }] }] }],
      received: [], failNext: 1, badAnswers, refused: new Set([0x86]), last: null,
      settings: bytes(SETTINGS), colors: bytes(COLORS), paint: null, keeps: true, keys: KEYS.map(bytes), picture: [], screen: [], refuseParts: 0,
    });
  }

  /** As with Fn + Space for five seconds. */
  reset() {
    Object.assign(this, { settings: bytes(SETTINGS), colors: bytes(COLORS), paint: null, keys: KEYS.map(bytes) });
    this.settings.set([0, 11], 9);
  }

  async open() { this.opened = true; }

  async close() { this.opened = false; }

  async sendFeatureReport(id, data) {
    if (this.failNext > 0) { this.failNext -= 1; throw new Error('timed out'); }
    if (id !== 9 || data.length !== 519) throw new Error('wrong report');
    this.last = data.slice();
    this.received.push(this.last);
    const sent = data.slice(7, 7 + (data[5] | (data[6] << 8)));
    if (data[0] === 0x04 && this.keeps) this.settings = sent;
    if (data[0] === 0x03) this.keys[data[1]] = sent;
    if (data[0] === 0x0d) this.screen.push([...sent]);
    if (data[0] === 0x06) this.paint = sent;
    if (data[0] === 0x0a) this.colors = sent.slice(0, 420);
    // The real one lost its colors when it was asked for them.
    if (data[0] === 0x8a) this.colors = this.colors.map(() => 0);
    const again = data[0] === 0x0c && this.refuseParts > 0;
    if (again) this.refuseParts -= 1;
    if (data[0] === 0x0c && !again) this.picture.push({ frame: data[2], part: data[3], sum: data[4], data: sent });
    if (data[0] < 0x80 && this.confirms) {
      setTimeout(() => this.dispatchEvent(Object.assign(new Event('inputreport'), {
        reportId: 9, data: new DataView(Uint8Array.of(0x0a, 0x06, 0x01, again ? 2 : 1).buffer),
      })), 5);
    }
  }

  async receiveFeatureReport() {
    const bad = this.badAnswers.shift();
    const length = this.last[5] | (this.last[6] << 8);
    let answer = new Uint8Array(7 + Math.min(length, 248));
    answer.set(this.last.slice(0, 7));
    if (this.last[0] === 0x82) answer.set([0x70, 0x01], 15);
    if (this.last[0] === 0x83) answer.set(this.keys[this.last[1]].slice(0, answer.length - 7), 7);
    if (this.last[0] === 0x84) answer.set(this.settings, 7);
    if (bad === 'status' || this.refused.has(this.last[0])) answer = Uint8Array.of(0x0a, 0x06, 0);
    if (bad === 'empty') answer = answer.slice(0, 7);
    if (this.prefix) answer = Uint8Array.of(9, ...answer);
    return new DataView(answer.buffer);
  }
}
