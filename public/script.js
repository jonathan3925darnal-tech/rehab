// Flip-tile block-by-block dark mode toggle
const themeToggle = document.getElementById("themeToggle");
const themeLabel = themeToggle ? themeToggle.querySelector(".theme-toggle-label") : null;
const themeBlocks = [...document.querySelectorAll("[data-theme-block]")];
const TILE_TARGET_PX = 160;
const TILE_STAGGER_MS = 18;
const TILE_FLIP_MS = 520;
let themeTimers = [];
let activeOverlay = null;

function clearThemeTimers() {
    themeTimers.forEach((id) => clearTimeout(id));
    themeTimers = [];
}

function removeOverlay() {
    if (activeOverlay) {
        activeOverlay.remove();
        activeOverlay = null;
    }
}

function updateThemeButton(isDark) {
    if (!themeToggle) return;
    themeToggle.setAttribute("aria-pressed", String(isDark));
    themeToggle.setAttribute(
        "aria-label",
        isDark ? "Switch to light mode" : "Switch to dark mode"
    );
    if (themeLabel) {
        themeLabel.textContent = isDark ? "Light" : "Dark";
    }
}

function setBlocksDark(isDark) {
    themeBlocks.forEach((block) => block.classList.toggle("is-dark", isDark));
    document.documentElement.classList.toggle("is-dark-root", isDark);
}

function runTileFlipTransition(isDark) {
    removeOverlay();
    const cols = Math.max(3, Math.ceil(window.innerWidth / TILE_TARGET_PX));
    const rows = Math.max(4, Math.ceil(window.innerHeight / TILE_TARGET_PX));

    const overlay = document.createElement("div");
    overlay.className = `theme-flip-overlay ${isDark ? "to-dark" : "to-light"}`;
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    overlay.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

    const fragment = document.createDocumentFragment();
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const tile = document.createElement("span");
            tile.className = "theme-flip-tile";
            tile.style.setProperty("--delay", `${(r + c) * TILE_STAGGER_MS}ms`);

            const front = document.createElement("span");
            front.className = "theme-flip-face theme-flip-face-front";
            const back = document.createElement("span");
            back.className = "theme-flip-face theme-flip-face-back";
            tile.appendChild(front);
            tile.appendChild(back);

            fragment.appendChild(tile);
        }
    }

    overlay.appendChild(fragment);
    document.body.appendChild(overlay);
    activeOverlay = overlay;

    const maxDelayMs = (rows + cols - 2) * TILE_STAGGER_MS;
    const swapTimer = setTimeout(() => {
        setBlocksDark(isDark);
    }, Math.round(maxDelayMs * 0.45 + TILE_FLIP_MS * 0.42));

    const cleanupTimer = setTimeout(() => {
        if (activeOverlay === overlay) {
            removeOverlay();
        }
        themeTimers = [];
    }, maxDelayMs + TILE_FLIP_MS + 40);

    themeTimers.push(swapTimer, cleanupTimer);
}

function applyTheme(isDark, { animate = false } = {}) {
    clearThemeTimers();
    updateThemeButton(isDark);

    try {
        localStorage.setItem("theme", isDark ? "dark" : "light");
    } catch {
        // Ignore storage errors in restricted environments.
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reducedMotion) {
        removeOverlay();
        setBlocksDark(isDark);
        return;
    }

    runTileFlipTransition(isDark);
}

let savedTheme = null;
try {
    savedTheme = localStorage.getItem("theme");
} catch {
    savedTheme = null;
}

if (savedTheme === "dark") {
    applyTheme(true, { animate: false });
}

if (themeToggle) {
    themeToggle.addEventListener("click", () => {
        const nextDark = themeToggle.getAttribute("aria-pressed") !== "true";
        applyTheme(nextDark, { animate: true });
    });
}


// Automatically update footer year
const yearEl = document.getElementById("year");
if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
}


// Support audience choice pills
const choicePills = document.querySelectorAll(".choice-pill");
const supportForInput = document.getElementById("supportFor");

function selectAudiencePill(targetPill) {
    choicePills.forEach((pill) => {
        const isSelected = pill === targetPill;
        pill.classList.toggle("is-selected", isSelected);
        pill.setAttribute("aria-pressed", String(isSelected));
    });

    if (supportForInput && targetPill) {
        supportForInput.value = targetPill.dataset.audience || "Myself";
    }
}

choicePills.forEach((pill) => {
    pill.addEventListener("click", () => selectAudiencePill(pill));
});


// Enquiry form preview (not submitted to a server)
const contactForm = document.getElementById("contactForm");
const formNotice = document.getElementById("formNotice");

function showFormNotice(message, type) {
    if (!formNotice) return;
    formNotice.textContent = message;
    formNotice.classList.remove("is-success", "is-error");
    if (type) {
        formNotice.classList.add(type);
    }
}

if (contactForm) {
    contactForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const nameInput = document.getElementById("name");
        const emailInput = document.getElementById("email");

        const name = nameInput ? nameInput.value.trim() : "";
        const email = emailInput ? emailInput.value.trim() : "";
        const supportFor = supportForInput ? supportForInput.value : "Myself";

        if (!name || !email) {
            showFormNotice(
                "Please enter your name and email address.",
                "is-error"
            );
            if (!name && nameInput) {
                nameInput.focus();
            } else if (emailInput) {
                emailInput.focus();
            }
            return;
        }

        const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        if (!emailValid) {
            showFormNotice(
                "Please enter a valid email address.",
                "is-error"
            );
            if (emailInput) emailInput.focus();
            return;
        }

        showFormNotice(
            `Preview ready for ${name} (${supportFor}). Enquiries are not stored or sent in this demo. You can also call 8918538488.`,
            "is-success"
        );

        contactForm.reset();
        if (choicePills.length > 0) {
            selectAudiencePill(choicePills[0]);
        }
    });
}
