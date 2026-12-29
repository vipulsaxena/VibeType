import * as THREE from "three";

/** A finished picture out of graphics memory as a PNG, strip by strip. It never goes over the canvas on screen: a phone may hand back an empty picture of that. */
export async function print(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget): Promise<Blob> {
  const { width: w, height: h } = from, sheet = document.createElement("canvas");
  sheet.width = w; sheet.height = h;
  try {
    const on = sheet.getContext("2d");
    if (!on) throw new Error("no room for the picture");
    let drawn = false;
    for (let y = 0; y < h; y += 256) {
      const rows = Math.min(256, h - y), read = new Uint8Array(w * rows * 4), strip = on.createImageData(w, rows);
      renderer.readRenderTargetPixels(from, 0, y, w, rows, read);
      drawn = turned(read, strip.data, w, rows) || drawn;
      on.putImageData(strip, 0, h - y - rows);
    }
    if (!drawn || renderer.getContext().isContextLost()) throw new Error("the graphics card gave nothing back");
    return await toPNG(sheet, w, h);
  } finally { sheet.width = sheet.height = 1; } // hands the memory back
}

/** Graphics memory starts at the bottom, and holds colours already dimmed by how clear they are: a PNG wants neither. False when there is nothing in it. */
export function turned(from: Uint8Array, to: Uint8ClampedArray, w: number, rows: number) {
  let some = false;
  for (let y = 0; y < rows; y++) for (let x = 0, i = y * w * 4, o = (rows - 1 - y) * w * 4; x < w; x++, i += 4, o += 4) {
    const a = from[i + 3], k = a && a < 255 ? 255 / a : 1;
    to[o] = from[i] * k; to[o + 1] = from[i + 1] * k; to[o + 2] = from[i + 2] * k; to[o + 3] = a;
    if (a) some = true;
  }
  return some;
}

/** A canvas as a PNG, and only if it is one of that size: a browser short of memory may give back a single black pixel instead of an error. */
export async function toPNG(canvas: HTMLCanvasElement, w: number, h: number): Promise<Blob> {
  const file = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/png"));
  const size = sizeOf(await file.slice(0, 24).arrayBuffer());
  if (size[0] !== w || size[1] !== h) throw new Error(`asked for ${w} × ${h}, got ${size.join(" × ")}`);
  return file;
}

/** Width and height, as the head of a PNG says them. */
export function sizeOf(head: ArrayBuffer): [number, number] {
  if (head.byteLength < 24) return [0, 0];
  const v = new DataView(head);
  return [v.getUint32(16), v.getUint32(20)];
}
