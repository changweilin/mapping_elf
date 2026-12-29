import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const UNIT_TESTS = [
  'test/numeric-regression.mjs',
  'test/shape-route-matcher.test.mjs',
  'test/shape-layered-solver.test.mjs',
  'test/shape-solver-worker.test.mjs',
  'test/plate-solver.test.mjs',
  'test/weather-point-builder.mjs',
  'test/vector-tile-renderer.test.mjs',
  'test/offline-map-layers.test.mjs',
  'test/offline-routing.test.mjs',
  'test/terrain-surface-osm.test.mjs',
  'test/native-config.mjs',
  'test/app-store.test.mjs',
  'test/windy-url-builder.test.mjs',
  'test/measure-geometry.test.mjs',
];

function runOne(relPath) {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(repoRoot, relPath)], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('exit', (code, signal) => {
      resolve({
        relPath,
        ok: code === 0,
        code: code ?? (signal ? 1 : 0),
        durationMs: Date.now() - startedAt,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });
  });
}

const wallStart = Date.now();
const results = await Promise.all(UNIT_TESTS.map(runOne));
const failed = results.filter((r) => !r.ok);

for (const r of results) {
  const mark = r.ok ? 'PASS' : 'FAIL';
  console.log(`[${mark}] ${r.relPath} (${r.durationMs}ms)`);
  if (!r.ok) {
    if (r.stdout) console.error(r.stdout);
    if (r.stderr) console.error(r.stderr);
  }
}

const totalMs = Date.now() - wallStart;
console.log(`\nUnit suite: ${results.length - failed.length}/${results.length} passed in ${totalMs}ms`);

if (failed.length > 0) {
  process.exit(1);
}
