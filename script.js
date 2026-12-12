/* ===== ভলিউম ও অধ্যায়ের তালিকা (নতুন ভলিউম/অধ্যায় এখানে যুক্ত করো) ===== */
const library = {
    "vol9": {
        title: "ভলিউম ৯",
        subtitle: "নির্বাচিত অধ্যায়সমূহ",
        cover: "images/vol9/cover.jpg",
        contentBase: "content/vol9/",
        imageBase: "images/vol9/",
        chapters: [
            { id: "chapter-3", label: "অধ্যায় ৩", file: "vol9-chapter-3-with-speakers.json" },
            { id: "chapter-4", label: "অধ্যায় ৪", file: "vol9-chapter-4-with-speakers.json" }
        ]
    },
    "vol10": {
        title: "ভলিউম ১০",
        subtitle: "সম্পূর্ণ ভলিউম",
        cover: "images/vol10/cover.jpg",
        contentBase: "content/vol10/",
        imageBase: "images/vol10/",
        chapters: [
            { id: "prologue", label: "প্রস্তাবনা", file: "vol10-prologue.json" },
            { id: "chapter-1", label: "অধ্যায় ১", file: "vol10-chapter-1-with-speakers.json" },
            { id: "chapter-2", label: "অধ্যায় ২", file: "vol10-chapter-2-with-speakers.json" },
            { id: "chapter-3", label: "অধ্যায় ৩", file: "vol10-chapter-3-with-speakers.json" },
            { id: "chapter-4", label: "অধ্যায় ৪", file: "vol10-chapter-4-with-speakers.json" }
        ]
    }
};

const DEFAULT_VOLUME = "vol10";

let currentVolumeId = DEFAULT_VOLUME;
let currentChapterId = "prologue";
let currentSize = 17;
let loadRequestId = 0;
let readMode = "scroll"; // "scroll" | "page"
let currentPage = 1;
let totalPages = 1;
let touchStartX = 0;
let touchStartY = 0;
let lastRenderedTotalPages = 0;

/* ===== পড়ে শোনান (TTS) স্টেট ===== */
let ttsQueue = [];
let ttsIndex = 0;
let ttsPlaying = false;
let ttsPaused = false;
let ttsToken = 0;
let ttsRate = 1;
let ttsVoiceName = "";
let ttsAutoNext = true;
let ttsAutoContinue = false;
let ttsActiveEl = null;
let ttsVoices = [];
let ttsQueueKey = "";
let ttsVoicesBound = false;
let ttsNoVoiceWarned = false;

function toBanglaDigit(num) {
    const bn = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
    return String(num).replace(/\d/g, d => bn[d]);
}

function getVolume(volumeId) {
    return library[volumeId] || library[DEFAULT_VOLUME];
}

function getChapterObj(volumeId, chapterId) {
    const vol = getVolume(volumeId);
    return vol.chapters.find(c => c.id === chapterId) || vol.chapters[0];
}

function resolveImageSrc(rawSrc, volumeId) {
    if (!rawSrc) return "";
    if (/^(https?:|data:|\/)/i.test(rawSrc)) return rawSrc;
    const vol = getVolume(volumeId);
    if (rawSrc.startsWith(vol.imageBase)) return rawSrc;
    const cleaned = rawSrc.replace(/^images\//i, "");
    return vol.imageBase + cleaned;
}

/* ===== প্রোগ্রেস সেভ ও রিস্টোর (ভলিউম + অধ্যায় অনুযায়ী) ===== */
function getProgressKey(volumeId, chapterId) {
    return `reader_progress_${volumeId}_${chapterId}`;
}

function saveProgress(data) {
    try {
        localStorage.setItem("reader_last_volume", currentVolumeId);
        localStorage.setItem(`reader_last_chapter_${currentVolumeId}`, currentChapterId);
        localStorage.setItem(getProgressKey(currentVolumeId, currentChapterId), JSON.stringify({
            ...data,
            updatedAt: Date.now()
        }));
    } catch (e) {}
}

function getSavedProgress(volumeId, chapterId) {
    try {
        return JSON.parse(localStorage.getItem(getProgressKey(volumeId, chapterId)) || "null");
    } catch (e) {
        return null;
    }
}

/* ===== মেনু (ভলিউম ও অধ্যায় ড্রপডাউন) ===== */
function getFlatChapters() {
    const list = [];
    Object.keys(library).forEach(volId => {
        const vol = library[volId];
        vol.chapters.forEach(ch => {
            list.push({ volId, chId: ch.id, volTitle: vol.title, chLabel: ch.label });
        });
    });
    return list;
}

function toggleChapterPopover(forceState) {
    const pop = document.getElementById("chapterPopover");
    const trigger = document.getElementById("chapterMenuTrigger");
    if (!pop) return;
    if (forceState !== false) toggleMobileSheet(false);

    const open = typeof forceState === "boolean"
        ? pop.classList.toggle("open", forceState)
        : pop.classList.toggle("open");

    pop.setAttribute("aria-hidden", open ? "false" : "true");
    if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
    const mobileTrigger = document.getElementById("mobileChapterBtn");
    if (mobileTrigger) mobileTrigger.setAttribute("aria-expanded", open ? "true" : "false");

    if (open) {
        const active = pop.querySelector(".cp-item.active") || pop.querySelector(".cp-item");
        if (active) setTimeout(() => active.focus({ preventScroll: true }), 60);
    } else if (pop.contains(document.activeElement)) {
        const mobileBar = document.getElementById("mobileBar");
        const mobileVisible = mobileBar && window.getComputedStyle(mobileBar).display !== "none";
        const target = mobileVisible
            ? document.getElementById("mobileChapterBtn")
            : document.getElementById("chapterMenuTrigger");
        if (target) target.focus({ preventScroll: true });
    }
}

function formatShortChapterLabel(volId, chId) {
    const vol = getVolume(volId);
    const ch = getChapterObj(volId, chId);
    return `${vol.title} · ${ch.label}`;
}

function populateUnifiedNav(selectedVolId, selectedChId) {
    const pop = document.getElementById("chapterPopover");
    const triggerText = document.getElementById("chapterTriggerText");
    if (!pop) return;

    pop.innerHTML = "";
    Object.keys(library).forEach(volId => {
        const vol = library[volId];
        const title = document.createElement("div");
        title.className = "cp-group-title";
        title.textContent = vol.title;
        pop.appendChild(title);

        vol.chapters.forEach(ch => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "cp-item";
            btn.textContent = ch.label;
            if (volId === selectedVolId && ch.id === selectedChId) {
                btn.classList.add("active");
                btn.setAttribute("aria-current", "true");
                if (triggerText) triggerText.textContent = formatShortChapterLabel(volId, ch.id);
            }
            btn.addEventListener("click", () => {
                toggleChapterPopover(false);
                currentVolumeId = volId;
                currentChapterId = ch.id;
                populateUnifiedNav(volId, ch.id);
                selectChapter(volId, ch.id);
            });
            pop.appendChild(btn);
        });
    });

    updateChapterNav();
}

function updateChapterNav() {
    const flat = getFlatChapters();
    const idx = flat.findIndex(item => item.volId === currentVolumeId && item.chId === currentChapterId);
    const prevBtn = document.getElementById("prevChapter");
    const nextBtn = document.getElementById("nextChapter");
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= flat.length - 1;

    const mobilePrev = document.getElementById("mobilePrevChapter");
    const mobileNext = document.getElementById("mobileNextChapter");
    if (mobilePrev) mobilePrev.disabled = idx <= 0;
    if (mobileNext) mobileNext.disabled = idx < 0 || idx >= flat.length - 1;

    const mobileText = document.getElementById("mobileChapterText");
    if (mobileText) {
        mobileText.textContent = formatShortChapterLabel(currentVolumeId, currentChapterId);
    }
}

/* ===== কনটেন্ট রেন্ডারিং ===== */
function createParagraphElement(p, volumeId) {
    if (p.type === "chapter") {
        const headerWrap = document.createElement("div");
        headerWrap.className = "chapter-heading-block";
        headerWrap.innerHTML = '<h2 class="chapter-main-title">' + (p.title || p.chapter) + '</h2>' +
            '<div class="chapter-divider"></div>' +
            (p.subtitle ? '<div class="chapter-sub-title">' + p.subtitle + '</div>' : "");
        return headerWrap;
    }

    if (p.type === "image") {
        const figure = document.createElement("figure");
        figure.className = "page-illustration";

        const img = document.createElement("img");
        img.src = resolveImageSrc(p.src, volumeId);
        img.loading = "lazy";
        img.alt = p.caption || "নভেল ইলাস্ট্রেশন";
        img.tabIndex = 0;
        img.setAttribute("role", "button");
        img.setAttribute("aria-label", (p.caption || "ইলাস্ট্রেশন") + " — বড় করে দেখুন");
        img.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openLightbox(img.src, p.caption || "");
            }
        });
        img.addEventListener("load", () => {
            if (readMode === "page") recalculatePages(false);
        });
        img.addEventListener("click", (e) => {
            e.stopPropagation();
            openLightbox(img.src, p.caption || "");
        });
                img.addEventListener("error", () => {
            if (figure.querySelector(".img-offline-fallback")) return;
            img.style.display = "none";
            const fb = document.createElement("div");
            fb.className = "img-offline-fallback";
            fb.innerHTML = `
                <span>ইলাস্ট্রেশনটি লোড করা যায়নি</span>
                <button type="button" class="img-retry-btn">আবার চেষ্টা করুন</button>
            `;
            fb.querySelector(".img-retry-btn").addEventListener("click", (e) => {
                e.stopPropagation();
                fb.remove();
                img.style.display = "";
                img.src = resolveImageSrc(p.src, volumeId) + "?retry=" + Date.now();
            });
            figure.prepend(fb);
        });
        figure.appendChild(img);

        if (p.caption) {
            const cap = document.createElement("figcaption");
            cap.textContent = p.caption;
            figure.appendChild(cap);
        }
        return figure;
    }

    const el = document.createElement("p");
    if (p.type === "dialogue") el.className = "dialogue";
    else if (p.type === "thought") el.className = "thought";

    if (p.speaker) {
        el.dataset.speaker = p.speaker.trim();
        const name = document.createElement("span");
        name.className = "speaker";
        name.textContent = p.speaker;
        el.appendChild(name);
        el.appendChild(document.createTextNode(p.text));
    } else {
        el.textContent = p.text;
    }
    return el;
}

function showReaderSkeleton(reader) {
    const lines = Array.from({ length: 9 }, (_, i) => {
        const classes = ["sk-line"];
        if (i === 0 || i === 4 || i === 7) classes.push("sk-short");
        return `<span class="${classes.join(" ")}"></span>`;
    }).join("");
    reader.innerHTML = `
        <div class="reader-skeleton" aria-hidden="true">
            <span class="sk-title"></span>
            <span class="sk-divider"></span>
            ${lines}
        </div>
        <span class="sr-only" role="status">অধ্যায় লোড হচ্ছে…</span>
    `;
}

