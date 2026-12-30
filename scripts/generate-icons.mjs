// Renders the icon set and iOS launch screens from one vector drawing. Needs Chrome (see README).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const src = readFileSync(new URL('../src/ui/Mark.tsx', import.meta.url), 'utf8');
const shapes = src.slice(src.indexOf('<rect x="142"'), src.indexOf('</svg>')).replaceAll('strokeWidth', 'stroke-width').replaceAll('strokeLinecap', 'stroke-linecap');
const svg = ({ rx = 116, scale = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%"><rect width="512" height="512" rx="${rx}" fill="#1C252D"/><g transform="translate(256 256) scale(${scale}) translate(-256 -252)">${shapes}</g></svg>`;
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%"><path d="M70 442C40 190 190 70 450 60C464 330 330 460 100 400" fill="#fff"/></svg>`;

mkdirSync('public/icons', { recursive: true });
mkdirSync('public/splash', { recursive: true });
writeFileSync('public/icons/icon.svg', svg());
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' });
const page = await b.newPage();
async function shot(path, w, h, html, transparent = true) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}html,body{height:100%}</style>${html}`);
  await page.screenshot({ path, omitBackground: transparent });
}
const full = (s) => `<div style="width:100vw;height:100vh">${s}</div>`;
await shot('public/icons/icon-192.png', 192, 192, full(svg()));
await shot('public/icons/icon-512.png', 512, 512, full(svg()));
await shot('public/icons/favicon-32.png', 32, 32, full(svg({ rx: 110, scale: 1.3 })));
await shot('public/icons/apple-touch-icon.png', 180, 180, full(svg({ rx: 0 })), false); // iOS rounds it itself
await shot('public/icons/maskable-192.png', 192, 192, full(svg({ rx: 0, scale: 0.84 })), false);
await shot('public/icons/maskable-512.png', 512, 512, full(svg({ rx: 0, scale: 0.84 })), false);
await shot('public/icons/badge-96.png', 96, 96, full(badge));

// Icons of the Android and iPhone app.
const front = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%"><g transform="translate(256 256) scale(.62) translate(-256 -252)">${shapes}</g></svg>`;
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  const dir = `android/app/src/main/res/mipmap-${d}`;
  await shot(`${dir}/ic_launcher_foreground.png`, 108 * k, 108 * k, full(front));
  await shot(`${dir}/ic_launcher.png`, 48 * k, 48 * k, full(svg()));
  await shot(`${dir}/ic_launcher_round.png`, 48 * k, 48 * k, full(svg({ rx: 256, scale: 0.84 })));
}
await shot('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024, 1024, full(svg({ rx: 0 })), false);
for (const n of ['', '-1', '-2']) await shot(`ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`, 2732, 2732, `<div style="height:100vh;display:grid;place-items:center;background:#1C252D"><div style="width:420px;height:420px">${svg()}</div></div>`, false);

// Portrait iPhone screens: CSS width, CSS height, pixel ratio.
const phones = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2]];
const links = [];
for (const [w, h, r] of phones) for (const dark of [false, true]) {
  const name = `${w * r}x${h * r}${dark ? '-dark' : ''}.png`, size = Math.round(w * r * 0.25);
  await shot(`public/splash/${name}`, w * r, h * r, `<div style="height:100vh;display:grid;place-items:center;background:#1C252D"><div style="width:${size}px;height:${size}px">${svg()}</div></div>`, false);
  links.push(`    <link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${dark ? 'dark' : 'light'})" href="%BASE_URL%splash/${name}" />`);
}
const html = readFileSync('index.html', 'utf8');
writeFileSync('index.html', html.replace(/ *<!--SPLASH-->[\s\S]*?(?=\n {4}<script>)/, `    <!--SPLASH-->\n${links.join('\n')}`));
await b.close();
