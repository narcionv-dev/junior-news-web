#!/usr/bin/env node
// scripts/axe-check.mjs — 주니어 오늘 신문 접근성 자동 검사 시범 (무료 CI 전용, 0토큰)
//
//   · axe-core + @axe-core/playwright + Playwright(Chromium)로 로컬 정적 서버에 띄운 페이지를 검사합니다.
//   · 대상: index.html(오늘 호) + issues/ 최신 아카이브 1개
//   · 뷰포트: mobile 390×844, desktop 1280×800
//   · 검사: axe WCAG 2.0 A/AA(wcag2a, wcag2aa) · 가로 넘침(scrollWidth > clientWidth) · console.error
//   · 출력: 요약 1블록 + critical/serious 위반만 (rule ID · impact · 개수 · 첫 노드 selector) — 로그 토큰 절약
//   · 종료 코드: critical/serious 위반 ≥ 1 또는 페이지 로드 실패 → 1, 아니면 0
//     (워크플로 a11y-pilot 잡은 continue-on-error: true 로 시범 적용 중 → 기존 CI 비차단)
//
// 사용:
//   node scripts/axe-check.mjs                 # 저장소 루트 자동(이 파일의 상위 폴더)
//   node scripts/axe-check.mjs --root <dir>    # 저장소 루트 지정 (CI: --root "$GITHUB_WORKSPACE")

import http from 'node:http';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { appendFile, readdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const require = createRequire(import.meta.url);
const pkgVersion = (name) => {
  try {
    let dir = path.dirname(require.resolve(name));
    for (let i = 0; i < 6; i += 1) {
      const file = path.join(dir, 'package.json');
      if (existsSync(file)) {
        const pkg = JSON.parse(readFileSync(file, 'utf8'));
        if (pkg.name === name) return pkg.version;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    // 버전 표시는 참고용이므로 실패해도 검사는 계속합니다.
  }
  return '?';
};

const TAGS = ['wcag2a', 'wcag2aa'];
const BLOCKING = new Set(['critical', 'serious']);
const IMPACTS = ['critical', 'serious', 'moderate', 'minor'];
const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'desktop', width: 1280, height: 800, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
];
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const PAGE_TIMEOUT_MS = 30000;

const sec = (ms) => `${(ms / 1000).toFixed(1)}s`;
const short = (value, max = 110) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

function parseArgs(argv) {
  const args = { root: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root' && argv[i + 1]) {
      args.root = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

// ── 로컬 정적 서버 (외부 패키지 없이 저장소 루트를 그대로 서빙) ──────────────
function startServer(root) {
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(root, `.${rel}`);
      if (file !== root && !file.startsWith(prefix)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      const info = await stat(file);
      if (!info.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr && typeof addr === 'object' ? addr.port : 0 });
    });
  });
}

async function collectTargets(root) {
  const targets = [{ label: 'index.html (오늘 호)', path: '/' }];
  let archives = [];
  try {
    archives = (await readdir(path.join(root, 'issues')))
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.html$/.test(name))
      .sort();
  } catch {
    archives = [];
  }
  if (archives.length > 0) {
    const latest = archives[archives.length - 1];
    targets.push({ label: '최신 아카이브', path: `/issues/${latest}` });
  }
  return targets;
}