function renderReader(paragraphs, volumeId) {
    const reader = document.getElementById("readerPage");
    reader.innerHTML = "";
    let section = null;

    paragraphs.forEach(p => {
        if (p.type === "highlight") {
            section = document.createElement("div");
            section.className = "hl-section hl-section-" + (p.style || "cute");
            reader.appendChild(section);
            return;
        }
        if (p.type === "highlight-end") {
            section = null;
            return;
        }
        (section || reader).appendChild(createParagraphElement(p, volumeId));
    });
    // চ্যাপ্টার শেষে "পরের অধ্যায়" কার্ড
    const vol = getVolume(volumeId);
    const idx = vol.chapters.findIndex(c => c.id === currentChapterId);
    const endNav = document.createElement("div");
    endNav.className = "chapter-end-nav";

    if (idx >= 0 && idx < vol.chapters.length - 1) {
        const nextCh = vol.chapters[idx + 1];
        endNav.innerHTML = `<div class="chapter-end-label">এই অধ্যায় সমাপ্ত</div>
            <button type="button" class="next-chapter-btn" onclick="stepChapter(1)">পরের অধ্যায়: ${nextCh.label} →</button>`;
    } else {
        endNav.innerHTML = `<div class="chapter-end-label">${vol.title} এখানেই সমাপ্ত</div>`;
    }
    reader.appendChild(endNav);
}

/* ===== বাম দিকের ভার্টিক্যাল প্রোগ্রেস বার ও স্ট্যাটাস আপডেট ===== */
function jumpToEstimatedPage(pageNum) {
    if (readMode === "page") {
        goToPage(pageNum);
    } else {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const targetY = Math.min(maxScroll, (pageNum - 1) * window.innerHeight);
        window.scrollTo({ top: targetY, behavior: "smooth" });
    }
}

function renderVerticalProgress(total) {
    const track = document.getElementById("vpTrack");
    const tooltip = document.getElementById("vpTooltip");
    if (!track || total === lastRenderedTotalPages) return;

    lastRenderedTotalPages = total;
    track.innerHTML = "";

    for (let i = 1; i <= total; i++) {
        const seg = document.createElement("div");
        seg.className = "vp-segment";
        seg.dataset.page = i;

        seg.addEventListener("mouseenter", (e) => {
            if (!tooltip) return;
            const rect = e.currentTarget.getBoundingClientRect();
            tooltip.textContent = `পৃষ্ঠা ${toBanglaDigit(i)}`;
            tooltip.style.top = (rect.top + rect.height / 2) + "px";
            tooltip.classList.add("visible");
        });

        seg.addEventListener("click", (e) => {
            e.stopPropagation();
            jumpToEstimatedPage(i);
        });

        track.appendChild(seg);
    }

    track.onmouseleave = () => {
        if (tooltip) tooltip.classList.remove("visible");
    };
}

function updateVerticalProgress(current, total) {
    renderVerticalProgress(total);
    const segments = document.querySelectorAll("#vpTrack .vp-segment");
    segments.forEach((seg, idx) => {
        const page = idx + 1;
        seg.classList.toggle("is-read", page < current);
        seg.classList.toggle("is-active", page === current);
    });
}

function updateStatusUI(current, total, percent) {
    const pageEl = document.getElementById("pageIndicator");
    const percentEl = document.getElementById("percentIndicator");
    const prevBtn = document.getElementById("prevPageBtn");
    const nextBtn = document.getElementById("nextPageBtn");

    updateVerticalProgress(current, total);

    if (pageEl) pageEl.textContent = `পৃষ্ঠা ${toBanglaDigit(current)} / ${toBanglaDigit(total)}`;
    if (percentEl) percentEl.textContent = `${toBanglaDigit(percent)}%`;
    if (prevBtn) prevBtn.disabled = current <= 1;
    if (nextBtn) nextBtn.disabled = current >= total;

    const mobileMeta = document.getElementById("mobileChapterMeta");
    if (mobileMeta) {
        const isPageMode = document.body.classList.contains("page-mode");
        mobileMeta.textContent = isPageMode
            ? `পৃষ্ঠা ${toBanglaDigit(current)}/${toBanglaDigit(total)} · ${toBanglaDigit(percent)}%`
            : `${toBanglaDigit(percent)}% পড়া হয়েছে`;
    }

    const fill = document.getElementById("readProgressFill");
    if (fill) {
        const clamped = Math.max(0, Math.min(100, percent));
        fill.style.width = clamped + "%";
    }
}

/* ===== পেজ মোড ও স্ক্রল মোড ===== */
function syncViewportWidth() {
    const vp = document.getElementById("pageViewport");
    if (!vp) return 820;
    // clientWidth পূর্ণসংখ্যায় রাউন্ড হয়, ফলে প্রতি পৃষ্ঠায় সামান্য ভুল জমে
    // শেষের দিকের পৃষ্ঠায় ডানে ফাঁক বেড়ে যায়। তাই দশমিকসহ সঠিক প্রস্থ নেওয়া হচ্ছে।
    let w = vp.clientWidth || window.innerWidth;
    try {
        const cs = getComputedStyle(vp);
        const exact = vp.getBoundingClientRect().width
            - (parseFloat(cs.borderLeftWidth) || 0)
            - (parseFloat(cs.borderRightWidth) || 0);
        if (exact > 0) w = exact;
    } catch (e) {}
    document.documentElement.style.setProperty("--vp-width", w + "px");
    return w;
}

function recalculatePages(snap = true) {
    if (readMode !== "page") return;
    const vpWidth = syncViewportWidth();
    const reader = document.getElementById("readerPage");
    if (!reader) return;

    totalPages = Math.max(1, Math.ceil(reader.scrollWidth / vpWidth));
    if (currentPage > totalPages) currentPage = totalPages;
    if (snap) goToPage(currentPage, false);
    else {
        const percent = Math.round((currentPage / totalPages) * 100);
        updateStatusUI(currentPage, totalPages, percent);
    }
}

function goToPage(pageNum, shouldSave = true) {
    if (readMode !== "page") return;
    const vpWidth = syncViewportWidth();
    const reader = document.getElementById("readerPage");

    totalPages = Math.max(1, Math.ceil(reader.scrollWidth / vpWidth));
    currentPage = Math.min(Math.max(1, pageNum), totalPages);

    const offset = (currentPage - 1) * vpWidth;
    reader.style.transform = `translateX(-${offset}px)`;

    const percent = Math.round((currentPage / totalPages) * 100);
    updateStatusUI(currentPage, totalPages, percent);
    if (shouldSave) saveProgress({ mode: "page", page: currentPage, percent });
}

function stepPage(delta) {
    if (readMode !== "page") return;
    goToPage(currentPage + delta);
}

function updateScrollProgress(shouldSave = true) {
    if (readMode !== "scroll") return;
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const percent = docHeight > 0 ? Math.min(100, Math.round((scrollTop / docHeight) * 100)) : 0;

    const estTotal = Math.max(1, Math.ceil(document.documentElement.scrollHeight / window.innerHeight));
    const estCurrent = Math.min(estTotal, Math.floor(scrollTop / window.innerHeight) + 1);

    updateStatusUI(estCurrent, estTotal, percent);
    if (shouldSave) {
        saveProgress({
            mode: "scroll",
            scrollY: scrollTop,
            percent,
            paragraphIndex: getVisibleParagraphIndex()
        });
    }
}

function applyReadMode(mode, restore = false) {
    readMode = mode;
    try { localStorage.setItem("reader_read_mode", mode); } catch (e) {}

    const isPage = mode === "page";
    document.body.classList.toggle("page-mode", isPage);

    const modeBtn = document.getElementById("modeButton");
    if (modeBtn) {
        modeBtn.classList.toggle("active", isPage);
        modeBtn.title = isPage ? "স্ক্রল মোড চালু করুন (M)" : "পেজ মোড চালু করুন (M)";
    }

    const mobileModeBtn = document.getElementById("mobileModeBtn");
    if (mobileModeBtn) mobileModeBtn.classList.toggle("active", isPage);
    syncMobileSheetLabels();

    const reader = document.getElementById("readerPage");
    if (isPage) {
        window.scrollTo({ top: 0, behavior: "instant" });
        requestAnimationFrame(() => {
            if (restore) restoreChapterProgress();
            else goToPage(currentPage);
        });
        maybeShowPageHint();
    } else {
        if (reader) reader.style.transform = "none";
        if (restore) restoreChapterProgress();
        else updateScrollProgress();
    }
}

function toggleReadMode() {
    const saved = getSavedProgress(currentVolumeId, currentChapterId);
    const nextMode = readMode === "page" ? "scroll" : "page";
    applyReadMode(nextMode, false);

    if (saved && typeof saved.percent === "number") {
        if (nextMode === "page") {
            const targetPage = Math.max(1, Math.round((saved.percent / 100) * totalPages));
            goToPage(targetPage);
        } else {
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            window.scrollTo({ top: (saved.percent / 100) * docHeight, behavior: "instant" });
            updateScrollProgress();
        }
    }
}

// ব্রাউজারের নিজস্ব স্ক্রল রিসেট বন্ধ রাখা
if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
}

function getVisibleParagraphIndex() {
    const items = Array.from(document.querySelectorAll("#readerPage > p, #readerPage .hl-section > p, #readerPage figure"));
    const idx = items.findIndex(el => el.getBoundingClientRect().bottom > 40);
    return idx >= 0 ? idx : 0;
}

function restoreChapterProgress() {
    const saved = getSavedProgress(currentVolumeId, currentChapterId);
    if (!saved) {
        if (readMode === "page") goToPage(1, false);
        else {
            window.scrollTo({ top: 0, behavior: "instant" });
            updateScrollProgress(false);
        }
        return;
    }

    const doRestore = () => {
        if (readMode === "page") {
            const target = saved.page || Math.max(1, Math.round(((saved.percent || 0) / 100) * totalPages));
            goToPage(target, false);
        } else {
            const items = Array.from(document.querySelectorAll("#readerPage > p, #readerPage .hl-section > p, #readerPage figure"));
            if (typeof saved.paragraphIndex === "number" && items[saved.paragraphIndex]) {
                const top = items[saved.paragraphIndex].getBoundingClientRect().top + window.scrollY - 24;
                window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
            } else if (typeof saved.scrollY === "number") {
                window.scrollTo({ top: saved.scrollY, behavior: "instant" });
            }
            updateScrollProgress(false);
        }
    };

    // ফন্ট লোড হওয়া পর্যন্ত অপেক্ষা করে নিখুঁত জায়গায় রিস্টোর করা
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => requestAnimationFrame(doRestore));
    } else {
        requestAnimationFrame(doRestore);
    }
}

