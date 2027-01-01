/**
 * Tes icon app: ukuran, ketajaman, dan aturan bentuk Android.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
const { expo } = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'));
const plugin = (name: string) =>
  expo.plugins.filter((p: unknown) => (Array.isArray(p) ? p[0] : p) === name);

/** Pembaca PNG 8-bit RGB/RGBA tanpa interlace. */
function readPng(path: string) {
  const buf = readFileSync(join(ROOT, path));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const channels = buf[25] === 6 ? 4 : 3;
  assert.ok(buf[24] === 8 && (buf[25] === 6 || buf[25] === 2) && buf[28] === 0, `${path}: format PNG`);
  const idat: Buffer[] = [];
  for (let at = 8; at < buf.length; ) {
    const length = buf.readUInt32BE(at);
    if (buf.toString('latin1', at + 4, at + 8) === 'IDAT') idat.push(buf.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const o = y * stride + i;
      const a = i >= channels ? px[o - channels] : 0;
      const b = y > 0 ? px[o - stride] : 0;
      const c = i >= channels && y > 0 ? px[o - stride - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[o] = raw[y * (stride + 1) + 1 + i] + add;
    }
  }
  const at = (x: number, y: number) => {
    const o = (y * width + x) * channels;
    return { r: px[o], g: px[o + 1], b: px[o + 2], a: channels === 4 ? px[o + 3] : 255 };
  };
  return { width, height, at };
}
type Png = ReturnType<typeof readPng>;

function visible(png: Png): { x: number; y: number; r: number; g: number; b: number; a: number }[] {
  const out = [];
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < png.width; x++) {
      const p = png.at(x, y);
      if (p.a > 8) out.push({ x, y, ...p });
    }
  return out;
}

const { adaptiveIcon } = expo.android;

describe('icon app', () => {
  it('icon utama 1024×1024 tanpa transparansi', () => {
    const icon = readPng(expo.icon);
    assert.deepEqual([icon.width, icon.height], [1024, 1024]);
    assert.ok([[0, 0], [1023, 0], [0, 1023], [1023, 1023]].every(([x, y]) => icon.at(x, y).a === 255));
  });

  it('tepi gambar tajam, bukan gambar kecil yang dibesarkan', () => {
    const icon = readPng(expo.icon);
    let sharpest = 0;
    for (let x = 1; x < icon.width; x++) {
      sharpest = Math.max(sharpest, Math.abs(icon.at(x, 512).r - icon.at(x - 1, 512).r));
    }
    assert.ok(sharpest > 100, `perubahan warna terbesar antar piksel hanya ${sharpest}`);
  });

  it('gambar depan Android berada di area aman dan di tengah', () => {
    for (const path of [adaptiveIcon.foregroundImage, adaptiveIcon.monochromeImage]) {
      const png = readPng(path);
      assert.equal(png.width, png.height);
      const center = (png.width - 1) / 2;
      const pixels = visible(png);
      const safe = (png.width * 66) / 108 / 2;
      assert.ok(pixels.every((p) => Math.hypot(p.x - center, p.y - center) <= safe), `${path}: keluar area aman`);
      const ys = pixels.map((p) => p.y);
      const top = ys.reduce((m, v) => Math.min(m, v), Infinity);
      const bottom = ys.reduce((m, v) => Math.max(m, v), 0);
      assert.ok(Math.abs(top + bottom - 2 * center) <= 4, `${path}: terpotong atau tidak di tengah`);
    }
  });

  it('latar Android menutup penuh', () => {
    const png = readPng(adaptiveIcon.backgroundImage);
    assert.equal(visible(png).length, png.width * png.height);
  });

  it('icon notifikasi & satu warna hanya putih dan transparan', () => {
    const [[, options]] = plugin('expo-notifications');
    assert.equal(readPng(options.icon).width, 96);
    for (const path of [options.icon, adaptiveIcon.monochromeImage]) {
      const png = readPng(path);
      const solid = visible(png).filter((p) => p.a > 200);
      assert.ok(solid.length > 0 && solid.length < png.width * png.height * 0.6, `${path}: luas bentuk`);
      assert.ok(solid.every((p) => p.r > 250 && p.g > 250 && p.b > 250), `${path}: bukan putih`);
    }
  });

  it('layar pembuka diatur sekali dan muat di lingkaran Android (192dp)', () => {
    const entries = plugin('expo-splash-screen');
    assert.equal(entries.length, 1);
    const [, options] = entries[0];
    const png = readPng(options.image);
    const center = (png.width - 1) / 2;
    const radius = visible(png).reduce((m, p) => Math.max(m, Math.hypot(p.x - center, p.y - center)), 0);
    assert.ok((radius * 2 * options.imageWidth) / png.width <= 194);
  });
});
