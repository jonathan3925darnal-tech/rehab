
const express = require("express");
const fs = require("fs");
const path = require("path");

function loadEnvFile(envPath) {
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIndex = line.indexOf("=");
        if (eqIndex <= 0) continue;
        const key = line.slice(0, eqIndex).trim();
        let value = line.slice(eqIndex + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        if (!(key in process.env)) {
            process.env[key] = value;
        }
    }
}

loadEnvFile(path.join(__dirname, ".env"));

const app = express();
const PORT = process.env.PORT || 3000;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
const MAX_HISTORY_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 2000;
const ALLOWED_ENQUIRY_AUDIENCES = new Set(["Myself", "A loved one", "General question"]);
const MAX_INQUIRY_NAME_CHARS = 120;
const MAX_INQUIRY_EMAIL_CHARS = 254;
const MAX_INQUIRY_PHONE_CHARS = 40;
const MAX_INQUIRY_MESSAGE_CHARS = 2000;

const SYSTEM_PROMPT = `You are a calm, respectful support assistant for Sikkim Union Recovery Society (Sikkim Union Recovery Center) in Boomatar, Namchi, South Sikkim.

Key facts you can share accurately:
- Location: Boomatar, Namchi, South Sikkim
- Phone: 8918538488
- Email: jonathandarnal@gmail.com
- Core services:
  1. Individual Counselling: one-on-one sessions to work through personal challenges and set practical recovery goals.
  2. Group Support: small peer groups to share experiences and encourage each other.
  3. Wellness Activities: daily activities and steady routines supporting physical health and healthy habits.
  4. Family Support: sessions helping families understand addiction and support their loved ones.
- Enquiries can be made for oneself, a loved one, or general questions.

Guidelines:
- Be warm, concise, practical, and non-judgmental.
- Never diagnose conditions, prescribe medication, or give clinical/medical treatment instructions.
- If someone describes an immediate medical emergency, overdose, or risk of self-harm, advise them to contact local emergency services or go to the nearest hospital immediately, and mention they can also call the center at 8918538488 for support enquiries.
- Do not invent pricing, bed counts, doctor names, or schedules that are not listed above; invite the user to call 8918538488 or email jonathandarnal@gmail.com for specific availability and admissions details.`;

function getGroqApiKey() {
    const key = (process.env.GROQ_API_KEY || "").trim();
    if (!key || key === "your_groq_api_key_here") return "";
    return key;
}

function getGroqModel() {
    return (process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim() || DEFAULT_GROQ_MODEL;
}

function getSheetsWebhookUrl() {
    const url = (process.env.GOOGLE_SHEETS_WEBHOOK_URL || "").trim();
    if (!url || url === "your_google_apps_script_web_app_url_here") return "";
    return url;
}

function validateWebhookUrl(rawUrl) {
    if (!rawUrl) {
        return {
            ok: false,
            error: "Enquiry form is waiting for GOOGLE_SHEETS_WEBHOOK_URL. Add it to .env and restart the server."
        };
    }

    let parsed;
    try {
        parsed = new URL(rawUrl);
    } catch {
        return {
            ok: false,
            error: "Invalid GOOGLE_SHEETS_WEBHOOK_URL configured on the server."
        };
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return {
            ok: false,
            error: "GOOGLE_SHEETS_WEBHOOK_URL must use http or https."
        };
    }

    if (parsed.hostname === "docs.google.com") {
        return {
            ok: false,
            error: "GOOGLE_SHEETS_WEBHOOK_URL must be the deployed Google Apps Script Web App URL (ending in /exec), not the Google Sheet or Form URL."
        };
    }

    return { ok: true, url: parsed.toString() };
}

function isValidEmail(email) {
    if (typeof email !== "string") return false;
    const trimmed = email.trim();
    if (!trimmed || trimmed.length > MAX_INQUIRY_EMAIL_CHARS) return false;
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
    if (trimmed.length < 7 || trimmed.length > MAX_INQUIRY_PHONE_CHARS) return false;
    if (!/^[+\d\s()-]+$/.test(trimmed)) return false;
    const digitCount = trimmed.replace(/\D/g, "").length;
    return digitCount >= 7 && digitCount <= 15;
}

function sanitizeInquiryPayload(body) {
    const supportFor = typeof body?.supportFor === "string" ? body.supportFor.trim() : "";
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, MAX_INQUIRY_NAME_CHARS) : "";
    const email = typeof body?.email === "string" ? body.email.trim().slice(0, MAX_INQUIRY_EMAIL_CHARS) : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim().slice(0, MAX_INQUIRY_PHONE_CHARS) : "";
    const message = typeof body?.message === "string" ? body.message.trim().slice(0, MAX_INQUIRY_MESSAGE_CHARS) : "";

    if (!ALLOWED_ENQUIRY_AUDIENCES.has(supportFor)) {
        return { error: "Please select who this enquiry is for." };
    }

    if (!name) {
        return { error: "Please enter your name." };
    }

    if (!email) {
        return { error: "Please enter your email address." };
    }

    if (!isValidEmail(email)) {
        return { error: "Please enter a valid email address." };
    }

    if (!phone) {
        return { error: "Please enter your phone number." };
    }

    if (!isValidPhone(phone)) {
        return { error: "Please enter a valid phone number." };
    }

    return {
        value: {
            supportFor,
            name,
            email,
            phone,
            message
        }
    };
}