/* ===== ভলিউম ও অধ্যায় লোডিং ===== */
async function loadChapterData(volumeId, chapterId) {
    const vol = getVolume(volumeId);
    const ch = getChapterObj(volumeId, chapterId);
    const filePath = vol.contentBase + ch.file;

    const response = await fetch(filePath);
    if (!response.ok) {
        const err = new Error("HTTP " + response.status);
        err.status = response.status;
        throw err;
    }
    const paragraphs = await response.json();
    if (!Array.isArray(paragraphs)) throw new Error("Invalid chapter data");
    return paragraphs;
}

async function selectChapter(volumeId, chapterId) {
    currentVolumeId = volumeId;
    currentChapterId = chapterId;
    lastRenderedTotalPages = 0;

    if (!ttsAutoContinue) closeTTSPlayer({ quiet: true });

    const vol = getVolume(volumeId);
    const ch = getChapterObj(volumeId, chapterId);
    document.title = `${vol.title} — ${ch.label}`;

    const reader = document.getElementById("readerPage");
    const requestId = ++loadRequestId;
    reader.setAttribute("aria-busy", "true");
    reader.removeAttribute("role");
    reader.style.transform = "none";
    showReaderSkeleton(reader);

    try {
        const paragraphs = await loadChapterData(volumeId, chapterId);
        if (requestId !== loadRequestId) return;

        renderReader(paragraphs, volumeId);
        precacheChapterAssets(paragraphs, volumeId);
        reader.removeAttribute("aria-busy");
        currentPage = 1;

        const url = new URL(window.location.href);
        url.searchParams.set("vol", volumeId);
        url.searchParams.set("chapter", chapterId);
        window.history.replaceState({}, "", url);

        try {
            localStorage.setItem("reader_last_volume", volumeId);
            localStorage.setItem(`reader_last_chapter_${volumeId}`, chapterId);
        } catch (e) {}

        applyReadMode(readMode, true);
    } catch (error) {
        if (requestId !== loadRequestId) return;
        console.error("Unable to load the selected chapter.", error);
        reader.removeAttribute("aria-busy");
        reader.setAttribute("role", "alert");

        const isOffline = !navigator.onLine || !error.status;
        const isNotFound = error.status === 404;

        let title = "অধ্যায়টি লোড করা যায়নি";
        let desc = "একটু পর আবার চেষ্টা করুন।";

        if (isOffline) {
            title = "আপনি বর্তমানে অফলাইনে আছেন";
            desc = "এই অধ্যায়টি এখনো অফলাইনের জন্য সেভ করা হয়নি। ইন্টারনেট চালু করে একবার খুললে পরে অফলাইনেও পড়তে পারবেন।";
        } else if (isNotFound) {
            title = "অধ্যায়টি পাওয়া যায়নি";
            desc = `ফাইলটি সার্ভারে নেই (${vol.contentBase}${ch.file})।`;
        }

        reader.innerHTML = `
            <div class="reader-state-card">
                <div class="reader-state-icon">${isOffline ? "📡" : "⚠️"}</div>
                <div class="reader-state-title">${title}</div>
                <p class="reader-state-desc">${desc}</p>
                <button type="button" class="reader-retry-btn" onclick="selectChapter('${volumeId}', '${chapterId}')">আবার চেষ্টা করুন</button>
            </div>
        `;
    }
}

async function selectVolume(volumeId, preferredChapterId = null) {
    const volId = Object.prototype.hasOwnProperty.call(library, volumeId) ? volumeId : DEFAULT_VOLUME;
    let savedCh = null;
    try { savedCh = localStorage.getItem(`reader_last_chapter_${volId}`); } catch (e) {}

    const chObj = getChapterObj(volId, preferredChapterId || savedCh);
    currentVolumeId = volId;
    currentChapterId = chObj.id;
    populateUnifiedNav(volId, chObj.id);
    await selectChapter(volId, chObj.id);
}

function stepChapter(delta) {
    const flat = getFlatChapters();
    const idx = flat.findIndex(item => item.volId === currentVolumeId && item.chId === currentChapterId);
    const next = flat[idx + delta];
    if (!next) return;
    currentVolumeId = next.volId;
    currentChapterId = next.chId;
    populateUnifiedNav(next.volId, next.chId);
    selectChapter(next.volId, next.chId);
}

document.addEventListener("click", e => {
    if (!e.target.closest(".chapter-nav")
        && !e.target.closest("#chapterPopover")
        && !e.target.closest("#mobileChapterBtn")) {
        toggleChapterPopover(false);
    }
});

window.addEventListener("keydown", e => {
    if (e.key === "Escape") toggleChapterPopover(false);
});

/* ===== ফোকাস, হাইলাইট, ফন্ট ও থিম ===== */
function toggleFocusMode(forceState) {
    const on = typeof forceState === "boolean"
        ? document.body.classList.toggle("focus-mode", forceState)
        : document.body.classList.toggle("focus-mode");

    const btn = document.getElementById("focusButton");
    if (btn) btn.classList.toggle("active", on);

    if (readMode === "page") setTimeout(() => recalculatePages(true), 260);
    syncSettingsLabels();
}

function toggleHighlights() {
    const off = document.body.classList.toggle("no-highlight");
    const button = document.getElementById("highlightButton");
    if (button) {
        button.setAttribute("aria-pressed", off ? "false" : "true");
        button.title = off ? "হাইলাইট চালু করুন" : "হাইলাইট বন্ধ করুন";
    }
    try { localStorage.setItem("highlights", off ? "off" : "on"); } catch (e) {}
    if (readMode === "page") setTimeout(() => recalculatePages(true), 50);
    syncSettingsLabels();
}

function jumpToNextHighlight() {
    if (document.body.classList.contains("no-highlight")) return;
    const sections = Array.from(document.querySelectorAll(".hl-section"));

    if (readMode === "page") {
        const vp = document.getElementById("pageViewport");
        const vpRect = vp.getBoundingClientRect();
        const next = sections.find(el => el.getBoundingClientRect().left > vpRect.left + vpRect.width - 10);
        if (next) {
            const targetPage = Math.floor(next.offsetLeft / vpRect.width) + 1;
            goToPage(targetPage);
        } else {
            alert("এই অধ্যায়ে আর কোনো হাইলাইট নেই।");
        }
        return;
    }

    const next = sections.find(l => l.getBoundingClientRect().top > 24);
    if (next) {
        const top = next.getBoundingClientRect().top + window.scrollY - 16;
        window.scrollTo({ top, behavior: "smooth" });
    } else {
        alert("এই অধ্যায়ে আর কোনো হাইলাইট নেই।");
    }
}

function changeFontSize(delta) {
    currentSize = Math.min(28, Math.max(12, +(currentSize + delta).toFixed(1)));
    document.documentElement.style.setProperty("--font-size", currentSize + "px");
    try { localStorage.setItem("reader_font_size", currentSize); } catch (e) {}
    if (readMode === "page") setTimeout(() => recalculatePages(true), 50);
    syncSettingsLabels();
}

async function toggleFullscreen() {
    try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        else await document.exitFullscreen();
    } catch (error) {
        alert("পূর্ণ স্ক্রিন মোড চালু করা যায়নি। Chrome-এ F11 চাপুন।");
    }
}

function toggleDock() {
    const dock = document.getElementById("dock");
    const collapsed = dock.classList.toggle("collapsed");
    const btn = document.getElementById("dockToggle");
    btn.title = collapsed ? "বার খুলুন" : "বার লুকান";
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
}

/* ===== ইভেন্ট, কিবোর্ড ও টাচ জেস্টার ===== */
document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle("is-fullscreen", on);
    document.body.classList.toggle("focus-mode", on);
    if (readMode === "page") setTimeout(() => recalculatePages(true), 150);
});

window.addEventListener("scroll", () => {
    if (readMode === "scroll") updateScrollProgress(true);
}, { passive: true });

window.addEventListener("resize", () => {
    if (window.innerWidth > 860) toggleMobileSheet(false);
    if (readMode === "page") recalculatePages(true);
});

window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;

    if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
    } else if (e.key === "Escape") {
        toggleFocusMode(false);
    } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleReadMode();
    } else if (readMode === "page") {
        if (e.key === "ArrowRight" || e.key === " ") {
            e.preventDefault();
            stepPage(1);
        } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            stepPage(-1);
        }
    }
});

