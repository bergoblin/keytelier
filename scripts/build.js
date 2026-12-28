/**
 * Builds the whole app into one file, dist/index.html, that needs no server
 * files, no network and no installation.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { APP } from '../src/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Write dist/index.html, and give it too. */
export async function buildApp() {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: ['src/main.js'],
    bundle: true,
    minify: true,
    write: false,
    outdir: 'dist',
    format: 'esm',
    target: 'chrome120',
    charset: 'utf8',
    loader: { '.woff2': 'dataurl' },
  });
  const pick = (end) => outputFiles.find((file) => file.path.endsWith(end)).text;
  // A closing tag inside a string would end the script early.
  const js = pick('.js').replaceAll('</script', '<\\/script');
  const values = {
    VERSION: APP.version, HOME: APP.home, AUTHOR: APP.author,
    HASH: createHash('sha256').update(js).digest('base64'), NAME: APP.name, CSS: pick('.css'), JS: js,
  };
  const template = await readFile(`${root}src/index.html`, 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);
  await mkdir(`${root}dist`, { recursive: true });
  await writeFile(`${root}dist/index.html`, html);
  return html;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await buildApp();
  console.log(`dist/index.html, ${Math.round(html.length / 1024)} KB`);
}
