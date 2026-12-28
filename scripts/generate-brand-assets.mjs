import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const assetsDir = path.join(rootDir, 'assets');
const storeDir = path.join(assetsDir, 'store');

fs.mkdirSync(storeDir, { recursive: true });

const readSvg = (filename) =>
  fs.readFileSync(path.join(publicDir, filename), 'utf8');

const iconLight = readSvg('simple_owl_cursor.svg');
const logoLight = readSvg('mapping_owl_cursor.svg');
const logoDark = readSvg('mapping_owl_cursor_dark.svg');

const jobs = [
  {
    out: path.join(assetsDir, 'icon-only.png'),
    width: 1024,
    height: 1024,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:1024px;height:1024px;background:linear-gradient(145deg,#ffffff 0%,#f0f7f5 100%);display:flex;align-items:center;justify-content:center;overflow:hidden;">
      <div style="width:760px;height:760px;display:flex;align-items:center;justify-content:center;">${iconLight.replace('width="128" height="128"', 'width="760" height="760"')}</div>
    </body></html>`,
  },
  {
    out: path.join(assetsDir, 'icon-foreground.png'),
    width: 1024,
    height: 1024,
    omitBackground: true,
    html: `<!DOCTYPE html><html><body style="margin:0;width:1024px;height:1024px;background:transparent;display:flex;align-items:center;justify-content:center;overflow:hidden;">
      <div style="width:620px;height:620px;display:flex;align-items:center;justify-content:center;">${iconLight.replace('width="128" height="128"', 'width="620" height="620"')}</div>
    </body></html>`,
  },
  {
    out: path.join(assetsDir, 'icon-background.png'),
    width: 1024,
    height: 1024,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:1024px;height:1024px;background:linear-gradient(145deg,#ffffff 0%,#e9f5f1 100%);"></body></html>`,
  },
  {
    out: path.join(assetsDir, 'splash.png'),
    width: 2732,
    height: 2732,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:2732px;height:2732px;background:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',sans-serif;overflow:hidden;">
      <div style="width:760px;height:760px;display:flex;align-items:center;justify-content:center;">${logoLight.replace('width="512" height="512"', 'width="760" height="760"')}</div>
      <div style="font-size:112px;font-weight:800;letter-spacing:-0.02em;background:linear-gradient(135deg,#008754 0%,#0066CC 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">Mapping Elf</div>
    </body></html>`,
  },
  {
    out: path.join(assetsDir, 'splash-dark.png'),
    width: 2732,
    height: 2732,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:2732px;height:2732px;background:#0f1117;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',sans-serif;overflow:hidden;">
      <div style="width:760px;height:760px;display:flex;align-items:center;justify-content:center;">${logoDark.replace('width="512" height="512"', 'width="760" height="760"')}</div>
      <div style="font-size:112px;font-weight:800;letter-spacing:-0.02em;background:linear-gradient(135deg,#00FF7F 0%,#007BFF 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">Mapping Elf</div>
    </body></html>`,
  },
  {
    out: path.join(storeDir, 'google-play-icon.png'),
    width: 512,
    height: 512,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:512px;height:512px;background:linear-gradient(145deg,#ffffff 0%,#eef7f4 100%);display:flex;align-items:center;justify-content:center;overflow:hidden;">
      <div style="width:390px;height:390px;display:flex;align-items:center;justify-content:center;">${iconLight.replace('width="128" height="128"', 'width="390" height="390"')}</div>
    </body></html>`,
  },
  {
    out: path.join(storeDir, 'google-play-feature-graphic.png'),
    width: 1024,
    height: 500,
    omitBackground: false,
    html: `<!DOCTYPE html><html><body style="margin:0;width:1024px;height:500px;background-color:#0f1117;background-image:radial-gradient(circle at 24% 50%,rgba(0,255,127,0.12) 0%,rgba(0,123,255,0.08) 38%,#0f1117 75%);display:flex;align-items:center;justify-content:center;gap:56px;padding:0 72px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',sans-serif;overflow:hidden;">
      <div style="width:310px;height:310px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">${logoDark.replace('width="512" height="512"', 'width="310" height="310"')}</div>
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div style="font-size:64px;font-weight:800;line-height:1.05;letter-spacing:-0.02em;background:linear-gradient(135deg,#00FF7F 0%,#007BFF 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">Mapping Elf</div>
        <div style="font-size:28px;font-weight:600;color:#e8eaf0;letter-spacing:0.04em;">地圖精靈</div>
        <div style="font-size:18px;color:#94a3b8;max-width:420px;line-height:1.5;">離線等高線地圖・3D 地形與天氣・GPX 路線規劃</div>
      </div>
    </body></html>`,
  },
];

const browser = await chromium.launch();
try {
  for (const job of jobs) {
    const page = await browser.newPage({
      viewport: { width: job.width, height: job.height },
      deviceScaleFactor: 1,
    });
    await page.setContent(job.html, { waitUntil: 'load' });
    await page.screenshot({
      path: job.out,
      omitBackground: job.omitBackground,
    });
    await page.close();
    console.log(`Generated ${path.relative(rootDir, job.out)} (${job.width}x${job.height})`);
  }
} finally {
  await browser.close();
}