window.addEventListener("load", async () => {
    const bookStage = document.getElementById("bookStage");

    try {
        if (localStorage.getItem("highlights") === "off") toggleHighlights();
        const savedFont = parseFloat(localStorage.getItem("reader_font_size"));
        if (savedFont >= 12 && savedFont <= 28) {
            currentSize = savedFont;
            document.documentElement.style.setProperty("--font-size", currentSize + "px");
        }
        const savedMode = localStorage.getItem("reader_read_mode");
        if (savedMode === "page" || savedMode === "scroll") readMode = savedMode;
    } catch (e) {}

    bookStage.addEventListener("touchstart", (e) => {
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    bookStage.addEventListener("touchend", (e) => {
        const diffX = e.changedTouches[0].screenX - touchStartX;
        const diffY = e.changedTouches[0].screenY - touchStartY;
        if (readMode === "page" && Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY)) {
            stepPage(diffX < 0 ? 1 : -1);
        }
    }, { passive: true });

    bookStage.addEventListener("click", (e) => {
        if (e.target.closest("button, a, select, input, img, .chapter-end-nav")) return;
        if (readMode !== "page") return;
        const x = e.clientX;
        const w = window.innerWidth;

        if (x < w * 0.25) stepPage(-1);
        else if (x > w * 0.75) stepPage(1);
    });

    const params = new URL(window.location.href).searchParams;
    const reqVol = params.get("vol");
    const reqChapter = params.get("chapter");

    // সরাসরি নির্দিষ্ট অধ্যায়ের লিংক হলে রিডার খুলবে, নাহলে হোম পেজ দেখাবে
    if (reqVol && Object.prototype.hasOwnProperty.call(library, reqVol)) {
        await openReader(reqVol, reqChapter, false);
    } else {
        showHomeView(false);
    }
});

/* ===== ইলাস্ট্রেশন লাইটবক্স ===== */
function openLightbox(src, caption) {
    const lb = document.getElementById("imageLightbox");
    const img = document.getElementById("lightboxImg");
    const cap = document.getElementById("lightboxCaption");
    if (!lb || !img) return;

    img.src = src;
    img.classList.remove("zoomed");
    cap.textContent = caption || "";
    rememberDialogFocus();
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
    const closeBtn = lb.querySelector(".lightbox-close");
    if (closeBtn) setTimeout(() => closeBtn.focus({ preventScroll: true }), 60);
}

function closeLightbox() {
    const lb = document.getElementById("imageLightbox");
    if (!lb || !lb.classList.contains("open")) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    restoreDialogFocus();
}

document.addEventListener("click", (e) => {
    if (e.target.id === "imageLightbox") closeLightbox();
    if (e.target.id === "lightboxImg") e.target.classList.toggle("zoomed");
    if (e.target.id === "bookmarkModal") toggleBookmarkModal(false);
});

/* ===== চ্যাপ্টার বুকমার্ক ===== */
function getBookmarks() {
    try { return JSON.parse(localStorage.getItem("reader_bookmarks") || "[]"); }
    catch (e) { return []; }
}

function saveBookmarks(list) {
    try { localStorage.setItem("reader_bookmarks", JSON.stringify(list)); } catch (e) {}
}

function toggleBookmarkModal(forceState) {
    const modal = document.getElementById("bookmarkModal");
    if (!modal) return;
    const wasOpen = modal.classList.contains("open");
    const open = typeof forceState === "boolean"
        ? modal.classList.toggle("open", forceState)
        : modal.classList.toggle("open");
    modal.setAttribute("aria-hidden", open ? "false" : "true");

    if (open) {
        toggleMobileSheet(false);
        toggleChapterPopover(false);
        rememberDialogFocus();
        renderBookmarks();
        const addBtn = modal.querySelector(".bm-add-btn");
        if (addBtn) addBtn.hidden = document.body.classList.contains("view-home");
        const closeBtn = modal.querySelector(".bm-close");
        if (closeBtn) setTimeout(() => closeBtn.focus({ preventScroll: true }), 80);
    } else if (wasOpen) {
        restoreDialogFocus();
    }
}

function addCurrentBookmark() {
    const vol = getVolume(currentVolumeId);
    const ch = getChapterObj(currentVolumeId, currentChapterId);
    const list = getBookmarks();

    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = docHeight > 0 ? Math.min(100, Math.round((window.scrollY / docHeight) * 100)) : 0;
    const pagePercent = Math.round((currentPage / totalPages) * 100);

    const item = {
        id: Date.now(),
        volumeId: currentVolumeId,
        volumeTitle: vol.title,
        chapterId: currentChapterId,
        chapterLabel: ch.label,
        mode: readMode,
        page: currentPage,
        scrollY: window.scrollY,
        percent: readMode === "page" ? pagePercent : scrollPercent
    };

    list.unshift(item);
    saveBookmarks(list);
    renderBookmarks();
}

function deleteBookmark(id) {
    if (!confirm("এই বুকমার্কটি মুছে ফেলতে চান?")) return;
    const list = getBookmarks().filter(b => b.id !== id);
    saveBookmarks(list);
    renderBookmarks();
}

async function jumpToBookmark(id) {
    const bm = getBookmarks().find(b => b.id === id);
    if (!bm) return;
    toggleBookmarkModal(false);

    if (document.body.classList.contains("view-home")) {
        document.body.classList.remove("view-home");
    }
    
    if (bm.volumeId !== currentVolumeId) {
        await selectVolume(bm.volumeId, bm.chapterId);
    } else if (bm.chapterId !== currentChapterId) {
        currentVolumeId = bm.volumeId;
        currentChapterId = bm.chapterId;
        populateUnifiedNav(bm.volumeId, bm.chapterId);
        await selectChapter(bm.volumeId, bm.chapterId);
    }

    setTimeout(() => {
        if (readMode === "page") {
            const target = bm.mode === "page"
                ? bm.page
                : Math.max(1, Math.round((bm.percent / 100) * totalPages));
            goToPage(target);
        } else {
            const targetY = bm.mode === "scroll"
                ? bm.scrollY
                : (bm.percent / 100) * (document.documentElement.scrollHeight - window.innerHeight);
            window.scrollTo({ top: targetY, behavior: "smooth" });
        }
    }, 120);
}

function renderBookmarks() {
    const ul = document.getElementById("bookmarkList");
    if (!ul) return;
    const list = getBookmarks();

    if (!list.length) {
        ul.innerHTML = '<li class="bm-empty">এখনো কোনো বুকমার্ক যোগ করা হয়নি।</li>';
        return;
    }

    ul.innerHTML = list.map(bm => `
        <li class="bm-item">
            <button type="button" class="bm-item-info" onclick="jumpToBookmark(${bm.id})">
                <strong>${bm.volumeTitle} — ${bm.chapterLabel}</strong>
                <span>${bm.mode === "page" ? "পৃষ্ঠা " + toBanglaDigit(bm.page) : "অধ্যায়ের " + toBanglaDigit(bm.percent) + "% অবস্থান"}</span>
            </button>
            <button type="button" class="bm-del-btn" onclick="deleteBookmark(${bm.id})" title="মুছুন" aria-label="বুকমার্কটি মুছুন">✕</button>
        </li>
    `).join("");
}

// B চাপলে বুকমার্ক খোলা এবং Esc চাপলে লাইটবক্স/বুকমার্ক বন্ধ করা
window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        toggleBookmarkModal();
    } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        handleTTSShortcut();
    } else if (e.key === "Escape") {
        closeLightbox();
        toggleBookmarkModal(false);
        toggleMobileSheet(false);
        toggleChapterPopover(false);
        closeTTSPlayer();
    }
});

/* ===== সেটিংস ড্রয়ার, ৪টি থিম, ফন্ট, লাইন-হাইট ও অ্যানিমেশন ===== */
const FONT_MAP = {
    hind: "'Anek Bangla', sans-serif",
    serif: "'Noto Serif Bengali', serif",
    tiro: "'Tiro Bangla', serif"
};

const THEME_META_COLOR = {
    dark: "#0d0f14",
    amoled: "#000000",
    sepia: "#e4d8c3",
    light: "#e9ecf1"
};

let dialogReturnFocus = null;

function rememberDialogFocus() {
    if (document.activeElement && typeof document.activeElement.focus === "function") {
        dialogReturnFocus = document.activeElement;
    }
}

function restoreDialogFocus() {
    const el = dialogReturnFocus;
    dialogReturnFocus = null;
    if (el && typeof el.focus === "function") el.focus({ preventScroll: true });
}

function toggleMobileSheet(forceState) {
    const sheet = document.getElementById("mobileSheet");
    const backdrop = document.getElementById("mobileSheetBackdrop");
    const btn = document.getElementById("mobileMoreBtn");
    if (!sheet || !backdrop) return;

    const wasOpen = sheet.classList.contains("open");
    const open = typeof forceState === "boolean"
        ? sheet.classList.toggle("open", forceState)
        : sheet.classList.toggle("open");

    backdrop.classList.toggle("open", open);
    sheet.setAttribute("aria-hidden", open ? "false" : "true");
    backdrop.setAttribute("aria-hidden", open ? "false" : "true");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.classList.toggle("mobile-sheet-open", open);

    if (open) {
        toggleChapterPopover(false);
        syncMobileSheetLabels();
        setTimeout(() => {
            const target = sheet.querySelector(".sheet-action");
            if (target) target.focus({ preventScroll: true });
        }, 80);
    } else if (wasOpen && btn) {
        btn.focus({ preventScroll: true });
    }
}

function syncMobileSheetLabels() {
    const mode = document.getElementById("mobileModeLabel");
    if (mode) mode.textContent = readMode === "page" ? "পেজ" : "স্ক্রল";

    const hl = document.getElementById("mobileHighlightLabel");
    if (hl) hl.textContent = document.body.classList.contains("no-highlight") ? "বন্ধ" : "চালু";
}

function toggleSettingsDrawer(forceState) {
    const drawer = document.getElementById("settingsDrawer");
    const backdrop = document.getElementById("settingsBackdrop");
    const btn = document.getElementById("settingsButton");
    if (!drawer || !backdrop) return;

    const wasOpen = drawer.classList.contains("open");
    const open = typeof forceState === "boolean"
        ? drawer.classList.toggle("open", forceState)
        : drawer.classList.toggle("open");

    backdrop.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    backdrop.setAttribute("aria-hidden", open ? "false" : "true");
    if (btn) btn.classList.toggle("active", open);

    if (open) {
        toggleMobileSheet(false);
        toggleChapterPopover(false);
        rememberDialogFocus();
        loadTTSVoices();
        syncTTSSettingsUI();
        const closeBtn = drawer.querySelector(".drawer-close");
        if (closeBtn) setTimeout(() => closeBtn.focus({ preventScroll: true }), 80);
    } else if (wasOpen) {
        restoreDialogFocus();
    }
}

function setTheme(themeName) {
    const valid = ["dark", "amoled", "sepia", "light"].includes(themeName) ? themeName : "dark";
    document.body.classList.remove("theme-amoled", "theme-sepia", "theme-light", "light-mode");
    if (valid !== "dark") document.body.classList.add("theme-" + valid);

    document.querySelectorAll(".theme-chip").forEach(chip => {
        chip.classList.toggle("active", chip.dataset.theme === valid);
    });

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_META_COLOR[valid]);

    try { localStorage.setItem("reader_theme", valid); } catch (e) {}
}

function setFontFamily(fontKey) {
    const key = FONT_MAP[fontKey] ? fontKey : "hind";
    document.documentElement.style.setProperty("--font-family", FONT_MAP[key]);
    document.querySelectorAll("[data-font]").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.font === key);
    });
    try { localStorage.setItem("reader_font_family", key); } catch (e) {}
    if (readMode === "page") setTimeout(() => recalculatePages(true), 60);
}

function setLineHeight(val) {
    const num = parseFloat(val) || 1.9;
    document.documentElement.style.setProperty("--line-height", String(num));
    document.querySelectorAll("[data-lh]").forEach(btn => {
        btn.classList.toggle("active", parseFloat(btn.dataset.lh) === num);
    });
    try { localStorage.setItem("reader_line_height", String(num)); } catch (e) {}
    if (readMode === "page") setTimeout(() => recalculatePages(true), 60);
}

function toggleAnimations(forceOff) {
    const off = typeof forceOff === "boolean"
        ? document.body.classList.toggle("no-anim", forceOff)
        : document.body.classList.toggle("no-anim");
    const label = document.getElementById("animStateText");
    if (label) label.textContent = off ? "বন্ধ" : "স্বাভাবিক";
    try { localStorage.setItem("reader_anim", off ? "off" : "on"); } catch (e) {}
}

function syncSettingsLabels() {
    const fsLabel = document.getElementById("fontSizeValue");
    if (fsLabel) fsLabel.textContent = `${toBanglaDigit(currentSize)} পিক্সেল`;

    const hlLabel = document.getElementById("highlightStateText");
    if (hlLabel) hlLabel.textContent = document.body.classList.contains("no-highlight") ? "বন্ধ" : "চালু";

    const focusLabel = document.getElementById("focusStateText");
    if (focusLabel) focusLabel.textContent = document.body.classList.contains("focus-mode") ? "চালু" : "বন্ধ";

    syncMobileSheetLabels();
}

