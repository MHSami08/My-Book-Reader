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
    if (!pop || !trigger) return;

    const open = typeof forceState === "boolean"
        ? pop.classList.toggle("open", forceState)
        : pop.classList.toggle("open");

    pop.setAttribute("aria-hidden", open ? "false" : "true");
    trigger.setAttribute("aria-expanded", open ? "true" : "false");
}

function formatShortChapterLabel(volId, chId) {
    const shortCh = chId === "prologue"
        ? "pro"
        : chId.replace(/^chapter-/i, "ch");
    return `${volId}.${shortCh}`;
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
                <span>ছবিটি এখনো অফলাইনে সেভ হয়নি</span>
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

    const reader = document.getElementById("readerPage");
    if (isPage) {
        window.scrollTo({ top: 0, behavior: "instant" });
        requestAnimationFrame(() => {
            if (restore) restoreChapterProgress();
            else goToPage(currentPage);
        });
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

    const vol = getVolume(volumeId);
    const ch = getChapterObj(volumeId, chapterId);
    document.title = `${vol.title} — ${ch.label}`;

    const reader = document.getElementById("readerPage");
    const requestId = ++loadRequestId;
    reader.setAttribute("aria-busy", "true");
    reader.removeAttribute("role");
    reader.style.transform = "none";
    reader.textContent = "অধ্যায় লোড হচ্ছে...";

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
    if (!e.target.closest(".chapter-nav")) toggleChapterPopover(false);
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

function toggleTheme() {
    const isLight = document.body.classList.toggle("light-mode");
    try { localStorage.setItem("reader_theme", isLight ? "light" : "dark"); } catch (e) {}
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
        if (localStorage.getItem("reader_theme") === "light") document.body.classList.add("light-mode");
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
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
}

function closeLightbox() {
    const lb = document.getElementById("imageLightbox");
    if (!lb) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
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
    const open = typeof forceState === "boolean"
        ? modal.classList.toggle("open", forceState)
        : modal.classList.toggle("open");
    modal.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) renderBookmarks();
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
            <div class="bm-item-info" onclick="jumpToBookmark(${bm.id})">
                <strong>${bm.volumeTitle} — ${bm.chapterLabel}</strong>
                <span>${bm.mode === "page" ? "পৃষ্ঠা " + toBanglaDigit(bm.page) : toBanglaDigit(bm.percent) + "% অবস্থান"}</span>
            </div>
            <button type="button" class="bm-del-btn" onclick="deleteBookmark(${bm.id})" title="মুছুন">✕</button>
        </li>
    `).join("");
}

// B চাপলে বুকমার্ক খোলা এবং Esc চাপলে লাইটবক্স/বুকমার্ক বন্ধ করা
window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        toggleBookmarkModal();
    } else if (e.key === "Escape") {
        closeLightbox();
        toggleBookmarkModal(false);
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

function toggleSettingsDrawer(forceState) {
    const drawer = document.getElementById("settingsDrawer");
    const backdrop = document.getElementById("settingsBackdrop");
    const btn = document.getElementById("settingsButton");
    if (!drawer || !backdrop) return;

    const open = typeof forceState === "boolean"
        ? drawer.classList.toggle("open", forceState)
        : drawer.classList.toggle("open");

    backdrop.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    backdrop.setAttribute("aria-hidden", open ? "false" : "true");
    if (btn) btn.classList.toggle("active", open);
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
        const miniCover = targetVol && targetVol.cover
            ? `<div class="continue-cover"><img src="${targetVol.cover}" alt="${target.volTitle}"></div>`
            : "";

        continueSec.innerHTML = `
            <div class="continue-card">
                ${miniCover}
                <div class="continue-info">
                    <div class="continue-eyebrow">${eyebrow}</div>
                    <div class="continue-title">${target.volTitle} — ${target.chLabel}</div>
                    <div class="continue-progress-row">
                        <div class="home-progress-track">
                            <div class="home-progress-fill" style="width: ${target.percent}%"></div>
                        </div>
                        <span class="continue-percent">${toBanglaDigit(target.percent)}% সম্পন্ন</span>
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

            const coverHtml = vol.cover
                ? `<img src="${vol.cover}" alt="${vol.title}" loading="lazy">`
                : `<span class="volume-cover-fallback">${vol.title}</span>`;

            card.innerHTML = `
                <div class="volume-cover">${coverHtml}</div>
                <div class="volume-meta">
                    <h3>${vol.title}</h3>
                    <p>${vol.subtitle ? vol.subtitle + " • " : ""}${toBanglaDigit(vol.chapters.length)}টি অধ্যায়</p>
                </div>
            `;
            card.addEventListener("click", () => {
                selectedHomeVolId = volId;
                renderHomeView();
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
        vol.chapters.forEach((ch, idx) => {
            const saved = getSavedProgress(selectedHomeVolId, ch.id);
            const pct = saved && typeof saved.percent === "number" ? saved.percent : 0;

            let badgeText = "নতুন";
            let badgeClass = "";
            if (pct >= 98) {
                badgeText = "সম্পন্ন ✓";
                badgeClass = "is-done";
            } else if (pct > 0) {
                badgeText = `${toBanglaDigit(pct)}%`;
                badgeClass = "is-reading";
            }

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "home-chapter-item";
            btn.innerHTML = `
                <div class="hc-left">
                    <span class="hc-num">${toBanglaDigit(idx + 1)}</span>
                    <span class="hc-label">${ch.label}</span>
                </div>
                <span class="hc-badge ${badgeClass}">${badgeText}</span>
            `;
            btn.addEventListener("click", () => openReader(selectedHomeVolId, ch.id));
            listEl.appendChild(btn);
                        isChapterCached(selectedHomeVolId, ch.id).then(cached => {
                if (cached) {
                    const badgeWrap = btn.querySelector(".hc-left");
                    const pill = document.createElement("span");
                    pill.className = "hc-offline-pill";
                    pill.textContent = "অফলাইন ✓";
                    badgeWrap.appendChild(pill);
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
    document.body.classList.add("view-home");
    document.title = "বাংলা বুক রিডার";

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
    if (pushHistory) {
        const url = new URL(window.location.href);
        url.searchParams.set("vol", volumeId);
        if (chapterId) url.searchParams.set("chapter", chapterId);
        window.history.pushState({ view: "reader", vol: volumeId, ch: chapterId }, "", url);
    }
    await selectVolume(volumeId, chapterId);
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
