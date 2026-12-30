import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { generateConsoleCode } from '../src/codec/console-code.js';
import { makeImage } from '../src/codec/model.js';
import { buildReport } from '../src/codec/report.js';
import { resizeFitImage } from '../src/codec/resample.js';
import { searchImage } from '../src/codec/search.js';
import { VERSION } from '../src/version.js';
import { decodePng, PngError } from './png.mjs';

const USAGE = 'node tools/encode.mjs <in.png> [--budget <bytes>] [--preset fast|deep] [--out <folder>] [--json]';
const HELP = `RAGE Emblem Codec v${VERSION}: encode a PNG without a browser.

Usage: ${USAGE}

  --budget <bytes>      request ceiling (default 1280000, the Rockstar limit)
  --preset fast|deep    fast stops at quality 99.95; deep keeps searching and
                        takes much longer (default fast)
  --out <folder>        output folder, created when missing (default out)
  --json                print one JSON object on stdout, errors included
  --help                print this text

Input: 8-bit RGB or RGBA PNG, not interlaced. The search and its settings are
the web app's defaults; 2048 bytes of the budget stay in reserve.

Writes <name>.svg, <name>.console.js and <name>.report.json, replacing older
files with those names. Nothing is sent to Rockstar.

Exit codes: 0 ok, 1 unexpected or write error, 2 bad arguments,
            3 input missing or not a supported PNG, 5 nothing fits the budget
`;
const MAX_SIDE = 2048; // the web app's working-source cap
const RESERVE = 2048; // the web app's default reserve

const json = process.argv.includes('--json');

class EncodeError extends Error {
  constructor(exit, code, message, hint) {
    super(message);
    Object.assign(this, { exit, code, hint });
  }
}

const usageError = message => new EncodeError(2, 'USAGE', message, USAGE);

function readArgs(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        budget: { type: 'string', default: '1280000' },
        preset: { type: 'string', default: 'fast' },
        out: { type: 'string', default: 'out' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false }
      }
    });
  } catch (error) {
    throw usageError(error.message);
  }
  const { values, positionals } = parsed;
  if (values.help) return values;
  if (positionals.length !== 1) throw usageError(`Expected one PNG file, got ${positionals.length}.`);
  const budget = Number(values.budget);
  if (!/^\d+$/.test(values.budget) || !Number.isSafeInteger(budget) || budget < 1) {
    throw usageError(`--budget must be a whole number of bytes above 0, got "${values.budget}".`);
  }
  if (values.preset !== 'fast' && values.preset !== 'deep') {
    throw usageError(`--preset must be fast or deep, got "${values.preset}".`);
  }
  if (!values.out) throw usageError('--out needs a folder.');
  return { preset: values.preset, budget, input: path.resolve(positionals[0]), out: path.resolve(values.out) };
}

function readImage(input) {
  let file;
  try {
    file = fs.readFileSync(input);
  } catch (error) {
    throw new EncodeError(3, 'INPUT_UNREADABLE', `Cannot read ${input} (${error.code}).`, 'Check the path of the PNG file.');
  }
  try {
    return decodePng(file);
  } catch (error) {
    if (!(error instanceof PngError)) throw error;
    throw new EncodeError(3, error.code, error.message, 'Save the image as a 24-bit or 32-bit PNG without interlacing, or open it in the web app.');
  }
}

function encode({ input, budget, preset, out }) {
  const { name, base } = path.parse(input);
  const files = {
    svg: path.join(out, `${name}.svg`),
    console: path.join(out, `${name}.console.js`),
    report: path.join(out, `${name}.report.json`)
  };
  // Windows and macOS file names ignore case.
  if (Object.values(files).some(file => file.toLowerCase() === input.toLowerCase())) {
    throw usageError(`The output would replace the input ${input}; choose another --out.`);
  }
  const source = readImage(input);
  let image = makeImage(source.width, source.height, source.data);
  if (Math.max(image.width, image.height) > MAX_SIDE) image = resizeFitImage(image, MAX_SIDE);

  if (!json) console.error(`${preset} search running...`);
  const search = searchImage(image, { preset, budget, reserve: Math.min(RESERVE, budget) });
  const { best } = search;
  if (!best) {
    const smallest = search.candidates.reduce((min, c) => Math.min(min, c.payloadBytes), Infinity);
    throw new EncodeError(5, 'NO_FIT', `No encoding fits ${budget} bytes. Nothing was written.`,
      `The smallest encoding found needs --budget ${smallest + RESERVE}.`);
  }

  const report = buildReport(search, {
    source: { name: base, width: source.width, height: source.height },
    preset,
    warnings: source.warnings
  });
  try {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(files.svg, best.result.svg);
    fs.writeFileSync(files.console, generateConsoleCode({ svg: best.result.svg, layersJson: best.result.layersJson, budget }));
    fs.writeFileSync(files.report, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    throw new EncodeError(1, 'WRITE_FAILED', `Cannot write to ${out} (${error.code}).`, 'Choose a writable folder with --out.');
  }
  return {
    ok: true,
    version: VERSION,
    source: report.source,
    preset,
    budget,
    payloadBytes: best.payloadBytes,
    quality: best.quality,
    artifactPenalty: best.artifactPenalty,
    encoder: best.encoder,
    variant: best.variant,
    resolution: best.resolution,
    bits: best.bits,
    layers: best.layers,
    evaluated: search.evaluated,
    files,
    warnings: source.warnings
  };
}

try {
  const args = readArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(HELP);
  } else {
    const result = encode(args);
    if (json) {
      console.log(JSON.stringify(result));
    } else {
      for (const warning of result.warnings) console.error(`warning: ${warning}`);
      console.log(`quality ${result.quality.toFixed(2)} at ${result.payloadBytes} of ${result.budget} bytes`);
      console.log(`${result.encoder} ${result.variant}, ${result.resolution} px, ${result.bits}-bit, ${result.layers} layers`);
      for (const file of Object.values(result.files)) console.log(file);
    }
  }
} catch (error) {
  const known = error instanceof EncodeError;
  const code = known ? error.code : 'UNEXPECTED';
  const hint = known ? error.hint : 'Please report this with the image that caused it.';
  if (json) console.log(JSON.stringify({ ok: false, error: { code, message: error.message, hint } }));
  else console.error(`error: ${error.message}\n${hint}`);
  process.exitCode = known ? error.exit : 1;
}
