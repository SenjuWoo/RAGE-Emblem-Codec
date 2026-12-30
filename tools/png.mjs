import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR_TYPES = { 0: 'grayscale', 2: 'RGB', 3: 'palette', 4: 'grayscale with alpha', 6: 'RGBA' };
// 8192 x 8192. Emblems are 512 px; this only stops a tiny file from claiming gigabytes.
const MAX_PIXELS = 67108864;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export class PngError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const corrupt = message => new PngError('PNG_CORRUPT', `Damaged PNG: ${message}.`);
const unsupported = message => new PngError('PNG_UNSUPPORTED', message);

function readHeader(data) {
  if (data.length !== 13) throw corrupt('the header chunk has the wrong size');
  const width = data.readUInt32BE(0);
  const height = data.readUInt32BE(4);
  const [depth, colorType, , , interlace] = data.subarray(8);
  if (!width || !height) throw corrupt('the image has no pixels');
  if (width * height > MAX_PIXELS) throw unsupported(`${width}x${height} is too large; the limit is ${MAX_PIXELS} pixels.`);
  if (depth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw unsupported(`This PNG is ${depth}-bit ${COLOR_TYPES[colorType] ?? `color type ${colorType}`}; only 8-bit RGB and RGBA are supported.`);
  }
  if (interlace) throw unsupported('Interlaced PNG files are not supported.');
  return { width, height, channels: colorType === 6 ? 4 : 3 };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw, height, stride, bpp) {
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw corrupt(`row ${y} uses unknown filter ${filter}`);
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? out[dst + i - bpp] : 0;
      const up = y ? out[dst + i - stride] : 0;
      const upLeft = y && i >= bpp ? out[dst + i - stride - bpp] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) predicted = paeth(left, up, upLeft);
      out[dst + i] = raw[src + i] + predicted;
    }
  }
  return out;
}

/** The orientation tag of an eXIf chunk (a TIFF block), 1 when it has none. */
function orientation(tiff) {
  if (tiff.length < 10) return 1;
  const le = tiff[0] === 0x49;
  const u16 = (at) => (le ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at) => (le ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return 1;
  for (let at = ifd + 2, n = u16(ifd); n > 0 && at + 12 <= tiff.length; n -= 1, at += 12) {
    if (u16(at) === 0x0112) return u16(at + 8);
  }
  return 1;
}

/** Decode an 8-bit RGB or RGBA PNG to `{ width, height, data, warnings }`; data is RGBA. */
export function decodePng(file) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new PngError('NOT_PNG', 'The file is not a PNG image.');
  let header = null;
  let transparent = null;
  let ended = false;
  const idat = [];
  const warnings = [];
  let srgb = false;
  let gamma = 0;
  for (let at = 8; !ended;) {
    if (at + 12 > file.length) throw corrupt('the file is cut short');
    const end = at + 12 + file.readUInt32BE(at);
    if (end > file.length) throw corrupt('the file is cut short');
    const type = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, end - 4);
    if (crc32(file.subarray(at + 4, end - 4)) !== file.readUInt32BE(end - 4)) throw corrupt(`the ${type} chunk fails its checksum`);
    if (!header && type !== 'IHDR') throw corrupt('the header chunk is missing');
    if (type === 'IHDR') header = readHeader(data);
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'tRNS' && header.channels === 3 && data.length === 6) transparent = [data[1], data[3], data[5]];
    else if (type === 'iCCP') warnings.push('The embedded color profile was ignored: pixels are read as sRGB, which the web app may convert differently.');
    else if (type === 'sRGB') srgb = true;
    else if (type === 'gAMA' && data.length === 4) gamma = data.readUInt32BE(0);
    else if (type === 'eXIf' && orientation(data) > 1) warnings.push('The EXIF rotation was ignored: rotate the image first, or the emblem comes out turned.');
    else if (type === 'IEND') ended = true;
    at = end;
  }

  if (!srgb && gamma && Math.abs(gamma - 45455) > 500) {
    warnings.push('The gamma value was ignored: pixels are read as sRGB, which the web app may convert differently.');
  }

  const { width, height, channels } = header;
  const stride = width * channels;
  const expected = height * (stride + 1);
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected });
  } catch (error) {
    throw corrupt(`the pixel data does not unpack (${error.code ?? error.message})`);
  }
  if (raw.length !== expected) throw corrupt('pixel data is missing');

  const pixels = unfilter(raw, height, stride, channels);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, o = 0; o < data.length; i += channels, o += 4) {
    data[o] = pixels[i];
    data[o + 1] = pixels[i + 1];
    data[o + 2] = pixels[i + 2];
    if (channels === 4) data[o + 3] = pixels[i + 3];
    else data[o + 3] = transparent?.every((v, k) => v === pixels[i + k]) ? 0 : 255;
  }
  return { width, height, data, warnings };
}
