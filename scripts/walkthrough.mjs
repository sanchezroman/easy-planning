/**
 * Headless walkthrough of the Easy Planning app.
 *
 * Drives a real Chromium (Edge) through the whole flow with real clicks: wizard, generate, review,
 * tick every section, export, download. Captures a screenshot at each stage and fails on any
 * console error, page error or failed request, so "it works" is evidence rather than opinion.
 *
 * Usage: node scripts/walkthrough.mjs [baseUrl]
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const shots = join(root, 'out', 'ui');
mkdirSync(shots, { recursive: true });

const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const problems = [];
const step = (n, msg) => console.log(`  ${n}. ${msg}`);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function clickText(page, text, tag = 'button') {
  const handle = await page.evaluateHandle(
    (t, g) => [...document.querySelectorAll(g)].find((el) => el.textContent?.trim() === t) ?? null,
    text,
    tag,
  );
  const el = handle.asElement();
  if (!el) throw new Error(`No ${tag} with text "${text}"`);
  await el.click();
}

async function waitForText(page, text, timeout = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const found = await page.evaluate((t) => document.body.innerText.includes(t), text);
    if (found) return true;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for text "${text}"`);
}

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 1.5 },
});

try {
  const page = await browser.newPage();

  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on('requestfailed', (r) => {
    if (!r.url().includes('favicon')) problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`);
  });

  step(1, 'open the wizard');
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.screenshot({ path: join(shots, '01-setup.png'), fullPage: false });

  step(2, 'walk the four steps');
  for (let i = 0; i < 3; i++) {
    await clickText(page, 'Continue');
    await sleep(260);
  }
  await page.screenshot({ path: join(shots, '02-context.png') });

  step(3, 'draft the plan');
  await clickText(page, 'Draft the plan');
  await waitForText(page, 'Drafting your lesson');
  await sleep(500);
  await page.screenshot({ path: join(shots, '03-generating.png') });

  step(4, 'wait for the review workspace');
  await waitForText(page, 'Read every section, then tick it');
  await sleep(400);
  await page.screenshot({ path: join(shots, '04-review.png'), fullPage: false });

  step(5, 'open an Explore row to check the preview');
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.section-row')];
    const target = rows.find((r) => r.textContent?.includes('Explore'));
    target?.click();
  });
  await sleep(350);
  await page.screenshot({ path: join(shots, '05-review-explore.png') });

  step(6, 'tick every section');
  await clickText(page, 'Mark all reviewed');
  await sleep(400);
  await page.screenshot({ path: join(shots, '06-reviewed.png') });

  step(7, 'go to export');
  await clickText(page, 'Continue to export');
  await waitForText(page, 'Three files, one source');
  await sleep(400);
  await page.screenshot({ path: join(shots, '07-export.png') });

  step(8, 'download all three, checking each arrives');
  for (const [label, expectExt] of [
    ['Download', 'docx'],
  ]) {
    const dl = page.waitForFunction(() => document.querySelectorAll('.export-card').length === 3);
    await dl.catch(() => {});
  }
  const downloads = [];
  const dir = join(root, '.tmp', 'dl');
  mkdirSync(dir, { recursive: true });
  const { readdirSync } = await import('node:fs');
  const before = new Set(readdirSync(dir));

  for (let i = 0; i < 3; i++) {
    const cards = await page.$$('.export-card');
    if (cards[i] === undefined) {
      problems.push(`only ${cards.length} export cards rendered`);
      break;
    }
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    const buttons = await cards[i].$$('button');
    await buttons[0].click();

    // Wait for a file that was not in the directory before this click.
    let file = null;
    for (let t = 0; t < 80; t++) {
      await sleep(400);
      const fresh = readdirSync(dir).filter((f) => !f.endsWith('.crdownload') && !before.has(f));
      if (fresh.length) {
        file = fresh[0];
        before.add(file);
        downloads.push(file);
        break;
      }
    }
    console.log(`     card ${i + 1}: ${file ?? 'NO FILE'}`);
    if (!file) problems.push(`download ${i + 1} produced no file`);
  }

  // Prove the three files are the three distinct artefacts, not the same file three times.
  const unique = new Set(downloads.map((f) => f.replace(/_\d+\./, '.')));
  if (unique.size !== 3) problems.push(`expected 3 distinct downloads, got ${[...unique].join(', ')}`);
  const exts = downloads.map((f) => f.split('.').pop()).sort().join(',');
  if (exts !== 'docx,docx,pptx') problems.push(`unexpected file types: ${exts}`);

  step(9, 'reload: the draft must come back, not a blank screen');
  await page.reload({ waitUntil: 'networkidle2' });
  await waitForText(page, 'Three files, one source', 8000);
  const restoredChip = await page.evaluate(() => document.body.innerText.includes('Draft restored'));
  if (!restoredChip) problems.push('after reload the draft was not restored');
  await page.screenshot({ path: join(shots, '08-restored.png') });

  step(10, 'keyboard only: Space must toggle a Reviewed checkbox');
  await clickText(page, 'Back to review');
  await waitForText(page, 'Read every section, then tick it');
  const tickBefore = await page.evaluate(() => {
    const box = document.querySelector('.section-row .box');
    box.focus();
    return box.getAttribute('aria-checked');
  });
  await page.keyboard.press('Space');
  await sleep(260);
  const tickAfter = await page.evaluate(
    () => document.querySelector('.section-row .box').getAttribute('aria-checked'),
  );
  console.log(`     aria-checked ${tickBefore} -> ${tickAfter}`);
  if (tickBefore === tickAfter) problems.push(`keyboard Space did not toggle Reviewed (${tickBefore} -> ${tickAfter})`);
  if (tickAfter !== 'false') problems.push(`Space did not untick the first section (aria-checked=${tickAfter})`);

  step(11, 'school-laptop viewport 1366x768');
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await sleep(450);
  await page.screenshot({ path: join(shots, '09-1366x768.png') });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  console.log(`     horizontal overflow: ${overflow}px`);
  if (overflow > 2) problems.push(`horizontal overflow of ${overflow}px at 1366 wide`);

  writeFileSync(join(shots, 'downloads.json'), JSON.stringify(downloads, null, 2));
} finally {
  await browser.close();
}

console.log('');
if (problems.length) {
  console.log(`FAILED with ${problems.length} problem(s):`);
  for (const p of problems.slice(0, 12)) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('WALKTHROUGH CLEAN: no console errors, no page errors, no failed requests, three files downloaded.');
