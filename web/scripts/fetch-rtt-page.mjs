// Fetch the NHS England RTT statistics page and its linked monthly data pages
// with a real headless browser, because the site uses a JavaScript WAF challenge.
// Usage: node scripts/fetch-rtt-page.mjs /path/to/output-dir
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] || '/tmp/rtt-pages';
mkdirSync(outDir, { recursive: true });

const mainUrl = 'https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  userAgent:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  locale: 'en-GB',
});
const page = await context.newPage();

async function fetchPage(url, filename, contentPattern) {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (response && response.status() >= 400) {
    throw new Error(`HTTP ${response.status()} for ${url}`);
  }
  // Wait for the CloudFront WAF challenge to resolve and the real page to render.
  try {
    await page.waitForFunction(
      (pattern) => {
        const title = document.title || '';
        const text = document.body?.innerText || '';
        return !/Page not found/i.test(title) && new RegExp(pattern, 'i').test(text);
      },
      contentPattern,
      { timeout: 90000 },
    );
  } catch {
    const title = await page.title().catch(() => '');
    const text = await page.locator('body').innerText().catch(() => '');
    throw new Error(`RTT page did not load real content (${url}); title=${title}; body=${text.slice(0, 200)}`);
  }
  const html = await page.content();
  writeFileSync(join(outDir, filename), html, 'utf8');
  return page.$$eval('a[href]', (anchors) => anchors.map((a) => a.href));
}

const mainLinks = await fetchPage(mainUrl, 'main.html', 'Referral to Treatment');
const dataPages = [...new Set(
  mainLinks.filter((url) => /\/rtt-waiting-times\/rtt-data-\d{4}-\d{2}\/?$/.test(url)),
)];
for (const url of dataPages.slice(0, 2)) {
  const slug = url.replace(/\/$/, '').split('/').pop();
  await fetchPage(url, `${slug}.html`, 'Incomplete Provider|Full CSV data file|RTT Overview|Download Waiting Times');
}
console.log(`Fetched RTT main page and ${Math.min(dataPages.length, 2)} data page(s) into ${outDir}`);
await browser.close();
