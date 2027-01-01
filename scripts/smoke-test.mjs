import { access, readFile } from 'node:fs/promises';

await access('dist/index.html');
const html = await readFile('dist/index.html', 'utf8');
if (!html.includes('id="root"')) throw new Error('Built app is missing the root mount element.');
if (!html.includes('viewport-fit=cover')) throw new Error('Built app is missing mobile viewport configuration.');
const cssFiles = [...html.matchAll(/href="([^"]+\.css)"/g)].map((m) => m[1]);
for (const file of cssFiles) {
  const css = await readFile(`dist/${file.replace(/^\//, '')}`, 'utf8');
  if (!css.includes('overflow-x:hidden')) throw new Error(`Mobile overflow guard missing from ${file}.`);
}
console.log('Browser/mobile smoke checks passed for the production bundle.');