// ── 가로 넘침 측정 (scrollWidth > clientWidth) ──────────────────────────────
function measureOverflow(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = de.clientWidth;
    const sw = Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0);
    const overflow = Math.max(0, sw - vw);
    const offenders = [];
    if (overflow > 0) {
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1) {
          let sel = el.tagName.toLowerCase();
          if (el.id) {
            sel += `#${el.id}`;
          } else if (typeof el.className === 'string' && el.className.trim()) {
            sel += `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
          }
          offenders.push({ sel, right: r.right });
          if (offenders.length >= 60) break;
        }
      }
      offenders.sort((a, b) => b.right - a.right);
    }
    return {
      viewportWidth: vw,
      scrollWidth: sw,
      overflow,
      offenders: offenders.slice(0, 2).map((o) => o.sel),
    };
  });
}

function countErrors(list) {
  const map = new Map();
  for (const raw of list) {
    const key = short(raw, 140);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()].map(([msg, n]) => ({ msg, n }));
}

async function runOne(browser, base, target, vp) {
  const t0 = Date.now();
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.deviceScaleFactor,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    locale: 'ko-KR',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

  const row = {
    target,
    vp,
    ms: 0,
    total: 0,
    byImpact: { critical: 0, serious: 0, moderate: 0, minor: 0 },
    rules: [],
    overflow: null,
    consoleErrors: [],
    incomplete: 0,
    navError: null,
  };

  try {
    const resp = await page.goto(base + target.path, { waitUntil: 'load', timeout: PAGE_TIMEOUT_MS });
    if (resp && !resp.ok()) row.navError = `HTTP ${resp.status()}`;
    if (!row.navError) {
      // 웹폰트 로딩이 줄바꿈·가로 넘침 측정에 영향을 주므로 최대 2초만 기다립니다.
      await page
        .evaluate(() =>
          Promise.race([
            document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(),
            new Promise((resolve) => setTimeout(resolve, 2000)),
          ]),
        )
        .catch(() => {});
      await page.waitForTimeout(200);

      row.overflow = await measureOverflow(page);
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      row.incomplete = (results.incomplete || []).reduce((n, v) => n + (v.nodes ? v.nodes.length : 0), 0);
      for (const v of results.violations || []) {
        const impact = IMPACTS.includes(v.impact) ? v.impact : 'minor';
        const count = v.nodes ? v.nodes.length : 0;
        row.total += count;
        row.byImpact[impact] += count;
        if (BLOCKING.has(impact) && count > 0) {
          const firstTarget = v.nodes[0].target;
          const selector = Array.isArray(firstTarget) ? firstTarget.join(' >> ') : String(firstTarget ?? '');
          row.rules.push({ id: v.id, impact, count, selector: short(selector) });
        }
      }
    }
  } catch (err) {
    row.navError = short(err && err.message ? err.message : err, 140);
  } finally {
    await context.close().catch(() => {});
  }

  row.consoleErrors = countErrors(consoleErrors);
  row.ms = Date.now() - t0;
  return row;
}

function printRow(row) {
  const label = `${row.vp.name.padEnd(7)} ${row.vp.width}×${row.vp.height}`;
  if (row.navError) {
    console.log(`   ${label} : 로드 실패 — ${row.navError} (${sec(row.ms)})`);
    return;
  }
  const b = row.byImpact;
  const errN = row.consoleErrors.reduce((n, e) => n + e.n, 0);
  const over = row.overflow.overflow > 0 ? `+${row.overflow.overflow}px` : '0px';
  console.log(
    `   ${label} : 위반 ${row.total}노드 (crit ${b.critical}·serious ${b.serious}·mod ${b.moderate}·min ${b.minor}) · 넘침 ${over} · console err ${errN} · ${sec(row.ms)}`,
  );
  for (const r of row.rules) {
    console.log(`     ! [${r.impact}] ${r.id} ×${r.count} · 첫 노드: ${r.selector}`);
  }
  if (row.overflow.overflow > 0 && row.overflow.offenders.length > 0) {
    console.log(`     ! 넘침 원인(추정): ${row.overflow.offenders.join(', ')}`);
  }
  for (const e of row.consoleErrors.slice(0, 3)) {
    console.log(`     ! console.error ×${e.n}: ${e.msg}`);
  }
}

function buildSummary(rows) {
  const sum = {
    runs: rows.length,
    navErrors: 0,
    total: 0,
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
    incomplete: 0,
    overflowRuns: 0,
    maxOverflow: 0,
    consoleErr: 0,
    blocking: [],
  };
  const grouped = new Map();
  for (const r of rows) {
    if (r.navError) {
      sum.navErrors += 1;
      continue;
    }
    sum.total += r.total;
    sum.incomplete += r.incomplete;
    for (const k of IMPACTS) sum[k] += r.byImpact[k];
    if (r.overflow.overflow > 0) {
      sum.overflowRuns += 1;
      sum.maxOverflow = Math.max(sum.maxOverflow, r.overflow.overflow);
    }
    sum.consoleErr += r.consoleErrors.reduce((n, e) => n + e.n, 0);
    for (const rule of r.rules) {
      const key = `${rule.impact}|${rule.id}`;
      let g = grouped.get(key);
      if (!g) {
        g = { id: rule.id, impact: rule.impact, nodes: 0, where: [] };
        grouped.set(key, g);
      }
      g.nodes += rule.count;
      g.where.push(`${r.vp.name} ${r.target.path} ×${rule.count} (${rule.selector})`);
    }
  }
  sum.blocking = [...grouped.values()];
  sum.blockingNodes = sum.critical + sum.serious;
  return sum;
}

async function writeStepSummary(rows, sum, pass, reason, totalMs) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = [];
  lines.push('## ♿ axe-core/playwright 접근성 시범 검사 (비차단)');
  lines.push('');
  lines.push('| 페이지 | 뷰포트 | 위반 노드 | critical | serious | moderate | minor | 가로 넘침 | console.error | 시간 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of rows) {
    const vp = `${r.vp.name} ${r.vp.width}×${r.vp.height}`;
    if (r.navError) {
      lines.push(`| \`${r.target.path}\` | ${vp} | 로드 실패: ${r.navError} | - | - | - | - | - | - | ${sec(r.ms)} |`);
      continue;
    }
    const over = r.overflow.overflow > 0 ? `+${r.overflow.overflow}px` : '0px';
    const errN = r.consoleErrors.reduce((n, e) => n + e.n, 0);
    lines.push(
      `| \`${r.target.path}\` | ${vp} | ${r.total} | ${r.byImpact.critical} | ${r.byImpact.serious} | ${r.byImpact.moderate} | ${r.byImpact.minor} | ${over} | ${errN} | ${sec(r.ms)} |`,
    );
  }
  lines.push('');
  if (sum.blocking.length === 0) {
    lines.push('**critical/serious 위반: 없음**');
  } else {
    lines.push('**critical/serious 위반 (룰 ID · impact · 노드 수 · 위치 · 첫 노드 selector)**');
    for (const g of sum.blocking) {
      lines.push(`- \`${g.id}\` (${g.impact}) ×${g.nodes} — ${g.where.join(' / ')}`);
    }
  }
  if (sum.overflowRuns > 0) {
    lines.push('');
    lines.push(`**가로 넘침: ${sum.overflowRuns}회 (최대 +${sum.maxOverflow}px)** — 위 표의 뷰포트 참고`);
  }
  if (sum.consoleErr > 0) {
    lines.push('');
    lines.push(`**console.error: ${sum.consoleErr}건** — 잡 로그의 \`console.error ×n\` 줄 참고`);
  }
  lines.push('');
  lines.push(
    `**판정: ${pass ? 'PASS' : 'FAIL'}** — ${reason} · 종료 기준: critical/serious ≥ 1 또는 로드 실패 · 시범 모드(continue-on-error: true, CI 비차단) · 총 ${sec(totalMs)}`,
  );
  await appendFile(file, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(args.root || path.join(here, '..'));
  if (!existsSync(path.join(root, 'index.html'))) {
    console.error(`[a11y-pilot] index.html을 찾을 수 없음: ${root}`);
    return 1;
  }

  const targets = await collectTargets(root);
  const { server, port } = await startServer(root);
  const base = `http://127.0.0.1:${port}`;
  const startedAt = Date.now();
  const rows = [];
  let browser = null;
  let fatal = null;

  try {
    console.log(
      `[a11y-pilot] @axe-core/playwright ${pkgVersion('@axe-core/playwright')} · axe-core ${pkgVersion('axe-core')} · playwright ${pkgVersion('playwright')}`,
    );
    console.log(`[a11y-pilot] root=${root} · ${targets.length}페이지 × ${VIEWPORTS.length}뷰포트 · WCAG 2.0 A/AA (${TAGS.join(', ')})`);
    browser = await chromium.launch();
    for (const target of targets) {
      console.log(`── ${target.path}  (${target.label})`);
      for (const vp of VIEWPORTS) {
        const row = await runOne(browser, base, target, vp);
        rows.push(row);
        printRow(row);
      }
    }
  } catch (err) {
    fatal = short(err && err.message ? err.message : err, 300);
    console.error(`[a11y-pilot] 치명 오류: ${fatal}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  const totalMs = Date.now() - startedAt;
  const sum = buildSummary(rows);
  const pass = !fatal && sum.navErrors === 0 && sum.critical + sum.serious === 0;

  console.log(
    `[a11y-pilot] 요약: ${sum.runs}회 측정 · 총 ${sec(totalMs)} · 위반 ${sum.total}노드 (critical ${sum.critical}·serious ${sum.serious}·moderate ${sum.moderate}·minor ${sum.minor}) · incomplete ${sum.incomplete} · 가로넘침 ${sum.overflowRuns}회${sum.overflowRuns ? `(최대 +${sum.maxOverflow}px)` : ''} · console err ${sum.consoleErr} · 로드실패 ${sum.navErrors}`,
  );
  for (const g of sum.blocking) {
    console.log(`[a11y-pilot]   ${g.impact} ${g.id} ×${g.nodes} — ${g.where.join(' / ')}`);
  }

  let reason;
  if (fatal) reason = `치명 오류: ${fatal}`;
  else if (sum.navErrors > 0) reason = `페이지 로드 실패 ${sum.navErrors}회`;
  else if (sum.blockingNodes > 0) reason = `critical/serious ${sum.blocking.length}룰 ${sum.blockingNodes}노드`;
  else reason = 'critical/serious 0건';
  console.log(`[a11y-pilot] 판정: ${pass ? 'PASS' : 'FAIL'} — ${reason} · 시범 모드(continue-on-error: true, CI 비차단)`);

  if (!fatal) {
    if (pass) {
      console.log('::notice title=a11y-pilot::critical/serious 위반 0건 — 엄격 모드 전환 가능');
    } else {
      console.log(`::warning title=a11y-pilot::critical/serious ${sum.blocking.length}룰 ${sum.blockingNodes}노드 — 잡 요약(Step summary) 참고`);
    }
  }

  if (!fatal) {
    await writeStepSummary(rows, sum, pass, reason, totalMs).catch(() => {});
  }

  return pass ? 0 : 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(`[a11y-pilot] 예외: ${short(err && err.message ? err.message : err, 300)}`);
    process.exitCode = 1;
  });
