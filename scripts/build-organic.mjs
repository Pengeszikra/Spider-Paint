// Rebuilds src/organic/field-bytes.js from the HEXAW source src/organic/field.hexaw.
// The assembler is HEXAW's own core (github.com/Pengeszikra/hexaw, packages/cli/src/core: EXPM is newer than the npm 0.5.0):
// HEXAW=/path/to/hexaw node scripts/build-organic.mjs, or without HEXAW a shallow clone into a temporary folder.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let repo = process.env.HEXAW;
if (!repo || !existsSync(repo)) {
  repo = join(mkdtempSync(join(tmpdir(), 'hexaw-')), 'hexaw');
  execFileSync('git', ['clone', '-q', '--depth', '1', 'https://github.com/Pengeszikra/hexaw', repo], { stdio: 'inherit' });
}
const { compileHEXAW } = await import(pathToFileURL(join(repo, 'packages/cli/src/core/hexaw-core.js')).href);
const { bytes } = compileHEXAW(readFileSync(join(root, 'src/organic/field.hexaw'), 'utf8'));
await WebAssembly.compile(bytes); // (valid)
const b64 = Buffer.from(bytes).toString('base64');
writeFileSync(join(root, 'src/organic/field-bytes.js'), `// Built from field.hexaw by scripts/build-organic.mjs (npm run build:organic); do not edit.\nexport const FIELD_BYTES = '${b64}';\n`);
console.log(`field-bytes.js: ${bytes.length} bytes`);
