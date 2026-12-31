// Production build into dist/. The bundle is named after what is in it, so no cache on the way
// (Cloudflare, the browser) can ever hand out an old one under a new address.

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const MARK = '__BUILD_ID__', TAG = 'src="game.js"';

const { outputFiles } = await build({
  entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, logLevel: 'info',
  define: { __BUILD__: JSON.stringify(MARK) }, // the bundle knows its own id, see src/version.js
});
const code = outputFiles[0].text;
const id = createHash('sha256').update(code).digest('hex').slice(0, 12);
const page = readFileSync('index.prod.html', 'utf8');
if (!code.includes(MARK)) throw new Error('The bundle does not contain its build id');
if (!page.includes(TAG)) throw new Error(`index.prod.html has no ${TAG}`);

mkdirSync('dist', { recursive: true });
for (const f of readdirSync('dist')) if (/^game-\w+\.js$/.test(f)) rmSync(`dist/${f}`);
const bundle = code.replaceAll(MARK, id);
writeFileSync(`dist/game-${id}.js`, bundle);
writeFileSync('dist/game.js', bundle); // what nginx answers when somebody asks for a bundle that is gone
writeFileSync('dist/index.html', page.replace(TAG, `src="game-${id}.js"`));
writeFileSync('dist/version.json', JSON.stringify({ build: id }) + '\n');
console.log(`build ${id}`);
