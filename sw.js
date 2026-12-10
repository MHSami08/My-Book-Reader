const SHELL_CACHE = "mh-reader-shell-v6";
const CONTENT_CACHE = "mh-reader-content-v1";
const MEDIA_CACHE = "mh-reader-media-v1";

const CORE_ASSETS = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./manifest.webmanifest",
    "./icon.svg"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(SHELL_CACHE).then((cache) => cache.addAll(CORE_ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    // শুধু পুরনো shell ক্যাশ মুছবে, ইউজারের সেভ করা ছবি ও অধ্যায় (CONTENT/MEDIA) নিরাপদ থাকবে
    const keepCaches = [SHELL_CACHE, CONTENT_CACHE, MEDIA_CACHE];
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => !keepCaches.includes(k)).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

// Helper: ক্যাশ-ফার্স্ট + ব্যাকগ্রাউন্ড রিভ্যালিডেশন (Stale-While-Revalidate)
async function staleWhileRevalidate(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request, { ignoreSearch: false });

    const networkPromise = fetch(request)
        .then((res) => {
            if (res && (res.ok || res.type === "opaque")) {
                cache.put(request, res.clone());
            }
            return res;
        })
        .catch(() => null);

    // আগে ক্যাশ থাকলে সাথে সাথেই দেখাবে (অফলাইন/ধীর নেটে শূন্য অপেক্ষা)
    if (cached) return cached;

    const netRes = await networkPromise;
    if (netRes) return netRes;

    if (request.mode === "navigate") {
        return cache.match("./index.html") || caches.match("./index.html");
    }
    return new Response("Offline", { status: 503, statusText: "Offline" });
}

// Helper: স্ট্রিক্ট ক্যাশ-ফার্স্ট (ছবি ও ফন্টের জন্য)
async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;

    try {
        const res = await fetch(request);
        if (res && (res.ok || res.type === "opaque")) {
            const cleanUrl = request.url.split("?")[0];
            cache.put(cleanUrl, res.clone());
        }
        return res;
    } catch (e) {
        return new Response("", { status: 503, statusText: "Offline" });
    }
}

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;
    const url = new URL(event.request.url);

    // ০. অ্যাপ আইকনগুলো SHELL_CACHE-এ থাকবে যাতে আইকন বদলালে সহজেই আপডেট হয়
    if (/\/icon(-192|-512)?\.(svg|png)$/i.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(event.request, SHELL_CACHE));
        return;
    }

    // ১. ছবি ও গুগল ফন্ট: স্ট্রিক্ট Cache-First
    const isImage = event.request.destination === "image" || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(url.pathname);
    const isFont = event.request.destination === "font" || url.hostname.includes("fonts.g");
    if (isImage || isFont) {
        event.respondWith(cacheFirst(event.request, MEDIA_CACHE));
        return;
    }

    // ২. চ্যাপ্টার JSON: Cache-First + ব্যাকগ্রাউন্ডে আপডেট চেক
    if (url.pathname.endsWith(".json")) {
        event.respondWith(staleWhileRevalidate(event.request, CONTENT_CACHE));
        return;
    }

    // ৩. অ্যাপ শেল (HTML, CSS, JS): সাথে সাথে ক্যাশ থেকে ওপেন হবে, অনলাইনে থাকলে চুপিচুপি আপডেট হবে
    event.respondWith(staleWhileRevalidate(event.request, SHELL_CACHE));
});
