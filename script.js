/* ===== ভলিউম ও অধ্যায়ের তালিকা (নতুন ভলিউম/অধ্যায় এখানে যুক্ত করো) ===== */
const library = {
    "vol9": {
        title: "ভলিউম ৯",
        contentBase: "content/vol9/",
        imageBase: "images/vol9/",
        chapters: [
            { id: "chapter-1", label: "অধ্যায় ১", file: "chapter-1.json" }
            // ভলিউম ৯-এর বাকি অধ্যায় JSON করলে এখানে যুক্ত করো
        ]
    },
    "vol10": {
        title: "ভলিউম ১০",
        contentBase: "content/vol10/",
        imageBase: "images/vol10/",
        chapters: [
            { id: "prologue", label: "প্রস্তাবনা", file: "prologue.json" },
            { id: "chapter-1", label: "অধ্যায় ১", file: "chapter-1-with-speakers.json" },
            { id: "chapter-2", label: "অধ্যায় ২", file: "chapter-2-with-speakers.json" },
            { id: "chapter-3", label: "অধ্যায় ৩", file: "chapter-3-with-speakers.json" },
            { id: "chapter-4", label: "অধ্যায় ৪", file: "chapter-4-with-speakers.json" }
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
function populateVolumeSelect() {
    const select = document.getElementById("volumeSelect");
    select.innerHTML = "";
    Object.keys(library).forEach(volId => {
        const opt = document.createElement("option");
        opt.value = volId;
        opt.textContent = library[volId].title;
        select.appendChild(opt);
    });
    select.value = currentVolumeId;
}

function populateChapterSelect(volumeId, selectedChapterId) {
    const select = document.getElementById("chapterSelect");
    const vol = getVolume(volumeId);
    select.innerHTML = "";
    vol.chapters.forEach(ch => {
        const opt = document.createElement("option");
        opt.value = ch.id;
        opt.textContent = ch.label;
        select.appendChild(opt);
    });
    const valid = getChapterObj(volumeId, selectedChapterId);
    select.value = valid.id;
    updateChapterNav();
    return valid.id;
}

function updateChapterNav() {
    const select = document.getElementById("chapterSelect");
    document.getElementById("prevChapter").disabled = select.selectedIndex <= 0;
    document.getElementById("nextChapter").disabled = select.selectedIndex >= select.options.length - 1;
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
}

function updateStatusUI(current, total, percent) {
    const bar = document.getElementById("readingProgressBar");
    const pageEl = document.getElementById("pageIndicator");
    const percentEl = document.getElementById("percentIndicator");
    const prevBtn = document.getElementById("prevPageBtn");
    const nextBtn = document.getElementById("nextPageBtn");

    if (bar) bar.style.width = percent + "%";
    if (pageEl) pageEl.textContent = `পৃষ্ঠা ${toBanglaDigit(current)} / ${toBanglaDigit(total)}`;
    if (percentEl) percentEl.textContent = `${toBanglaDigit(percent)}%`;
    if (prevBtn) prevBtn.disabled = current <= 1;
    if (nextBtn) nextBtn.disabled = current >= total;
}

/* ===== পেজ মোড ও স্ক্রল মোড ===== */
function syncViewportWidth() {
    const vp = document.getElementById("pageViewport");
    if (!vp) return 820;
    const w = vp.clientWidth || window.innerWidth;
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
    if (shouldSave) saveProgress({ mode: "scroll", scrollY: scrollTop, percent });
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

    if (readMode === "page") {
        const target = saved.page || Math.max(1, Math.round(((saved.percent || 0) / 100) * totalPages));
        goToPage(target, false);
    } else {
        if (typeof saved.scrollY === "number") {
            window.scrollTo({ top: saved.scrollY, behavior: "instant" });
        } else if (typeof saved.percent === "number") {
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            window.scrollTo({ top: (saved.percent / 100) * docHeight, behavior: "instant" });
        }
        updateScrollProgress(false);
    }
}

/* ===== ভলিউম ও অধ্যায় লোডিং ===== */
async function loadChapterData(volumeId, chapterId) {
    const vol = getVolume(volumeId);
    const ch = getChapterObj(volumeId, chapterId);
    const filePath = vol.contentBase + ch.file;

    const response = await fetch(filePath);
    if (!response.ok) throw new Error("Could not load " + filePath);
    const paragraphs = await response.json();
    if (!Array.isArray(paragraphs)) throw new Error("Invalid chapter data");
    return paragraphs;
}

async function selectChapter(volumeId, chapterId) {
    currentVolumeId = volumeId;
    currentChapterId = chapterId;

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
        reader.textContent = `অধ্যায়টি লোড করা যায়নি (${vol.contentBase}${ch.file})। ফাইলটি সঠিক ফোল্ডারে আছে কি না চেক করুন এবং Live Server দিয়ে খুলুন।`;
    }
}

async function selectVolume(volumeId, preferredChapterId = null) {
    const volId = Object.prototype.hasOwnProperty.call(library, volumeId) ? volumeId : DEFAULT_VOLUME;
    currentVolumeId = volId;
    document.getElementById("volumeSelect").value = volId;

    let savedCh = null;
    try { savedCh = localStorage.getItem(`reader_last_chapter_${volId}`); } catch (e) {}

    const targetChapter = populateChapterSelect(volId, preferredChapterId || savedCh);
    await selectChapter(volId, targetChapter);
}

function stepChapter(delta) {
    const select = document.getElementById("chapterSelect");
    const index = select.selectedIndex + delta;
    if (index < 0 || index >= select.options.length) return;
    select.selectedIndex = index;
    updateChapterNav();
    selectChapter(currentVolumeId, select.value);
}

/* ===== ফোকাস, হাইলাইট, ফন্ট ও থিম ===== */
function toggleFocusMode(forceState) {
    const on = typeof forceState === "boolean"
        ? document.body.classList.toggle("focus-mode", forceState)
        : document.body.classList.toggle("focus-mode");

    const btn = document.getElementById("focusButton");
    if (btn) btn.classList.toggle("active", on);

    if (readMode === "page") setTimeout(() => recalculatePages(true), 260);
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
    currentSize = Math.min(22, Math.max(12, +(currentSize + delta).toFixed(1)));
    document.documentElement.style.setProperty("--font-size", currentSize + "px");
    try { localStorage.setItem("reader_font_size", currentSize); } catch (e) {}
    if (readMode === "page") setTimeout(() => recalculatePages(true), 50);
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
    document.body.classList.toggle("is-fullscreen", !!document.fullscreenElement);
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
        toggleFocusMode();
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
    const volumeSelect = document.getElementById("volumeSelect");
    const chapterSelect = document.getElementById("chapterSelect");
    const bookStage = document.getElementById("bookStage");

    try {
        if (localStorage.getItem("highlights") === "off") toggleHighlights();
        if (localStorage.getItem("reader_theme") === "light") document.body.classList.add("light-mode");
        const savedFont = parseFloat(localStorage.getItem("reader_font_size"));
        if (savedFont >= 12 && savedFont <= 22) {
            currentSize = savedFont;
            document.documentElement.style.setProperty("--font-size", currentSize + "px");
        }
        const savedMode = localStorage.getItem("reader_read_mode");
        if (savedMode === "page" || savedMode === "scroll") readMode = savedMode;
    } catch (e) {}

    populateVolumeSelect();

    volumeSelect.addEventListener("change", event => {
        selectVolume(event.target.value);
    });

    chapterSelect.addEventListener("change", event => {
        updateChapterNav();
        selectChapter(currentVolumeId, event.target.value);
    });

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
        if (e.target.closest("button, a, select, input")) return;
        const x = e.clientX;
        const w = window.innerWidth;

        if (readMode === "page" && x < w * 0.25) stepPage(-1);
        else if (readMode === "page" && x > w * 0.75) stepPage(1);
        else toggleFocusMode();
    });

    const params = new URL(window.location.href).searchParams;
    const reqVol = params.get("vol");
    const reqChapter = params.get("chapter");

    let savedVol = null;
    try { savedVol = localStorage.getItem("reader_last_volume"); } catch (e) {}

    const initialVol = Object.prototype.hasOwnProperty.call(library, reqVol)
        ? reqVol
        : (Object.prototype.hasOwnProperty.call(library, savedVol) ? savedVol : DEFAULT_VOLUME);

    await selectVolume(initialVol, reqChapter);
});