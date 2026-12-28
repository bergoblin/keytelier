import {
  RECEIVER, REGIONS, S98, VENDOR, describeParts, findPart, isS98,
} from './device/s98.js';
import { S98Driver } from './device/s98-driver.js';
import { readLighting, readSnapshot, readStatus } from './device/reader.js';
import { DeviceError, HidTransport } from './device/transport.js';
import { applySetup } from './device/writer.js';
import { identify, usbFilters } from './keyboards/index.js';
import rkS98 from './keyboards/rk-s98.js';

/**
 * Finds a supported keyboard, opens it and reads it.
 */
export class Connection {
  /**
   * @param {HID|undefined} hid Usually `navigator.hid`.
   * @param {{ read: (key: string) => string|null, write: Function }} [memory] Where to
   *   remember what a keyboard does not tell. See `S98Driver`.
   */
  constructor(hid, memory = { read: () => null, write: () => true }) {
    this.hid = hid;
    this.memory = memory;
    /** @type {S98Driver|null} */
    this.driver = null;
    this.transport = null;
    this.keyboard = null;
  }

  /** Whether this browser can talk to keyboards. */
  get available() {
    return Boolean(this.hid);
  }

  /** A keyboard the person allowed before, or null. Never opens a dialog. */
  async known() {
    if (!this.hid) return null;
    const devices = await this.hid.getDevices();
    return devices.find((device) => identify(device)) ?? findPart(devices.filter(isS98)) ?? null;
  }

  /** Let the person choose. Resolves to null if they close the dialog. */
  async choose() {
    if (!this.hid) throw new DeviceError('errorUnsupportedBrowser');
    const devices = await this.hid.requestDevice({
      filters: [...usbFilters(), ...[...Object.keys(REGIONS).map(Number), RECEIVER].map((productId) => ({ vendorId: VENDOR, productId }))],
    });
    if (devices.length === 0) return null;
    const match = devices.find((device) => identify(device)) ?? findPart(devices.filter(isS98));
    if (!match) {
      if (devices.some(isS98)) throw Object.assign(new DeviceError('errorParts'), { values: { x: describeParts(devices) } });
      throw new DeviceError(devices[0].vendorId === VENDOR && devices[0].productId === RECEIVER ? 'errorReceiver' : 'errorModel');
    }
    return match;
  }

  /**
   * @param {HIDDevice} device
   * @param {(done: number) => void} onProgress
   */
  async open(device, onProgress) {
    const own = isS98(device);
    const keyboard = own ? rkS98 : identify(device);
    if (!keyboard) throw new DeviceError('errorModel');
    this.transport = own ? new S98(device) : new HidTransport(device);
    this.driver = own ? new S98Driver(this.transport, this.memory, keyboard) : null;
    this.keyboard = keyboard;
    try {
      await this.transport.open();
      return await this.read(onProgress);
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  /** Everything the app shows about the keyboard. */
  read(onProgress) {
    return this.driver?.read(onProgress) ?? readSnapshot(this.transport, this.keyboard, onProgress);
  }

  /** Only the lighting, which is read all the time. `onStatus` is for the lamps of the S98. */
  readLighting(onStatus) {
    return this.driver?.readLighting(onStatus) ?? readLighting(this.transport, this.keyboard);
  }

  /** The small lights and the battery. See `hasStatus`. */
  readStatus(firmware) {
    return readStatus(this.transport, firmware);
  }

  /** Change the keyboard. See `applySetup`. */
  apply(target, known, onProgress) {
    return this.driver?.apply(target, onProgress) ?? applySetup(this.transport, this.keyboard, target, known, onProgress);
  }

  /** Name the keyboard gives itself over USB. */
  get deviceName() {
    return (this.driver ? '' : this.transport?.device.productName) || this.keyboard?.name || '';
  }

  /** Whether it is the one that is open. */
  owns(device) {
    return this.transport?.device === device;
  }

  /** Let go of the keyboard. It can be called twice. */
  async close() {
    const { transport } = this;
    this.transport = null;
    this.keyboard = null;
    this.driver = null;
    // The cable may already be out, and then there is nothing left to close.
    await transport?.close().catch(() => {});
  }
}