// S চাপলে সেটিংস ড্রয়ার খোলা এবং Esc চাপলে বন্ধ করা
window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        toggleSettingsDrawer();
    } else if (e.key === "Escape") {
        toggleSettingsDrawer(false);
    }
});

// পেজ লোড হলে সেটিংস রিস্টোর করা
window.addEventListener("load", () => {
    try {
        setTheme(localStorage.getItem("reader_theme") || "dark");
        setFontFamily(localStorage.getItem("reader_font_family") || "hind");
        setLineHeight(localStorage.getItem("reader_line_height") || 1.9);
        if (localStorage.getItem("reader_anim") === "off") toggleAnimations(true);
    } catch (e) {}
    syncSettingsLabels();
});

function flushProgressNow() {
    if (readMode === "page") {
        const percent = Math.round((currentPage / totalPages) * 100);
        saveProgress({ mode: "page", page: currentPage, percent });
    } else {
        updateScrollProgress(true);
    }
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushProgressNow();
});
window.addEventListener("pagehide", flushProgressNow);

/* ===== অনলাইন / অফলাইন স্ট্যাটাস টোস্ট ===== */
let toastTimer = null;

function showNetToast(message) {
    let toast = document.getElementById("netToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "netToast";
        toast.className = "net-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

window.addEventListener("offline", () => {
    showNetToast("অফলাইন মোড — আগে খোলা অধ্যায়গুলো পড়া যাবে");
});

window.addEventListener("online", () => {
    showNetToast("ইন্টারনেট সংযোগ ফিরে এসেছে");
});

/* ===== অফলাইন সাপোর্ট (Service Worker) ===== */
if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
}

/* ===== পড়ার সময় স্ক্রিন অন রাখা (Wake Lock) ===== */
let wakeLockSentinel = null;

async function requestScreenWakeLock() {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
        wakeLockSentinel = await navigator.wakeLock.request("screen");
    } catch (e) {}
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") requestScreenWakeLock();
    else wakeLockSentinel = null;
});

window.addEventListener("load", requestScreenWakeLock);

/* ===== হোম পেজ ও ভিউ সুইচিং লজিক ===== */
let selectedHomeVolId = DEFAULT_VOLUME;

function getLastReadInfo() {
    let lastVol = null;
    let lastCh = null;
    try {
        lastVol = localStorage.getItem("reader_last_volume");
        if (lastVol && library[lastVol]) {
            lastCh = localStorage.getItem(`reader_last_chapter_${lastVol}`);
        }
    } catch (e) {}

    if (!lastVol || !library[lastVol]) return null;
    const vol = library[lastVol];
    const ch = getChapterObj(lastVol, lastCh);
    const saved = getSavedProgress(lastVol, ch.id);
    return {
        volId: lastVol,
        volTitle: vol.title,
        chId: ch.id,
        chLabel: ch.label,
        percent: saved && typeof saved.percent === "number" ? saved.percent : 0
    };
}

function getVolumeProgress(volId) {
    const vol = getVolume(volId);
    if (!vol.chapters.length) return 0;
    const total = vol.chapters.reduce((sum, ch) => {
        const saved = getSavedProgress(volId, ch.id);
        const pct = saved && typeof saved.percent === "number"
            ? Math.max(0, Math.min(100, saved.percent))
            : 0;
        return sum + pct;
    }, 0);
    return Math.round(total / vol.chapters.length);
}

function isPrologueChapter(ch) {
    return /prologue/i.test(ch.id) || /প্রস্তাবনা|prologue/i.test(ch.label);
}

function chapterBadgeLabel(ch, fallbackNumber) {
    if (isPrologueChapter(ch)) return "প্র";
    const labelDigits = ch.label.match(/[০-৯]+/);
    if (labelDigits) return labelDigits[0];
    const idMatch = ch.id.match(/chapter-(\d+)/i);
    if (idMatch) return toBanglaDigit(idMatch[1]);
    return toBanglaDigit(fallbackNumber);
}

function coverMarkup(vol, thumb = false) {
    const fallback = `<span class="volume-cover-fallback">${vol.title}</span>`;
    if (!vol.cover) return fallback;
    const loading = thumb ? "" : ' loading="lazy"';
    return `${fallback}<img src="${vol.cover}" alt="${vol.title}"${loading} onerror="this.remove()">`;
}

function renderHomeView() {
    const lastRead = getLastReadInfo();
    if (!library[selectedHomeVolId]) {
        selectedHomeVolId = lastRead ? lastRead.volId : DEFAULT_VOLUME;
    }

    // ১. "পড়া চালিয়ে যান" কার্ড
    const continueSec = document.getElementById("continueSection");
    if (continueSec) {
        const target = lastRead || {
            volId: DEFAULT_VOLUME,
            volTitle: library[DEFAULT_VOLUME].title,
            chId: library[DEFAULT_VOLUME].chapters[0].id,
            chLabel: library[DEFAULT_VOLUME].chapters[0].label,
            percent: 0
        };
        const eyebrow = lastRead ? "পড়া চালিয়ে যান" : "পড়া শুরু করুন";
        const btnText = lastRead ? "পড়া চালিয়ে যান →" : "এখনই পড়ুন →";

        const targetVol = library[target.volId];
        const volPct = getVolumeProgress(target.volId);
        const miniCover = targetVol
            ? `<div class="continue-cover">${coverMarkup(targetVol, true)}</div>`
            : "";

        continueSec.innerHTML = `
            <div class="continue-card">
                ${miniCover}
                <div class="continue-info">
                    <div class="continue-eyebrow">${eyebrow}</div>
                    <div class="continue-title">${target.volTitle}</div>
                    <div class="continue-chapter-line">
                        <span class="continue-chapter">${target.chLabel}</span>
                        <span class="continue-percent">অধ্যায়ের ${toBanglaDigit(target.percent)}%</span>
                    </div>
                    <div class="home-progress-track">
                        <div class="home-progress-fill" style="width: ${target.percent}%"></div>
                    </div>
                    <div class="continue-meta">
                        <span>পুরো ${target.volTitle}: ${toBanglaDigit(volPct)}% সম্পন্ন</span>
                        <span>${toBanglaDigit(targetVol ? targetVol.chapters.length : 0)}টি অধ্যায়</span>
                    </div>
                </div>
                <button type="button" class="continue-btn" onclick="openReader('${target.volId}', '${target.chId}')">${btnText}</button>
            </div>
        `;
    }

    // ২. ভলিউম গ্রিড
    const grid = document.getElementById("volumeGrid");
    if (grid) {
        grid.innerHTML = "";
        Object.keys(library).forEach(volId => {
            const vol = library[volId];
            const card = document.createElement("button");
            card.type = "button";
            card.className = "volume-card" + (volId === selectedHomeVolId ? " active" : "");

            const coverHtml = coverMarkup(vol);

            card.innerHTML = `
                <div class="volume-cover">${coverHtml}</div>
                <div class="volume-meta">
                    <h3>${vol.title}</h3>
                    <p>${vol.subtitle ? vol.subtitle + " • " : ""}${toBanglaDigit(vol.chapters.length)}টি অধ্যায়</p>
                </div>
            `;
            card.addEventListener("click", () => {
                selectedHomeVolId = volId;
                renderHomeView();
                const selected = grid.querySelector(".volume-card.active");
                if (selected) selected.focus({ preventScroll: true });
                if (window.matchMedia("(max-width: 860px)").matches) {
                    const section = document.getElementById("chapterSection");
                    if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
                }
            });
            grid.appendChild(card);
        });
    }

    // ৩. নির্বাচিত ভলিউমের অধ্যায় তালিকা
    const vol = getVolume(selectedHomeVolId);
    const titleEl = document.getElementById("selectedVolTitle");
    const countEl = document.getElementById("selectedVolCount");
    const listEl = document.getElementById("homeChapterList");

    if (titleEl) titleEl.textContent = `${vol.title} — অধ্যায়সমূহ`;
    if (countEl) countEl.textContent = `${toBanglaDigit(vol.chapters.length)}টি অধ্যায়`;

    if (listEl) {
        const offBtn = document.getElementById("offlineVolBtn");
        if (offBtn) {
            offBtn.textContent = "অফলাইনে সেভ করুন";
            offBtn.classList.remove("is-saved");
            Promise.all(vol.chapters.map(c => isChapterCached(selectedHomeVolId, c.id))).then(results => {
                if (results.length && results.every(Boolean)) {
                    offBtn.textContent = "অফলাইনে প্রস্তুত ✓";
                    offBtn.classList.add("is-saved");
                }
            });
        }

        listEl.innerHTML = "";
        let normalIndex = 0;
        vol.chapters.forEach((ch) => {
            const isPrologue = isPrologueChapter(ch);
            if (!isPrologue) normalIndex += 1;
            const numLabel = chapterBadgeLabel(ch, normalIndex);

            const saved = getSavedProgress(selectedHomeVolId, ch.id);
            const pct = saved && typeof saved.percent === "number"
                ? Math.max(0, Math.min(100, saved.percent))
                : 0;

            let badgeText = "নতুন";
            let badgeClass = "";
            if (pct >= 98) {
                badgeText = "সম্পন্ন ✓";
                badgeClass = "is-done";
            } else if (pct > 0) {
                badgeText = `${toBanglaDigit(pct)}%`;
                badgeClass = "is-reading";
            }

            const isCurrent = !!(lastRead
                && lastRead.volId === selectedHomeVolId
                && lastRead.chId === ch.id
                && pct > 0
                && pct < 98);

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "home-chapter-item";
            btn.setAttribute("aria-label", `${ch.label}, ${badgeText}`);
            if (isCurrent) btn.setAttribute("aria-current", "true");
            btn.innerHTML = `
                <div class="hc-left">
                    <span class="hc-num">${numLabel}</span>
                    <span class="hc-main">
                        <span class="hc-label">${ch.label}</span>
                        ${pct > 0 ? `<span class="hc-progress" aria-hidden="true"><span style="width:${pct}%"></span></span>` : ""}
                    </span>
                </div>
                <span class="hc-side">
                    ${isCurrent ? '<span class="hc-resume">চালিয়ে যান</span>' : ""}
                    <span class="hc-badge ${badgeClass}">${badgeText}</span>
                </span>
            `;
            btn.addEventListener("click", () => openReader(selectedHomeVolId, ch.id));
            listEl.appendChild(btn);

            isChapterCached(selectedHomeVolId, ch.id).then(cached => {
                if (cached) {
                    const side = btn.querySelector(".hc-side");
                    if (!side || side.querySelector(".hc-offline-pill")) return;
                    const pill = document.createElement("span");
                    pill.className = "hc-offline-pill";
                    pill.textContent = "অফলাইন ✓";
                    side.appendChild(pill);
                }
            });
        });
    }
}

