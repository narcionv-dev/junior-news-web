/* 주니어 오늘 신문 — Service Worker (PWA 1단계)
 *
 * · HTML 문서(오늘 호 index.html · issues/ 아카이브): Network-first
 *   → 매일 아침 교체되는 새 호를 항상 네트워크에서 먼저 받고,
 *     오프라인일 때만 캐시로 폴백합니다.
 * · 정적 아이콘·manifest: Cache-first (캐시에 없을 때만 네트워크)
 * · 교차 출처 요청(구글 폰트 등)과 GET 이외(POST 등) 요청은 그대로 통과시킵니다.
 * · activate에서 같은 접두사(jr-news-)의 옛 캐시만 정리합니다.
 *   (narcionv-dev.github.io 원본은 다른 저장소와 공유하므로 다른 캐시는 건드리지 않습니다.)
 */
'use strict';

const CACHE_NAME = 'jr-news-v1';
const CACHE_PREFIX = 'jr-news-';
const SCOPE = new URL(self.registration.scope);

const HOME_PATHS = [SCOPE.pathname, SCOPE.pathname + 'index.html'];
const HTML_FALLBACK_URL = new URL('./index.html', SCOPE).href;
const STATIC_PATHS = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
].map((path) => new URL(path, SCOPE).pathname);
const PRECACHE_URLS = [HTML_FALLBACK_URL].concat(
  STATIC_PATHS.map((pathname) => SCOPE.origin + pathname)
);

/* ── 설치: 오프라인 폴백용 오늘 호 + 정적 아이콘만 미리 캐시 ── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

/* ── 활성화: 이 사이트의 옛 캐시(jr-news-*) 정리 후 바로 제어 ── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* ── 요청 가로채기 ── */
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin) return; // 교차 출처는 무시
  if (url.pathname.indexOf(SCOPE.pathname) !== 0) return; // 이 사이트 범위 밖은 무시

  if (isHTMLRequest(request, url)) {
    event.respondWith(networkFirstHTML(request));
    return;
  }
  if (STATIC_PATHS.indexOf(url.pathname) !== -1) {
    event.respondWith(cacheFirst(request));
  }
});

function isHTMLRequest(request, url) {
  if (request.mode === 'navigate') return true;
  if ((request.headers.get('accept') || '').indexOf('text/html') !== -1) return true;
  return url.pathname.endsWith('/') || url.pathname.endsWith('.html');
}

function isCacheable(response) {
  return !!(response && response.ok && response.type === 'basic' && !response.redirected);
}

/* HTML: 네트워크 우선 → 성공 시 최신본으로 캐시 갱신, 실패 시 캐시 폴백 */
async function networkFirstHTML(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      const url = new URL(request.url);
      // clone()은 응답 본문을 아직 읽지 않은 지금 바로 호출합니다.
      cache.put(request, response.clone()).catch(() => {});
      if (HOME_PATHS.indexOf(url.pathname) !== -1) {
        // 오프라인 폴백용 사본도 최신 호로 함께 갱신합니다.
        cache.put(HTML_FALLBACK_URL, response.clone()).catch(() => {});
      }
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const fallback = await cache.match(HTML_FALLBACK_URL);
    if (fallback) return fallback;
    return new Response('오프라인 상태예요. 인터넷이 연결되면 다시 열어 주세요.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

/* 정적 아이콘·manifest: 캐시 우선 → 없을 때만 네트워크 */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}
