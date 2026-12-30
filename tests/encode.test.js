import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { crc32, decodePng } from '../tools/png.mjs';

const script = fileURLToPath(new URL('../tools/encode.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/sample.png', import.meta.url));

function run(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { status, stdout, stderr };
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-encode-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png({ width, height, depth = 8, colorType = 2, interlace = 0, raw, extra = [] }) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([depth, colorType, 0, 0, interlace], 8);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), ...extra,
    chunk('IDAT', zlib.deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))
  ]);
}

test('decodePng reads an RGBA file from another PNG writer', () => {
  const { width, height, data } = decodePng(fs.readFileSync(fixture));
  assert.deepEqual([width, height], [32, 24]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = (x - 15.5) ** 2 + (y - 11.5) ** 2;
      const color = [x * 8, y * 10, 200 - x * 4];
      const expected = d < 121 ? [...color, 255] : d < 144 ? [...color, 96] : [0, 0, 0, 0];
      const at = (y * width + x) * 4;
      assert.deepEqual([...data.subarray(at, at + 4)], expected, `pixel ${x},${y}`);
    }
  }
});

test('decodePng undoes every row filter on RGB and applies the transparent color', () => {
  // Hand-filtered: every row decodes to the pixels 10,20,30 and 40,50,60.
  const raw = [
    0, 10, 20, 30, 40, 50, 60,
    1, 10, 20, 30, 30, 30, 30,
    2, 0, 0, 0, 0, 0, 0,
    3, 5, 10, 15, 15, 15, 15,
    4, 0, 0, 0, 0, 0, 0
  ];
  const row = [10, 20, 30, 255, 40, 50, 60, 255];
  assert.deepEqual([...decodePng(png({ width: 2, height: 5, raw })).data], [...row, ...row, ...row, ...row, ...row]);

  const extra = [chunk('tRNS', Buffer.from([0, 10, 0, 20, 0, 30]))];
  assert.deepEqual([...decodePng(png({ width: 2, height: 1, raw: raw.slice(0, 7), extra })).data], [10, 20, 30, 0, 40, 50, 60, 255]);
});

test('decodePng refuses what it cannot read correctly', () => {
  const ok = png({ width: 1, height: 1, raw: [0, 1, 2, 3] });
  const flipped = Buffer.from(ok);
  flipped[20] ^= 1;
  const cases = [
    ['NOT_PNG', Buffer.from('GIF89a')],
    ['PNG_CORRUPT', flipped],
    ['PNG_CORRUPT', ok.subarray(0, ok.length - 6)],
    ['PNG_CORRUPT', png({ width: 1, height: 2, raw: [0, 1, 2, 3] })],
    ['PNG_CORRUPT', png({ width: 1, height: 1, raw: [0, 1, 2, 3, 4] })],
    ['PNG_CORRUPT', png({ width: 1, height: 1, raw: [9, 1, 2, 3] })],
    ['PNG_UNSUPPORTED', png({ width: 1, height: 1, colorType: 3, raw: [0, 0] })],
    ['PNG_UNSUPPORTED', png({ width: 1, height: 1, depth: 16, raw: [0, 1, 1, 2, 2, 3, 3] })],
    ['PNG_UNSUPPORTED', png({ width: 1, height: 1, interlace: 1, raw: [0, 1, 2, 3] })],
    ['PNG_UNSUPPORTED', png({ width: 65535, height: 65535, raw: [0] })]
  ];
  cases.forEach(([code, file], i) => assert.throws(() => decodePng(file), { code }, `case ${i}`));
});

test('encode writes the SVG, console code and report', t => {
  const out = path.join(tempDir(t), 'new folder');
  const { status, stdout, stderr } = run(fixture, '--preset', 'fast', '--out', out, '--json');
  assert.equal(status, 0, stdout);
  assert.equal(stderr, '');
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.ok(result.quality > 99.9);
  assert.ok(result.payloadBytes <= 1280000);
  assert.deepEqual(fs.readdirSync(out).sort(), ['sample.console.js', 'sample.report.json', 'sample.svg']);

  const svg = fs.readFileSync(result.files.svg, 'utf8');
  assert.match(svg, /^<svg /);
  const code = fs.readFileSync(result.files.console, 'utf8');
  assert.ok(code.includes(Buffer.from(svg).toString('base64')));
  assert.match(code, /const budget = 1280000;/);
  const report = JSON.parse(fs.readFileSync(result.files.report, 'utf8'));
  assert.deepEqual(report.source, { name: 'sample.png', width: 32, height: 24 });
  assert.equal(report.winner.payloadBytes, result.payloadBytes);
  assert.equal(report.winner.payload.svgBytes, svg.length);
  assert.equal(report.winner.quality, result.quality);
  assert.ok(report.frontier.length);
});

test('encode honors --budget and names the budget that would work', t => {
  const out = path.join(tempDir(t), 'out');
  const small = run(fixture, '--budget', '3000', '--out', out, '--json');
  assert.equal(small.status, 5);
  const { error } = JSON.parse(small.stdout);
  assert.equal(error.code, 'NO_FIT');
  assert.ok(!fs.existsSync(out), 'a failed encode writes nothing');

  const budget = error.hint.match(/--budget (\d+)/)[1];
  const fits = run(fixture, '--budget', budget, '--out', out, '--json');
  assert.equal(fits.status, 0, fits.stdout);
  assert.ok(JSON.parse(fits.stdout).payloadBytes <= Number(budget));
});

test('encode answers bad input with one JSON error and its exit code', t => {
  const dir = tempDir(t);
  const text = path.join(dir, 'text.png');
  fs.writeFileSync(text, 'not an image');
  const svgNamed = path.join(dir, 'sample.svg');
  fs.copyFileSync(fixture, svgNamed);
  const cases = [
    [2, 'USAGE', []],
    [2, 'USAGE', [fixture, fixture]],
    [2, 'USAGE', [fixture, '--nope']],
    [2, 'USAGE', [fixture, '--budget', '12.5']],
    [2, 'USAGE', [fixture, '--budget', '0']],
    [2, 'USAGE', [fixture, '--preset', 'slow']],
    [2, 'USAGE', [svgNamed, '--out', dir]],
    [3, 'INPUT_UNREADABLE', [path.join(dir, 'missing.png')]],
    [3, 'NOT_PNG', [text]],
    [1, 'WRITE_FAILED', [fixture, '--out', text]]
  ];
  for (const [exit, code, args] of cases) {
    const { status, stdout, stderr } = run(...args, '--json');
    const { ok, error } = JSON.parse(stdout);
    assert.deepEqual([status, ok, error.code, stderr], [exit, false, code, ''], args.join(' '));
    assert.ok(error.message && error.hint);
  }
  assert.deepEqual(fs.readFileSync(svgNamed), fs.readFileSync(fixture), 'the input is never replaced');

  const plain = run(path.join(dir, 'missing.png'));
  assert.equal(plain.stdout, '');
  assert.match(plain.stderr, /^error: Cannot read /);
});

test('encode --help lists every option and starts nothing', () => {
  const { status, stdout, stderr } = run('--help');
  assert.deepEqual([status, stderr], [0, '']);
  for (const option of ['--budget', '--preset', '--out', '--json', '--help']) assert.ok(stdout.includes(option), option);
});
