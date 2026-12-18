// QC Service Worker
// 策略：网络优先（更新及时），失败回退缓存（离线可用）
// 发版时递增 VERSION 以清理旧缓存
const VERSION = 'v3';
const CACHE_PREFIX = 'qc-';
const STATIC_CACHE = `${CACHE_PREFIX}static-${VERSION}`;
const DYNAMIC_CACHE = `${CACHE_PREFIX}dynamic-${VERSION}`;

const PRECACHE_URLS = [
    '/',
    '/manifest.json',
    '/icon.png',
    '/icon.svg',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                // 删除所有旧版本缓存（前缀匹配但非当前版本）
                cacheNames
                    .filter((name) => name.startsWith(CACHE_PREFIX) && name !== STATIC_CACHE && name !== DYNAMIC_CACHE)
                    .map((name) => caches.delete(name))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    if (request.method !== 'GET') return;
    if (url.pathname.startsWith('/api/chat') || url.pathname.startsWith('/ws') || url.protocol === 'ws:' || url.protocol === 'wss:') return;

    if (url.origin === location.origin && !url.pathname.startsWith('/api/')) {
        // 网络优先：拿最新资源；失败回退缓存：离线可用
        event.respondWith(
            fetch(request).then((resp) => {
                if (resp.ok) {
                    const clone = resp.clone();
                    caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, clone));
                }
                return resp;
            }).catch(() => caches.match(request).then((cached) => cached || new Response('离线', { status: 503 })))
        );
    }
});
