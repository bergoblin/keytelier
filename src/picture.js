/** Turns an image or a GIF into what the screen of the S98 takes. */

export const WIDTH = 320;
const HEIGHT = 172;
/** It takes this long to draw a frame, in milliseconds. */
const DRAWING = 180;
/** Each frame takes about 13 seconds to send, so a longer GIF loses some. */
const MOST_FRAMES = 20;
export const SECONDS_PER_FRAME = 13;
/** A GIF without times moves at this pace, as in every browser. */
const USUAL_DURATION = 100;
const LARGEST_FILE = 40 * 1024 * 1024;

/**
 * Which frames to send so that it moves at the same pace.
 *
 * @param {number[]} durations Of each frame, in milliseconds.
 * @returns {{ frames: number[], delay: number }} `delay` is the wait after drawing each one.
 */
export function pickFrames(durations) {
  const times = durations.map((time) => (time > 10 ? time : USUAL_DURATION));
  const total = times.reduce((all, time) => all + time, 0);
  const count = Math.max(1, Math.min(MOST_FRAMES, times.length, Math.round(total / DRAWING)));
  const ends = times.map((_, i) => times.slice(0, i + 1).reduce((all, time) => all + time, 0));
  const frames = Array.from({ length: count }, (_, i) => ends.findIndex((end) => end > (total * i) / count));
  return { frames, delay: count === 1 ? 0 : Math.min(0xffff, Math.max(0, Math.round(total / count) - DRAWING)) };
}

/** Red, green and blue in two bytes for each point, the high one first. */
export function toPoints(pixels) {
  const points = new Uint8Array((pixels.length / 4) * 2);
  for (let from = 0, to = 0; from < pixels.length; from += 4, to += 2) {
    const color = ((pixels[from] >> 3) << 11) | ((pixels[from + 1] >> 2) << 5) | (pixels[from + 2] >> 3);
    points[to] = color >> 8;
    points[to + 1] = color & 0xff;
  }
  return points;
}

/** Fill the whole screen, and leave out what does not fit. */
function draw(image, width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const scale = Math.max(WIDTH / width, HEIGHT / height);
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (WIDTH - width * scale) / 2, (HEIGHT - height * scale) / 2, width * scale, height * scale);
  return canvas;
}
/** What a canvas has, in the format of the screen. */
const pointsOf = (canvas) => toPoints(canvas.getContext('2d').getImageData(0, 0, WIDTH, HEIGHT).data);

/** Every frame of a GIF or something like it, or null when it does not move. */
async function openMoving(file) {
  if (!globalThis.ImageDecoder || !(await ImageDecoder.isTypeSupported(file.type))) return null;
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await decoder.tracks.ready;
    await decoder.completed;
    const count = decoder.tracks.selectedTrack.frameCount;
    if (count < 2) return null;
    const durations = [];
    for (let i = 0; i < count; i += 1) {
      const { image } = await decoder.decode({ frameIndex: i });
      durations.push((image.duration ?? 0) / 1000);
      image.close();
    }
    const { frames, delay } = pickFrames(durations);
    const canvases = [];
    for (const frameIndex of frames) {
      const { image } = await decoder.decode({ frameIndex });
      canvases.push(draw(image, image.displayWidth, image.displayHeight));
      image.close();
    }
    return { canvases, delay };
  } finally {
    decoder.close();
  }
}

/**
 * @param {File} file
 * @returns {Promise<{ frames: Uint8Array[], delay: number, preview: HTMLCanvasElement }>}
 */
export async function openPicture(file) {
  try {
    if (file.size > LARGEST_FILE) throw new Error('too large');
    let moving = await openMoving(file);
    if (!moving) {
      const image = await createImageBitmap(file);
      moving = { canvases: [draw(image, image.width, image.height)], delay: 0 };
      image.close();
    }
    return { frames: moving.canvases.map(pointsOf), delay: moving.delay, preview: moving.canvases[0] };
  } catch (error) {
    throw Object.assign(new Error(String(error)), { code: 'errorImage' });
  }
}
