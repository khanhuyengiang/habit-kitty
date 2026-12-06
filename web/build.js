// Bundles the home page and both apps (src/web/shell.ts starts them) into one page, web/page.html with web/achievement.html, web/home.html, web/diary.html, web/notes.html, web/shopping.html, web/pixel.html and web/litterbox.html and web/bank.html put in, in two flavours:
//   dist/habit-kitty.html  page body only, for publishing as a Claude artifact (it adds the skeleton)
//   app-www/index.html     full offline document with bundled fonts and sounds, for the Android app (Capacitor)
// The sounds (sounds/*.mp3) are files next to the app's page, and inlined as data URLs into the single-file website.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';

const SOUNDS = { bgm: 'Strawberry-Walk.mp3', meow: 'Meow.mp3', purr: 'Purr.mp3' };
const soundUrls = (isApp) => Object.fromEntries(Object.entries(SOUNDS).map(([k, f]) =>
  [k, isApp ? `sounds/${f}` : `data:audio/mpeg;base64,${readFileSync(`sounds/${f}`).toString('base64')}`]));

async function bundle(isApp) {
  const { outputFiles } = await build({
    entryPoints: ['src/web/shell.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    write: false,
    loader: { '.md': 'text' },
    define: { __SOUNDS__: JSON.stringify(soundUrls(isApp)) },
  });
  return outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}

const template = readFileSync('web/page.html', 'utf8')
  .replace('<!--__ACHIEVEMENT__-->', () => readFileSync('web/achievement.html', 'utf8'))
  .replace('<!--__HOME__-->', () => readFileSync('web/home.html', 'utf8'))
  .replace('<!--__DIARY__-->', () => readFileSync('web/diary.html', 'utf8'))
  .replace('<!--__NOTES__-->', () => readFileSync('web/notes.html', 'utf8'))
  .replace('<!--__SHOPPING__-->', () => readFileSync('web/shopping.html', 'utf8'))
  .replace('<!--__PIXEL__-->', () => readFileSync('web/pixel.html', 'utf8'))
  .replace('<!--__LITTERBOX__-->', () => readFileSync('web/litterbox.html', 'utf8'))
  .replace('<!--__BANK__-->', () => readFileSync('web/bank.html', 'utf8'))
  .replace('<!--__TRACKER__-->', () => readFileSync('web/tracker.html', 'utf8'))
  .replace('<!--__ISOROOM__-->', () => readFileSync('web/isoroom.html', 'utf8'));

// ---- website ----
const siteJs = await bundle(false);
const site = template.replace('/*__APP__*/', () => siteJs);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/habit-kitty.html', site);

// ---- Android app ----
const FONTS = [['Jersey 15', 400, 'jersey-15/files/jersey-15-latin-400-normal.woff2']];
rmSync('app-www', { recursive: true, force: true });
mkdirSync('app-www/fonts', { recursive: true });
mkdirSync('app-www/sounds', { recursive: true });
for (const f of Object.values(SOUNDS)) copyFileSync(`sounds/${f}`, `app-www/sounds/${f}`);
const faces = FONTS.map(([family, weight, src]) => {
  const file = src.split('/').pop();
  copyFileSync(`node_modules/@fontsource/${src}`, `app-www/fonts/${file}`);
  return `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(fonts/${file}) format("woff2")}`;
}).join('\n');

const appJs = await bundle(true);
const appBody = template
  .replace(/<link [^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\n?/g, '')
  .replace('<style>', `<style>\n${faces}\n`)
  .replace('/*__APP__*/', () => appJs);
writeFileSync('app-www/index.html',
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<title>Itty Bitty Kitty</title><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,viewport-fit=cover">' +
  '<style>[hidden]{display:none!important}html,body{margin:0}:root{padding-top:env(safe-area-inset-top,0px)}</style>' +
  '</head><body>' + appBody + '</body></html>');

console.log(`dist/habit-kitty.html ${(site.length / 1024).toFixed(1)} KB · app-www/index.html ${(appBody.length / 1024).toFixed(1)} KB`);