function showHomeView(pushHistory = true) {
    if (!document.body.classList.contains("view-home")) {
        flushProgressNow();
    }
    toggleChapterPopover(false);
    toggleMobileSheet(false);
    toggleBookmarkModal(false);
    toggleSettingsDrawer(false);
    closeLightbox();
    closeTTSPlayer();
    document.body.classList.add("view-home");
    document.title = "বাংলা বুক রিডার";
    const fill = document.getElementById("readProgressFill");
    if (fill) fill.style.width = "0%";

    if (pushHistory) {
        const url = new URL(window.location.href);
        url.searchParams.delete("vol");
        url.searchParams.delete("chapter");
        window.history.pushState({ view: "home" }, "", url);
    }

    renderHomeView();
    window.scrollTo({ top: 0, behavior: "instant" });
}

async function openReader(volumeId, chapterId = null, pushHistory = true) {
    document.body.classList.remove("view-home");
    toggleMobileSheet(false);
    toggleChapterPopover(false);
    if (pushHistory) {
        const url = new URL(window.location.href);
        url.searchParams.set("vol", volumeId);
        if (chapterId) url.searchParams.set("chapter", chapterId);
        window.history.pushState({ view: "reader", vol: volumeId, ch: chapterId }, "", url);
    }
    await selectVolume(volumeId, chapterId);
}

/* পেজ মোড প্রথমবার ব্যবহারে একবারই পৃষ্ঠা বদলের ইঙ্গিত */
function maybeShowPageHint() {
    if (readMode !== "page") return;
    if (document.body.classList.contains("view-home")) return;
    try {
        if (localStorage.getItem("reader_swipe_hint_seen")) return;
        localStorage.setItem("reader_swipe_hint_seen", "1");
    } catch (e) {
        return;
    }
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const msg = coarse
        ? "পৃষ্ঠা বদলাতে সোয়াইপ করুন বা দুই পাশে ট্যাপ করুন"
        : "পৃষ্ঠা বদলাতে ← → চাপুন বা দুই পাশে ক্লিক করুন";
    setTimeout(() => showNetToast(msg), 600);
}

// ব্রাউজার বা মোবাইলের Back বাটন সাপোর্ট
window.addEventListener("popstate", async () => {
    const params = new URL(window.location.href).searchParams;
    const reqVol = params.get("vol");
    const reqCh = params.get("chapter");
    if (reqVol && library[reqVol]) {
        await openReader(reqVol, reqCh, false);
    } else {
        showHomeView(false);
    }
});

/* ===== অফলাইন-ফার্স্ট ক্যাশ ও প্রিক্যাশ ম্যানেজার ===== */
const OFFLINE_CONTENT_CACHE = "mh-reader-content-v1";
const OFFLINE_MEDIA_CACHE = "mh-reader-media-v1";

// ব্রাউজারকে অনুরোধ করা যেন স্টোরেজ কম হলে অটো-ডিলিট না করে
if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
}

// অধ্যায় খোলার সাথে সাথেই সব ছবি ব্যাকগ্রাউন্ডে ক্যাশ করা
async function precacheChapterAssets(paragraphs, volumeId) {
    if (!("caches" in window)) return;
    try {
        const mediaCache = await caches.open(OFFLINE_MEDIA_CACHE);
        const vol = getVolume(volumeId);
        const urls = new Set();

        if (vol.cover) urls.add(vol.cover);
        paragraphs.forEach(p => {
            if (p.type === "image" && p.src) {
                urls.add(resolveImageSrc(p.src, volumeId));
            }
        });

        for (const url of urls) {
            const exists = await mediaCache.match(url);
            if (!exists) {
                const res = await fetch(url).catch(() => null);
                if (res && res.ok) await mediaCache.put(url, res);
            }
        }
        updateOfflineStorageStat();
    } catch (e) {}
}

// নির্দিষ্ট অধ্যায় অফলাইনে সেভ আছে কি না চেক করা
async function isChapterCached(volumeId, chapterId) {
    if (!("caches" in window)) return false;
    try {
        const vol = getVolume(volumeId);
        const ch = getChapterObj(volumeId, chapterId);
        const cache = await caches.open(OFFLINE_CONTENT_CACHE);
        const match = await cache.match(vol.contentBase + ch.file);
        return !!match;
    } catch (e) {
        return false;
    }
}

// নির্বাচিত পুরো ভলিউম (সব অধ্যায় + সব ছবি) এক ক্লিকে অফলাইনে সেভ করা
async function downloadCurrentVolumeOffline() {
    if (!("caches" in window)) {
        showNetToast("এই ব্রাউজারে অফলাইন ক্যাশ সাপোর্ট নেই");
        return;
    }
    if (!navigator.onLine) {
        showNetToast("অফলাইনে সেভ করতে ইন্টারনেট সংযোগ প্রয়োজন");
        return;
    }

    const btn = document.getElementById("offlineVolBtn");
    const vol = getVolume(selectedHomeVolId);
    if (!vol || !btn) return;

    btn.disabled = true;
    const contentCache = await caches.open(OFFLINE_CONTENT_CACHE);
    const mediaCache = await caches.open(OFFLINE_MEDIA_CACHE);

    try {
        // কভার সেভ
        if (vol.cover && !(await mediaCache.match(vol.cover))) {
            const covRes = await fetch(vol.cover).catch(() => null);
            if (covRes && covRes.ok) await mediaCache.put(vol.cover, covRes);
        }

        const totalCh = vol.chapters.length;
        for (let i = 0; i < totalCh; i++) {
            const ch = vol.chapters[i];
            btn.textContent = `সেভ হচ্ছে (${toBanglaDigit(i + 1)}/${toBanglaDigit(totalCh)})...`;

            const jsonUrl = vol.contentBase + ch.file;
            const res = await fetch(jsonUrl);
            if (!res.ok) continue;

            await contentCache.put(jsonUrl, res.clone());
            const paragraphs = await res.json();

            if (Array.isArray(paragraphs)) {
                await precacheChapterAssets(paragraphs, selectedHomeVolId);
            }
        }

        btn.textContent = "অফলাইনে প্রস্তুত ✓";
        btn.classList.add("is-saved");
        showNetToast(`${vol.title}-এর সব অধ্যায় ও ছবি অফলাইনে সেভ হয়েছে`);
        renderHomeView();
        updateOfflineStorageStat();
    } catch (e) {
        btn.textContent = "আবার চেষ্টা করুন";
        showNetToast("সব ফাইল সেভ করা যায়নি, আবার চেষ্টা করুন");
    } finally {
        btn.disabled = false;
    }
}

// স্টোরেজ সাইজ হিসাব ও ক্যাশ ক্লিয়ার
async function updateOfflineStorageStat() {
    const el = document.getElementById("offlineStorageStat");
    if (!el || !("caches" in window)) return;
    try {
        const cCache = await caches.open(OFFLINE_CONTENT_CACHE);
        const mCache = await caches.open(OFFLINE_MEDIA_CACHE);
        const chCount = (await cCache.keys()).length;
        const imgCount = (await mCache.keys()).length;

        let sizeText = "";
        if (navigator.storage && navigator.storage.estimate) {
            const est = await navigator.storage.estimate();
            if (est.usage) {
                const mb = (est.usage / (1024 * 1024)).toFixed(1);
                sizeText = ` • ${toBanglaDigit(mb)} MB`;
            }
        }
        el.textContent = `${toBanglaDigit(chCount)} অধ্যায়, ${toBanglaDigit(imgCount)} ছবি${sizeText}`;
    } catch (e) {
        el.textContent = "উপলব্ধ নয়";
    }
}

async function clearOfflineMediaCache() {
    if (!confirm("অফলাইনে সেভ করা সব অধ্যায় ও ছবি মুছে ফেলতে চান?")) return;
    await caches.delete(OFFLINE_CONTENT_CACHE);
    await caches.delete(OFFLINE_MEDIA_CACHE);
    showNetToast("অফলাইন ডেটা মুছে ফেলা হয়েছে");
    updateOfflineStorageStat();
    renderHomeView();
}

window.addEventListener("load", updateOfflineStorageStat);

/* ===== ডায়ালগ/শিট ফোকাস ট্র্যাপ ও কিবোর্ড নেভিগেশন ===== */
const DIALOG_FOCUS_SELECTOR = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])"
].join(",");

function getOpenDialog() {
    const ids = ["imageLightbox", "bookmarkModal", "settingsDrawer", "mobileSheet"];
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.classList.contains("open") && el.getAttribute("aria-hidden") !== "true") {
            return el;
        }
    }
    return null;
}

document.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const dialog = getOpenDialog();
    if (!dialog) return;

    const focusables = Array.from(dialog.querySelectorAll(DIALOG_FOCUS_SELECTOR))
        .filter(el => el.getClientRects().length > 0);
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const inDialog = dialog.contains(document.activeElement);

    if (e.shiftKey && (document.activeElement === first || !inDialog)) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !inDialog)) {
        e.preventDefault();
        first.focus();
    }
});

/* বুকমার্ক/হাইলাইট বাটনগুলোর সক্রিয় অবস্থা সিঙ্ক */
window.addEventListener("load", () => {
    const modeBtn = document.getElementById("mobileModeBtn");
    if (modeBtn) modeBtn.classList.toggle("active", readMode === "page");
    syncMobileSheetLabels();
});

/* ===== পড়ে শোনান (TTS) — ব্রাউজারের ফ্রি বাংলা নিউরাল কণ্ঠ ===== */
function ttsSupported() {
    return typeof window !== "undefined"
        && !!window.speechSynthesis
        && typeof window.SpeechSynthesisUtterance === "function";
}

function isReaderView() {
    return !document.body.classList.contains("view-home");
}

function ttsCurrentKey() {
    return `${currentVolumeId}::${currentChapterId}`;
}

function voiceQualityScore(voice) {
    const name = (voice.name || "").toLowerCase();
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    let score = 0;
    if (/natural|neural/.test(name)) score += 8;
    if (/google/.test(name)) score += 5;
    if (/microsoft|samsung|apple|siri/.test(name)) score += 2;
    if (voice.localService) score += offline ? 7 : 1;
    if (/^bn[-_]bd/i.test(voice.lang || "")) score += 4;
    else if (/^bn[-_]in/i.test(voice.lang || "")) score += 3;
    return score;
}

function ttsVoiceLabel(voice) {
    const tags = [];
    if (voice.lang) tags.push(voice.lang);
    if (/natural|neural/i.test(voice.name || "")) tags.push("ন্যাচারাল");
    else if (voice.localService) tags.push("অফলাইন");
    return tags.length ? `${voice.name} · ${tags.join(" · ")}` : voice.name;
}

