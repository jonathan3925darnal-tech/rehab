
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

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
