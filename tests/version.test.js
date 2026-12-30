import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../src/version.js';
import { generateConsoleCode } from '../src/codec/console-code.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

const records = ['STATE.md', 'PLAN.md', 'QUALITY.md'];

test('version surfaces stay in lockstep', () => {
  assert.equal(pkg.version, VERSION);
  assert.match(generateConsoleCode({ svg: '<svg/>', layersJson: '[]' }), new RegExp(`RAGE Emblem Codec v${VERSION}`));
});

test('empty-state hidden rule beats display:grid', () => {
  assert.match(css, /\.empty-state\[hidden\]\s*\{\s*display:\s*none/);
});

test('encoded preview SVG is forced to fill the square stage', () => {
  assert.match(css, /#encodedSvg svg\s*\{/);
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /withPreviewViewBox\(best\.result\.svg\)/);
  assert.match(main, /paintReferencePreview/);
});

test('UI exposes transparency guard and artifact diagnostics', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(html, /id="alphaThreshold"/);
  assert.match(html, /id="alphaPad"/);
  assert.match(html, /id="artifactMetric"/);
  assert.match(main, /alphaThreshold:Number\(els\.alphaThreshold\.value\)/);
  assert.match(main, /artifactMetric/);
});

test('portable ZIP contains the app and preserves previous releases', t => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-package-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const previous = path.join(out, 'rage-emblem-codec-previous-portable.zip');
  fs.writeFileSync(previous, 'previous release');
  const zipName = `rage-emblem-codec-${VERSION}-portable.zip`;
  const run = spawnSync(process.execPath, ['tools/package-release.mjs', out], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const zipPath = path.join(out, zipName);
  assert.ok(fs.existsSync(zipPath), 'packager must use the isolated output directory');
  const bytes = fs.readFileSync(zipPath);
  assert.equal(bytes.subarray(0, 4).toString('latin1'), 'PK\u0003\u0004');
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(fs.readFileSync(path.join(out, 'SHA256SUMS.txt'), 'utf8').trim(), `${sha}  ${zipName}`);
  assert.equal(fs.readFileSync(previous, 'utf8'), 'previous release');
  const extracted = path.join(out, 'extracted');
  fs.mkdirSync(extracted);
  const unpack = process.platform === 'win32'
    ? spawnSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zipPath, '-C', extracted], { encoding: 'utf8' })
    : spawnSync('unzip', ['-q', zipPath, '-d', extracted], { encoding: 'utf8' });
  assert.equal(unpack.status, 0, unpack.error?.message || unpack.stderr);
  for (const rel of ['index.html', 'start.bat', 'src/main.js', 'src/worker.js', 'src/codec/search.js', 'src/codec/gradient.js', 'assets/sample-crew-emblem.png', 'tools/serve.mjs', 'tools/encode.mjs', 'tools/png.mjs']) {
    assert.deepEqual(fs.readFileSync(path.join(extracted, rel)), fs.readFileSync(path.join(root, rel)), rel);
  }
  for (const rel of [...records, 'AGENTS.md', 'CLAUDE.md']) {
    assert.ok(!fs.existsSync(path.join(extracted, rel)), `${rel} must not ship`);
  }
});

test('maintainer records stay out of the source archives', t => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  if (!fs.existsSync(path.join(root, '.git'))) return t.skip('not a Git checkout');
  const run = spawnSync('git', ['check-attr', 'export-ignore', '--', ...records], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(run.stdout.trim().split(/\r?\n/), records.map(rel => `${rel}: export-ignore: set`));
});
