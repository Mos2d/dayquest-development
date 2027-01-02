import { access, readFile } from 'node:fs/promises';

await access('dist/index.html');
const html = await readFile('dist/index.html', 'utf8');
if (!html.includes('id="root"')) throw new Error('Built app is missing the root mount element.');
if (!html.includes('viewport-fit=cover')) throw new Error('Built app is missing mobile viewport configuration.');
const cssFiles = [...html.matchAll(/href="([^"]+\.css)"/g)].map((m) => m[1]);
if (cssFiles.length === 0) throw new Error('Built app is missing its stylesheet.');
let combinedCss = '';
for (const file of cssFiles) {
  const css = await readFile(`dist/${file.replace(/^\//, '')}`, 'utf8');
  combinedCss += css;
  if (!css.includes('overflow-x:hidden')) throw new Error(`Mobile overflow guard missing from ${file}.`);
}
for (const hook of ['dq-card', 'dq-sheet', 'dq-mobile-nav', 'dq-button-primary', 'prefers-reduced-motion']) {
  if (!combinedCss.includes(hook)) throw new Error(`Responsive design hook missing from CSS: ${hook}`);
}
const bundleFiles = [...html.matchAll(/src="([^\"]+\.js)"/g)].map((m) => m[1]);
const combinedJs = (await Promise.all(bundleFiles.map((file) => readFile(`dist/${file.replace(/^\//, '')}`, 'utf8')))).join('\n');
for (const hook of ['Mobile navigation', 'Plan my day', 'What do you need to do?', 'aria-label']) {
  if (!combinedJs.includes(hook)) throw new Error(`Accessible mobile flow hook missing from JS: ${hook}`);
}
console.log('Browser/mobile smoke checks passed for the production bundle and responsive interaction hooks.');
