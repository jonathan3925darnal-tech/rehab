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


// Enquiry form submission to Google Sheets via /api/inquiry
const contactForm = document.getElementById("contactForm");
const contactSubmit = document.getElementById("contactSubmit");
const formNotice = document.getElementById("formNotice");
const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const phoneInput = document.getElementById("phone");
const messageInput = document.getElementById("message");
const nameError = document.getElementById("nameError");
const emailError = document.getElementById("emailError");
const phoneError = document.getElementById("phoneError");
const ALLOWED_ENQUIRY_AUDIENCES = new Set(["Myself", "A loved one", "General question"]);
let isSubmittingInquiry = false;

function isValidEmail(email) {
    if (typeof email !== "string") return false;
    const trimmed = email.trim();
    if (!trimmed || trimmed.length > 254) return false;
    const parts = trimmed.split("@");
    if (parts.length !== 2) return false;

    const [local, domain] = parts;
    if (!local || local.length > 64 || !domain || domain.length > 253) return false;
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
    if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;

    const labels = domain.split(".");
    if (labels.length < 2) return false;
    const tld = labels[labels.length - 1];
    if (!/^[a-zA-Z]{2,}$/.test(tld)) return false;

    return labels.every((label) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label));
}

function isValidPhone(phone) {
    if (typeof phone !== "string") return false;
    const trimmed = phone.trim();
    if (trimmed.length < 7 || trimmed.length > 40) return false;
    if (!/^[+\d\s()-]+$/.test(trimmed)) return false;
    const digitCount = trimmed.replace(/\D/g, "").length;
    return digitCount >= 7 && digitCount <= 15;
}

function showFormNotice(message, type) {
    if (!formNotice) return;
    formNotice.textContent = message;
    formNotice.classList.remove("is-success", "is-error");
    if (type) {
        formNotice.classList.add(type);
    }
}

function setFieldError(inputEl, errorEl, message) {
    if (errorEl) {
        errorEl.textContent = message || "";
    }
    if (inputEl) {
        inputEl.classList.toggle("is-invalid", Boolean(message));
        inputEl.setAttribute("aria-invalid", message ? "true" : "false");
    }
}

function validateNameField() {
    const value = nameInput ? nameInput.value.trim() : "";
    const message = value ? "" : "Please enter your name.";
    setFieldError(nameInput, nameError, message);
    return !message;
}

function validateEmailField() {
    const value = emailInput ? emailInput.value.trim() : "";
    let message = "";
    if (!value) {
        message = "Please enter your email address.";
    } else if (!isValidEmail(value)) {
        message = "Please enter a valid email address (e.g. name@example.com).";
    }
    setFieldError(emailInput, emailError, message);
    return !message;
}

function validatePhoneField() {
    const value = phoneInput ? phoneInput.value.trim() : "";
    let message = "";
    if (!value) {
        message = "Please enter your phone number.";
    } else if (!isValidPhone(value)) {
        message = "Please enter a valid phone number.";
    }
    setFieldError(phoneInput, phoneError, message);
    return !message;
}

function clearAllFieldErrors() {
    setFieldError(nameInput, nameError, "");
    setFieldError(emailInput, emailError, "");
    setFieldError(phoneInput, phoneError, "");
}

const validatedFields = [
    { input: nameInput, validate: validateNameField, validateOnNonEmptyBlur: false },
    { input: emailInput, validate: validateEmailField, validateOnNonEmptyBlur: true },
    { input: phoneInput, validate: validatePhoneField, validateOnNonEmptyBlur: true }
];

validatedFields.forEach(({ input, validate, validateOnNonEmptyBlur }) => {
    if (!input) return;
    input.addEventListener("input", () => {
        if (input.classList.contains("is-invalid")) {
            validate();
        }
    });
    input.addEventListener("blur", () => {
        if (validateOnNonEmptyBlur && input.value.trim()) {
            validate();
        }
    });
});

if (contactForm) {
    contactForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isSubmittingInquiry) return;

        const nameOk = validateNameField();
        const emailOk = validateEmailField();
        const phoneOk = validatePhoneField();
        const supportFor = supportForInput ? supportForInput.value.trim() : "";
        const supportForOk = ALLOWED_ENQUIRY_AUDIENCES.has(supportFor);

        if (!nameOk || !emailOk || !phoneOk || !supportForOk) {
            if (!supportForOk) {
                showFormNotice("Please select who this enquiry is for.", "is-error");
            } else {
                const firstInvalidError = [nameError, emailError, phoneError].find(
                    (el) => el && el.textContent
                );
                const invalidCount = [nameOk, emailOk, phoneOk].filter((ok) => !ok).length;
                showFormNotice(
                    invalidCount === 1 && firstInvalidError
                        ? firstInvalidError.textContent
                        : "Please complete all required fields with valid details.",
                    "is-error"
                );
            }

            const firstInvalidInput = [
                { ok: nameOk, el: nameInput },
                { ok: emailOk, el: emailInput },
                { ok: phoneOk, el: phoneInput }
            ].find((item) => !item.ok && item.el);
            if (firstInvalidInput) {
                firstInvalidInput.el.focus();
            }
            return;
        }

        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        const phone = phoneInput.value.trim();
        const message = messageInput ? messageInput.value.trim() : "";

        isSubmittingInquiry = true;
        showFormNotice("", "");
        if (contactSubmit) {
            contactSubmit.disabled = true;
            contactSubmit.textContent = "Sending...";
        }

        try {
            const res = await fetch("/api/inquiry", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    supportFor,
                    name,
                    email,
                    phone,
                    message
                })
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                showFormNotice(
                    data.error || "Unable to send your enquiry right now. Please try again or call 8918538488.",
                    "is-error"
                );
                return;
            }

            showFormNotice(
                `Thank you, ${name}. Your enquiry (${supportFor}) has been sent to our team. You can also call 8918538488.`,
                "is-success"
            );

            contactForm.reset();
            clearAllFieldErrors();
            if (choicePills.length > 0) {
                selectAudiencePill(choicePills[0]);
            }
        } catch {
            showFormNotice(
                "Network error sending your enquiry. Please try again or call 8918538488.",
                "is-error"
            );
        } finally {
            isSubmittingInquiry = false;
            if (contactSubmit) {
                contactSubmit.disabled = false;
                contactSubmit.textContent = "Send Enquiry";
            }
        }
    });
}