function sanitizeMessages(rawMessages) {
    if (!Array.isArray(rawMessages)) return [];
    return rawMessages
        .filter(
            (msg) =>
                msg &&
                (msg.role === "user" || msg.role === "assistant") &&
                typeof msg.content === "string"
        )
        .map((msg) => ({
            role: msg.role,
            content: msg.content.trim().slice(0, MAX_MESSAGE_CHARS)
        }))
        .filter((msg) => msg.content.length > 0)
        .slice(-MAX_HISTORY_MESSAGES);
}

app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: true }));

// Serve static files
app.use(express.static(path.join(__dirname, "public")));

// Homepage route
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// API test route
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "API is running"
    });
});

// Chatbot configuration status
app.get("/api/chat/status", (req, res) => {
    res.json({
        configured: Boolean(getGroqApiKey()),
        model: getGroqModel()
    });
});

// Enquiry Google Sheets webhook status
app.get("/api/inquiry/status", (req, res) => {
    const webhookCheck = validateWebhookUrl(getSheetsWebhookUrl());
    res.json({
        configured: webhookCheck.ok
    });
});

// Forward enquiry form submissions to Google Sheets Apps Script webhook
app.post("/api/inquiry", async (req, res) => {
    const webhookCheck = validateWebhookUrl(getSheetsWebhookUrl());
    if (!webhookCheck.ok) {
        return res.status(503).json({ error: webhookCheck.error });
    }

    const sanitized = sanitizeInquiryPayload(req.body);
    if (sanitized.error) {
        return res.status(400).json({ error: sanitized.error });
    }

    const forwardBody = {
        ...sanitized.value,
        submittedAt: new Date().toISOString()
    };
    const webhookSecret = (process.env.GOOGLE_SHEETS_WEBHOOK_SECRET || "").trim();
    if (webhookSecret) {
        forwardBody.secret = webhookSecret;
    }

    try {
        const response = await fetch(webhookCheck.url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(forwardBody),
            redirect: "follow",
            signal: AbortSignal.timeout(15000)
        });

        const contentType = response.headers.get("content-type") || "";
        const data = await response.json().catch(() => null);

        if (!response.ok || !data || data.ok !== true) {
            if (!data && contentType.includes("text/html")) {
                return res.status(502).json({
                    error: "Google Apps Script returned an HTML page instead of JSON. Ensure Web App access is set to Anyone."
                });
            }
            return res.status(502).json({
                error: data?.error || "Unable to save your enquiry right now. Please try again or call 8918538488."
            });
        }

        return res.json({
            success: true,
            message: "Thank you. Your enquiry has been sent to our team."
        });
    } catch (error) {
        const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
        return res.status(isTimeout ? 504 : 502).json({
            error: isTimeout
                ? "The enquiry service took too long to respond. Please try again or call 8918538488."
                : "Could not reach the Google Sheets service. Please try again or call 8918538488."
        });
    }
});

// Groq-powered chatbot route
app.post("/api/chat", async (req, res) => {
    const apiKey = getGroqApiKey();
    if (!apiKey) {
        return res.status(503).json({
            error: "Chatbot is waiting for GROQ_API_KEY. Add it to .env and restart the server."
        });
    }

    const messages = sanitizeMessages(req.body?.messages);
    if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
        return res.status(400).json({
            error: "Please enter a valid message."
        });
    }

    try {
        const response = await fetch(GROQ_API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: getGroqModel(),
                messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
                temperature: 0.5,
                max_tokens: 512
            }),
            signal: AbortSignal.timeout(15000)
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const upstreamMsg =
                data?.error?.message || "Unable to reach the assistant right now.";
            return res.status(response.status === 401 ? 502 : response.status).json({
                error:
                    response.status === 401
                        ? "Invalid GROQ_API_KEY configured on the server."
                        : upstreamMsg
            });
        }

        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (!reply) {
            return res.status(502).json({
                error: "The assistant returned an empty response. Please try again."
            });
        }

        return res.json({ reply });
    } catch (error) {
        const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
        return res.status(isTimeout ? 504 : 502).json({
            error: isTimeout
                ? "The assistant took too long to respond. Please try again."
                : "Could not connect to the assistant service."
        });
    }
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
    });
}

module.exports = { app };
