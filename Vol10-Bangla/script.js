const chapterFiles = {
    "prologue": "content/prologue.json",
    "chapter-1": "content/chapter-1-with-speakers.json",
    "chapter-2": "content/chapter-2-with-speakers.json",
    "chapter-3": "content/chapter-3-with-speakers.json",
    "chapter-4": "content/chapter-4-with-speakers.json"
};

let currentSize = 17;
let loadRequestId = 0;

function createParagraphElement(p) {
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
        img.src = p.src;
        img.alt = p.caption || "\u09a8\u09ad\u09c7\u09b2 \u0987\u09b2\u09be\u09b8\u09cd\u099f\u09cd\u09b0\u09c7\u09b6\u09a8";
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

function renderReader(paragraphs) {
    const reader = document.getElementById("readerPage");
    reader.innerHTML = "";

    // { "type": "highlight", "style": "cute" } থেকে { "type": "highlight-end" } পর্যন্ত
    // সবকিছু একটা বর্ডার দেওয়া সেকশনে রাখা হয়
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

        (section || reader).appendChild(createParagraphElement(p));
    });
}

function toggleHighlights() {
    const off = document.body.classList.toggle("no-highlight");
    const button = document.getElementById("highlightButton");
    if (button) {
        button.setAttribute("aria-pressed", off ? "false" : "true");
        button.title = off ? "হাইলাইট চালু করুন" : "হাইলাইট বন্ধ করুন";
    }
    try { localStorage.setItem("highlights", off ? "off" : "on"); } catch (e) {}
}

function jumpToNextHighlight() {
    if (document.body.classList.contains("no-highlight")) return;
    const labels = Array.from(document.querySelectorAll(".hl-section"));
    const headerHeight = 0;
    const next = labels.find(l => l.getBoundingClientRect().top > headerHeight + 24);
    if (next) {
        const top = next.getBoundingClientRect().top + window.scrollY - headerHeight - 16;
        window.scrollTo({ top, behavior: "smooth" });
    } else {
        alert("এই অধ্যায়ে আর কোনো হাইলাইট নেই।");
    }
}

async function loadChapter(chapterId) {
    const file = chapterFiles[chapterId];
    if (!file) {
        throw new Error("Unknown chapter: " + chapterId);
    }

    const response = await fetch(file);
    if (!response.ok) {
        throw new Error("Could not load " + file + ": " + response.status + " " + response.statusText);
    }

    const paragraphs = await response.json();
    if (!Array.isArray(paragraphs)) {
        throw new Error("Invalid chapter data in " + file + ": expected an array");
    }
    return paragraphs;
}

async function selectChapter(chapterId) {
    const reader = document.getElementById("readerPage");
    const requestId = ++loadRequestId;
    reader.setAttribute("aria-busy", "true");
    reader.textContent = "অধ্যায় লোড হচ্ছে...";

    try {
        const paragraphs = await loadChapter(chapterId);
        if (requestId !== loadRequestId) return;

        renderReader(paragraphs);
        reader.removeAttribute("aria-busy");

        const url = new URL(window.location.href);
        url.searchParams.set("chapter", chapterId);
        window.history.replaceState({}, "", url);
        window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
        if (requestId !== loadRequestId) return;
        console.error("Unable to load the selected chapter.", error);
        reader.removeAttribute("aria-busy");
        reader.setAttribute("role", "alert");
        reader.textContent = "অধ্যায়টি লোড করা যায়নি। VS Code Live Server দিয়ে পেজটি খুলুন এবং আবার চেষ্টা করুন।";
    }
}

function changeFontSize(delta) {
    currentSize = Math.min(20, Math.max(12, +(currentSize + delta).toFixed(1)));
    document.documentElement.style.setProperty("--font-size", currentSize + "px");
}

function toggleTheme() {
    document.body.classList.toggle("light-mode");
}

async function toggleFullscreen() {
    try {
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
        } else {
            await document.exitFullscreen();
        }
    } catch (error) {
        console.error("Fullscreen mode could not be opened.", error);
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

function updateChapterNav() {
    const select = document.getElementById("chapterSelect");
    document.getElementById("prevChapter").disabled = select.selectedIndex <= 0;
    document.getElementById("nextChapter").disabled = select.selectedIndex >= select.options.length - 1;
}

function stepChapter(delta) {
    const select = document.getElementById("chapterSelect");
    const index = select.selectedIndex + delta;
    if (index < 0 || index >= select.options.length) return;
    select.selectedIndex = index;
    updateChapterNav();
    selectChapter(select.value);
}

// পূর্ণ স্ক্রিনে বার লুকানো থাকে
document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle("is-fullscreen", on);
});


window.addEventListener("load", async () => {
    const chapterSelect = document.getElementById("chapterSelect");
    const requestedChapter = new URL(window.location.href).searchParams.get("chapter");
    const initialChapter = Object.prototype.hasOwnProperty.call(chapterFiles, requestedChapter)
        ? requestedChapter
        : "prologue";

    try {
        if (localStorage.getItem("highlights") === "off") toggleHighlights();
    } catch (e) {}

    chapterSelect.value = initialChapter;
    chapterSelect.addEventListener("change", event => { updateChapterNav(); selectChapter(event.target.value); });
    updateChapterNav();
    await selectChapter(initialChapter);
});