function getTTSVoice() {
    if (!ttsVoices.length) return null;
    return ttsVoices.find(v => v.name === ttsVoiceName) || ttsVoices[0];
}

function formatTTSRate() {
    return `${toBanglaDigit(ttsRate.toFixed(1))}×`;
}

function loadTTSVoices() {
    if (!ttsSupported()) return;
    let all = [];
    try { all = Array.from(window.speechSynthesis.getVoices() || []); } catch (e) {}

    ttsVoices = all
        .filter(v => /^bn([-_]|$)/i.test(v.lang || ""))
        .sort((a, b) => voiceQualityScore(b) - voiceQualityScore(a));

    const select = document.getElementById("ttsVoiceSelect");
    const state = document.getElementById("ttsVoiceState");
    const hint = document.getElementById("ttsHint");

    if (!ttsVoices.length) {
        if (select) {
            select.innerHTML = "";
            const opt = document.createElement("option");
            opt.value = "";
            opt.textContent = "কোনো বাংলা কণ্ঠ পাওয়া যায়নি";
            select.appendChild(opt);
        }
        if (state) state.textContent = "পাওয়া যায়নি";
        if (hint) {
            hint.textContent = "ফোনের Settings → ভাষা ও ইনপুট → টেক্সট টু স্পিচ → Google TTS থেকে বাংলা ভয়েস ডাউনলোড করুন, তারপর পেজ রিলোড করুন।";
        }
        updateTTSSub();
        return;
    }

    const saved = ttsVoices.find(v => v.name === ttsVoiceName);
    const chosen = saved || ttsVoices[0];
    ttsVoiceName = chosen.name;

    if (select) {
        select.innerHTML = "";
        ttsVoices.forEach(v => {
            const opt = document.createElement("option");
            opt.value = v.name;
            opt.textContent = ttsVoiceLabel(v);
            select.appendChild(opt);
        });
        select.value = chosen.name;
    }
    if (state) state.textContent = `${toBanglaDigit(ttsVoices.length)}টি বাংলা কণ্ঠ`;
    if (hint) {
        hint.textContent = /natural|neural|google/i.test(chosen.name)
            ? "ন্যাচারাল বাংলা কণ্ঠ পাওয়া গেছে — সবচেয়ে স্বাভাবিক শোনাবে।"
            : "আরও স্বাভাবিক শোনাতে Google TTS-এর বাংলা ন্যাচারাল ভয়েস বেছে নিন।";
    }
    updateTTSSub();
}

function setTTSVoice(name) {
    if (!name) return;
    ttsVoiceName = name;
    try { localStorage.setItem("reader_tts_voice", name); } catch (e) {}
    const voice = getTTSVoice();
    const hint = document.getElementById("ttsHint");
    if (hint && voice) {
        hint.textContent = /natural|neural|google/i.test(voice.name)
            ? "ন্যাচারাল কণ্ঠ নির্বাচিত — স্বাভাবিক শোনাবে।"
            : "আরও স্বাভাবিক শোনাতে Google TTS-এর বাংলা ন্যাচারাল ভয়েস বেছে নিন।";
    }
    updateTTSSub();
    if (ttsPlaying) restartTTS();
}

function syncTTSRateUI() {
    const chip = document.getElementById("ttsRateBtn");
    if (chip) chip.textContent = formatTTSRate();
    const label = document.getElementById("ttsRateValue");
    if (label) label.textContent = formatTTSRate();
    const range = document.getElementById("ttsRateRange");
    if (range && Math.abs((parseFloat(range.value) || 1) - ttsRate) > 0.001) {
        range.value = String(ttsRate);
    }
    updateTTSSub();
}

function persistTTSRate() {
    try { localStorage.setItem("reader_tts_rate", String(ttsRate)); } catch (e) {}
}

function onTTSRateInput(value) {
    const r = parseFloat(value);
    if (!Number.isFinite(r)) return;
    ttsRate = Math.round(Math.min(1.6, Math.max(0.6, r)) * 10) / 10;
    persistTTSRate();
    syncTTSRateUI();
}

function cycleTTSRate() {
    const rates = [0.8, 1, 1.2, 1.4, 1.6];
    let idx = rates.findIndex(r => Math.abs(r - ttsRate) < 0.05);
    ttsRate = rates[(idx + 1) % rates.length];
    persistTTSRate();
    syncTTSRateUI();
    if (ttsPlaying) restartTTS();
    showNetToast(`পড়ার গতি ${formatTTSRate()}`);
}

function toggleTTSAutoNext() {
    ttsAutoNext = !ttsAutoNext;
    try { localStorage.setItem("reader_tts_autonext", ttsAutoNext ? "1" : "0"); } catch (e) {}
    syncTTSSettingsUI();
}

function syncTTSSettingsUI() {
    const badge = document.getElementById("ttsAutoNextState");
    if (badge) badge.textContent = ttsAutoNext ? "চালু" : "বন্ধ";
    const select = document.getElementById("ttsVoiceSelect");
    if (select && ttsVoiceName && ttsVoices.some(v => v.name === ttsVoiceName)) {
        select.value = ttsVoiceName;
    }
    syncTTSRateUI();
}

function normalizeSpeechText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
}

function splitSpeechChunks(text) {
    const clean = normalizeSpeechText(text);
    if (!clean) return [];
    const pieces = clean.match(/[^।॥!?]+[।॥!?]*/g) || [clean];
    const out = [];
    pieces.forEach(piece => {
        let t = normalizeSpeechText(piece);
        while (t.length > 160) {
            let cut = t.lastIndexOf(" ", 160);
            if (cut < 70) cut = 160;
            out.push(t.slice(0, cut).trim());
            t = t.slice(cut).trim();
        }
        if (t) out.push(t);
    });

    const merged = [];
    out.forEach(t => {
        if (!t) return;
        if (merged.length && t.length < 8) merged[merged.length - 1] = `${merged[merged.length - 1]} ${t}`;
        else merged.push(t);
    });
    return merged;
}

/* প্যারাগ্রাফকে বাক্য-স্প্যানে ভাগ করে, যাতে বাক্য ধরে হাইলাইট ও পৃষ্ঠা বদলানো যায় */
function prepareTTSBlock(el) {
    if (!el) return [];
    if (el.dataset.ttsPrepared === "1") {
        return Array.from(el.children)
            .filter(node => node.classList && node.classList.contains("tts-chunk"))
            .map(span => ({ text: span.textContent, el: span }));
    }
    el.dataset.ttsPrepared = "1";

    const clone = el.cloneNode(true);
    clone.querySelectorAll(".speaker").forEach(sp => sp.remove());
    const chunks = splitSpeechChunks(clone.textContent);
    if (!chunks.length) return [];

    const textNodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement && node.parentElement.closest(".speaker")) continue;
        textNodes.push(node);
    }
    textNodes.forEach(node => node.remove());

    const targets = [];
    chunks.forEach(chunk => {
        const span = document.createElement("span");
        span.className = "tts-chunk";
        span.textContent = chunk;
        el.appendChild(span);
        el.appendChild(document.createTextNode(" "));
        targets.push({ text: chunk, el: span });
    });
    return targets;
}

function buildTTSQueue() {
    const reader = document.getElementById("readerPage");
    if (!reader) return [];
    const blocks = Array.from(reader.querySelectorAll("p"));
    const queue = [];
    blocks.forEach(el => {
        if (el.closest(".reader-state-card, .reader-skeleton, .chapter-end-nav")) return;
        prepareTTSBlock(el).forEach(item => queue.push(item));
    });
    return queue;
}

function getTTSStartIndex() {
    if (!ttsQueue.length) return 0;
    const vh = window.innerHeight;
    for (let i = 0; i < ttsQueue.length; i++) {
        const el = ttsQueue[i].el;
        if (!el || !el.isConnected) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom > 72 && rect.top < vh - 60 && rect.right > 0 && rect.left < window.innerWidth) {
            return i;
        }
    }
    return 0;
}

function setActiveTTSChunk(el) {
    if (ttsActiveEl && ttsActiveEl !== el) ttsActiveEl.classList.remove("tts-active");
    ttsActiveEl = el || null;
    if (ttsActiveEl) ttsActiveEl.classList.add("tts-active");
}

function clearActiveTTSChunk() {
    if (ttsActiveEl) ttsActiveEl.classList.remove("tts-active");
    ttsActiveEl = null;
}

function focusTTSBlock(el) {
    if (!el || !el.isConnected) return;
    requestAnimationFrame(() => {
        if (!el.isConnected) return;
        const rect = el.getBoundingClientRect();
        if (readMode === "page") {
            const reader = document.getElementById("readerPage");
            if (!reader) return;
            const stride = syncViewportWidth();
            const naturalX = rect.left - reader.getBoundingClientRect().left;
            const page = Math.floor((naturalX + 4) / stride) + 1;
            if (page >= 1 && page <= totalPages && page !== currentPage) goToPage(page, false);
        } else {
            const vh = window.innerHeight;
            if (rect.top < 72 || rect.bottom > vh - 140) {
                const top = Math.max(0, window.scrollY + rect.top - vh * 0.22);
                window.scrollTo({ top, behavior: "smooth" });
            }
        }
    });
}

function setTTSNowText(text, sub) {
    const now = document.getElementById("ttsNowText");
    if (now) now.textContent = text || "পড়ে শোনান";
    if (typeof sub === "string") {
        const subEl = document.getElementById("ttsNowSub");
        if (subEl) subEl.textContent = sub;
    }
}

function updateTTSSub() {
    const sub = document.getElementById("ttsNowSub");
    if (!sub) return;
    const voice = getTTSVoice();
    const name = voice ? voice.name : "বাংলা কণ্ঠ";
    sub.textContent = `${name} · ${formatTTSRate()}`;
}

function updateTTSPlayerUI() {
    const player = document.getElementById("ttsPlayer");
    if (!player) return;
    const active = ttsPlaying && !ttsPaused;
    player.classList.toggle("is-playing", active);
    const play = document.getElementById("ttsPlayBtn");
    if (play) play.setAttribute("aria-label", active ? "বিরতি দিন" : "পড়া শুরু করুন");
    const dockBtn = document.getElementById("ttsButton");
    if (dockBtn) dockBtn.setAttribute("aria-pressed", active ? "true" : "false");
    syncTTSRateUI();
}

function setTTSUIOpen(open) {
    const next = !!open;
    if (document.body.classList.contains("tts-open") === next) return;
    document.body.classList.toggle("tts-open", next);
    if (readMode === "page") recalculatePages(true);
}

function openTTSPlayerUI() {
    const player = document.getElementById("ttsPlayer");
    if (!player) return;
    setTTSUIOpen(true);
    player.classList.add("open");
    player.setAttribute("aria-hidden", "false");
    updateTTSSub();
    updateTTSPlayerUI();
}