// Support Chatbot Widget
const chatbotToggle = document.getElementById("chatbotToggle");
const chatbotPanel = document.getElementById("chatbotPanel");
const chatbotClose = document.getElementById("chatbotClose");
const chatbotStatusBanner = document.getElementById("chatbotStatusBanner");
const chatbotMessages = document.getElementById("chatbotMessages");
const chatbotSuggestions = document.getElementById("chatbotSuggestions");
const chatbotForm = document.getElementById("chatbotForm");
const chatbotInput = document.getElementById("chatbotInput");
const chatbotSend = document.getElementById("chatbotSend");

if (
    chatbotToggle &&
    chatbotPanel &&
    chatbotMessages &&
    chatbotForm &&
    chatbotInput &&
    chatbotSend
) {
    const chatHistory = [];
    let isSending = false;
    let statusChecked = false;

    function scrollMessagesToBottom() {
        chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
    }

    function appendMessage(role, text, extraClass = "") {
        const bubble = document.createElement("div");
        bubble.className = `chat-msg chat-msg-${role}${extraClass ? ` ${extraClass}` : ""}`;
        const p = document.createElement("p");
        p.textContent = text;
        bubble.appendChild(p);
        chatbotMessages.appendChild(bubble);
        scrollMessagesToBottom();
        return bubble;
    }

    function autoResizeInput() {
        chatbotInput.style.height = "auto";
        chatbotInput.style.height = `${Math.min(chatbotInput.scrollHeight, 104)}px`;
    }

    async function checkChatStatus() {
        if (statusChecked || !chatbotStatusBanner) return;
        statusChecked = true;
        try {
            const res = await fetch("/api/chat/status");
            if (!res.ok) return;
            const data = await res.json();
            if (!data.configured) {
                chatbotStatusBanner.textContent =
                    "Chatbot needs a GROQ_API_KEY in .env on the server before it can reply.";
                chatbotStatusBanner.hidden = false;
            } else {
                chatbotStatusBanner.hidden = true;
            }
        } catch {
            // Ignore transient status check errors; /api/chat handles errors directly.
        }
    }

    function setChatOpen(open) {
        chatbotPanel.hidden = !open;
        chatbotToggle.setAttribute("aria-expanded", String(open));
        if (open) {
            checkChatStatus();
            chatbotInput.focus();
            scrollMessagesToBottom();
        }
    }

    async function sendMessage(rawText) {
        const text = rawText.trim();
        if (!text || isSending) return;

        isSending = true;
        chatbotSend.disabled = true;
        if (chatbotSuggestions) {
            chatbotSuggestions.hidden = true;
        }

        appendMessage("user", text);
        chatHistory.push({ role: "user", content: text });
        chatbotInput.value = "";
        autoResizeInput();

        const typingBubble = appendMessage("assistant", "Thinking...", "chat-msg-typing");

        try {
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: chatHistory })
            });

            const data = await res.json().catch(() => ({}));
            typingBubble.remove();

            if (!res.ok || !data.reply) {
                chatHistory.pop();
                appendMessage(
                    "error",
                    data.error || "Unable to get a response right now. You can also call 8918538488."
                );
                return;
            }

            chatHistory.push({ role: "assistant", content: data.reply });
            appendMessage("assistant", data.reply);
            if (chatbotStatusBanner) {
                chatbotStatusBanner.hidden = true;
            }
        } catch {
            typingBubble.remove();
            chatHistory.pop();
            appendMessage(
                "error",
                "Network error reaching the assistant. Please try again or call 8918538488."
            );
        } finally {
            isSending = false;
            chatbotSend.disabled = false;
            chatbotInput.focus();
        }
    }

    chatbotToggle.addEventListener("click", () => {
        setChatOpen(chatbotPanel.hidden);
    });

    if (chatbotClose) {
        chatbotClose.addEventListener("click", () => {
            setChatOpen(false);
            chatbotToggle.focus();
        });
    }

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !chatbotPanel.hidden) {
            setChatOpen(false);
            chatbotToggle.focus();
        }
    });

    if (chatbotSuggestions) {
        chatbotSuggestions.querySelectorAll(".chat-chip").forEach((chip) => {
            chip.addEventListener("click", () => {
                const prompt = chip.dataset.prompt || chip.textContent || "";
                sendMessage(prompt);
            });
        });
    }

    chatbotInput.addEventListener("input", autoResizeInput);

    chatbotInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            sendMessage(chatbotInput.value);
        }
    });

    chatbotForm.addEventListener("submit", (event) => {
        event.preventDefault();
        sendMessage(chatbotInput.value);
    });
}