function cancelSpeech() {
    ttsToken += 1;
    if (!ttsSupported()) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
}

function speakTTS(index, delay = 0) {
    if (!ttsSupported()) return;
    if (index < 0 || index >= ttsQueue.length) {
        finishTTS();
        return;
    }
    ttsIndex = index;
    const item = ttsQueue[index];
    if (!item) { finishTTS(); return; }

    const token = ++ttsToken;
    if (delay > 0) {
        window.setTimeout(() => {
            if (token === ttsToken) speakNow(item, token);
        }, delay);
    } else {
        speakNow(item, token);
    }
}

function speakNow(item, token) {
    const voice = getTTSVoice();
    let utterance;
    try {
        utterance = new window.SpeechSynthesisUtterance(item.text);
    } catch (e) {
        return;
    }
    if (voice) utterance.voice = voice;
    utterance.lang = (voice && voice.lang) || "bn-BD";
    utterance.rate = ttsRate;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => {
        if (token !== ttsToken) return;
        ttsPlaying = true;
        ttsPaused = false;
        updateTTSPlayerUI();
    };
    utterance.onend = () => {
        if (token !== ttsToken) return;
        if (ttsPaused) return;
        speakTTS(ttsIndex + 1);
    };
    utterance.onerror = (event) => {
        if (token !== ttsToken) return;
        const err = event && event.error;
        if (err === "interrupted" || err === "canceled") return;
        ttsPlaying = false;
        ttsPaused = false;
        updateTTSPlayerUI();
        setTTSNowText("কণ্ঠ চালানো যায়নি");
        if (err && err !== "not-allowed") showNetToast("পড়ে শোনানো ব্যর্থ: " + err);
    };

    setActiveTTSChunk(item.el);
    focusTTSBlock(item.el);
    setTTSNowText(item.text);
    updateTTSPlayerUI();

    try {
        window.speechSynthesis.speak(utterance);
    } catch (e) {
        ttsPlaying = false;
        ttsPaused = false;
        updateTTSPlayerUI();
    }
}

function startTTS(fromBeginning = false) {
    if (!ttsSupported()) {
        showNetToast("এই ব্রাউজারে পড়ে শোনানো সমর্থিত নয়");
        return;
    }
    if (!isReaderView()) {
        showNetToast("আগে একটি অধ্যায় খুলুন");
        return;
    }

    if (!ttsVoices.length) loadTTSVoices();
    if (!ttsVoices.length && !ttsNoVoiceWarned) {
        ttsNoVoiceWarned = true;
        showNetToast("বাংলা কণ্ঠ পাওয়া যায়নি — ফোনের Google TTS থেকে বাংলা ভয়েস ডাউনলোড করুন");
    }

    const queue = buildTTSQueue();
    if (!queue.length) {
        showNetToast("এই অধ্যায়ে পড়ার মতো লেখা নেই");
        return;
    }

    cancelSpeech();
    ttsQueue = queue;
    ttsQueueKey = ttsCurrentKey();
    ttsIndex = fromBeginning ? 0 : getTTSStartIndex();
    ttsPaused = false;
    ttsPlaying = true;
    openTTSPlayerUI();
    updateTTSPlayerUI();
    speakTTS(ttsIndex, 90);
}

function pauseTTS() {
    cancelSpeech();
    ttsPlaying = false;
    ttsPaused = true;
    updateTTSPlayerUI();
    setTTSNowText("বিরতিতে আছে");
}

function resumeTTS() {
    if (!ttsSupported()) return;
    if (!ttsQueue.length || ttsQueueKey !== ttsCurrentKey()) {
        startTTS(true);
        return;
    }
    if (ttsIndex >= ttsQueue.length) ttsIndex = 0;
    cancelSpeech();
    ttsPaused = false;
    ttsPlaying = true;
    openTTSPlayerUI();
    updateTTSPlayerUI();
    speakTTS(ttsIndex, 60);
}

function stopTTS() {
    cancelSpeech();
    ttsPlaying = false;
    ttsPaused = false;
    setTTSNowText("থেমে গেছে");
    updateTTSPlayerUI();
}

function closeTTSPlayer(options = {}) {
    cancelSpeech();
    ttsPlaying = false;
    ttsPaused = false;
    ttsAutoContinue = false;
    ttsQueue = [];
    ttsIndex = 0;
    ttsQueueKey = "";
    clearActiveTTSChunk();
    setTTSUIOpen(false);

    const player = document.getElementById("ttsPlayer");
    if (player) {
        player.classList.remove("open", "is-playing");
        player.setAttribute("aria-hidden", "true");
    }
    const dockBtn = document.getElementById("ttsButton");
    if (dockBtn) dockBtn.setAttribute("aria-pressed", "false");
    if (!options.quiet) setTTSNowText("পড়ে শোনান");
}

function restartTTS() {
    if (!ttsPlaying) return;
    cancelSpeech();
    speakTTS(ttsIndex, 80);
}

function getAdjacentFlatChapter(delta) {
    try {
        const flat = getFlatChapters();
        const idx = flat.findIndex(item => item.volId === currentVolumeId && item.chId === currentChapterId);
        if (idx < 0) return null;
        return flat[idx + delta] || null;
    } catch (e) {
        return null;
    }
}

function finishTTS() {
    ttsPlaying = false;
    ttsPaused = false;
    clearActiveTTSChunk();
    ttsIndex = ttsQueue.length;
    updateTTSPlayerUI();

    const next = getAdjacentFlatChapter(1);
    if (next && ttsAutoNext) {
        setTTSNowText("অধ্যায় শেষ — পরের অধ্যায় শুরু হচ্ছে…");
        ttsAutoContinue = true;
        openReader(next.volId, next.chId, false).then(() => {
            if (!ttsAutoContinue) return;
            ttsAutoContinue = false;
            startTTS(true);
        }).catch(() => {
            ttsAutoContinue = false;
            setTTSNowText("অধ্যায় শেষ");
        });
        return;
    }
    setTTSNowText(next ? "অধ্যায় শেষ — ▶ চাপলে পরের অধ্যায়" : "বই শেষ হয়েছে");
}

function openTTSPlayer() {
    if (!ttsSupported()) {
        showNetToast("এই ব্রাউজারে পড়ে শোনানো সমর্থিত নয়");
        return;
    }
    if (!isReaderView()) {
        showNetToast("আগে একটি অধ্যায় খুলুন");
        return;
    }
    openTTSPlayerUI();
    if (ttsQueue.length && ttsQueueKey === ttsCurrentKey()) {
        if (!ttsPlaying) resumeTTS();
        else updateTTSPlayerUI();
        return;
    }
    startTTS(false);
}

function toggleTTS() {
    const player = document.getElementById("ttsPlayer");
    if (!player || !player.classList.contains("open")) {
        openTTSPlayer();
        return;
    }
    if (ttsPlaying && !ttsPaused) pauseTTS();
    else resumeTTS();
}

function ttsStep(delta) {
    if (!ttsSupported()) return;
    if (!ttsQueue.length || ttsQueueKey !== ttsCurrentKey()) {
        startTTS(true);
        return;
    }
    const target = Math.max(0, Math.min(ttsQueue.length - 1, ttsIndex + delta));
    const wasPlaying = ttsPlaying;
    cancelSpeech();
    ttsIndex = target;

    if (wasPlaying) {
        ttsPlaying = true;
        ttsPaused = false;
        openTTSPlayerUI();
        speakTTS(ttsIndex, 60);
    } else {
        setActiveTTSChunk(ttsQueue[target].el);
        focusTTSBlock(ttsQueue[target].el);
        setTTSNowText(ttsQueue[target].text);
        updateTTSPlayerUI();
    }
}

function handleTTSShortcut() {
    if (!ttsSupported()) {
        showNetToast("এই ব্রাউজারে পড়ে শোনানো সমর্থিত নয়");
        return;
    }
    const player = document.getElementById("ttsPlayer");
    if (!player || !player.classList.contains("open")) openTTSPlayer();
    else toggleTTS();
}

function previewTTSVoice() {
    if (!ttsSupported()) {
        showNetToast("এই ব্রাউজারে পড়ে শোনানো সমর্থিত নয়");
        return;
    }
    if (ttsPlaying) pauseTTS();
    cancelSpeech();
    const token = ++ttsToken;
    const voice = getTTSVoice();
    let utterance;
    try {
        utterance = new window.SpeechSynthesisUtterance("আসসালামু আলাইকুম। আমি বাংলা বই পড়ে শোনাতে পারি।");
    } catch (e) {
        return;
    }
    if (voice) utterance.voice = voice;
    utterance.lang = (voice && voice.lang) || "bn-BD";
    utterance.rate = ttsRate;
    utterance.onstart = () => {
        if (token === ttsToken) setTTSNowText("কণ্ঠ পরীক্ষা চলছে…");
    };
    utterance.onend = () => {
        if (token === ttsToken) setTTSNowText("কণ্ঠ ঠিক আছে — ▶ চাপুন", voice ? voice.name : "বাংলা কণ্ঠ");
    };
    utterance.onerror = () => {
        if (token === ttsToken) setTTSNowText("এই কণ্ঠ চালানো যায়নি");
    };
    try { window.speechSynthesis.speak(utterance); } catch (e) {}
}

function initTTS() {
    if (!ttsSupported()) {
        const group = document.getElementById("ttsSettingsGroup");
        if (group) group.classList.add("is-disabled");
        const state = document.getElementById("ttsVoiceState");
        if (state) state.textContent = "সমর্থিত নয়";
        const hint = document.getElementById("ttsHint");
        if (hint) hint.textContent = "এই ব্রাউজারে টেক্সট টু স্পিচ নেই — Chrome বা Safari-তে খুলুন।";
        return;
    }

    try {
        const savedRate = parseFloat(localStorage.getItem("reader_tts_rate"));
        if (Number.isFinite(savedRate) && savedRate >= 0.6 && savedRate <= 1.6) {
            ttsRate = Math.round(savedRate * 10) / 10;
        }
        ttsVoiceName = localStorage.getItem("reader_tts_voice") || "";
        ttsAutoNext = localStorage.getItem("reader_tts_autonext") !== "0";
    } catch (e) {}

    const range = document.getElementById("ttsRateRange");
    if (range) range.value = String(ttsRate);

    loadTTSVoices();
    syncTTSSettingsUI();

    if (!ttsVoicesBound && window.speechSynthesis) {
        ttsVoicesBound = true;
        if (typeof window.speechSynthesis.addEventListener === "function") {
            window.speechSynthesis.addEventListener("voiceschanged", loadTTSVoices);
        } else {
            window.speechSynthesis.onvoiceschanged = loadTTSVoices;
        }
    }
}

window.addEventListener("load", initTTS);
