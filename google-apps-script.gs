/**
 * Google Apps Script Web App for Sikkim Union Recovery Society enquiry form.
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this code into Code.gs and save.
 * 3. (Optional) Project Settings -> Script Properties -> add WEBHOOK_SECRET
 *    matching GOOGLE_SHEETS_WEBHOOK_SECRET in your server .env file.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ending in /exec) into .env as GOOGLE_SHEETS_WEBHOOK_URL.
 */

const SHEET_NAME = "Inquiries";
const HEADERS = ["Submitted At", "Enquiry For", "Name", "Email", "Phone", "Message"];

function jsonResponse(payload) {
    return ContentService
        .createTextOutput(JSON.stringify(payload))
        .setMimeType(ContentService.MimeType.JSON);
}

function escapeSheetFormula(value) {
    const str = String(value ?? "").trim();
    if (!str) return "";
    return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

function parsePayload(e) {
    if (e && e.postData && e.postData.contents) {
        try {
            return JSON.parse(e.postData.contents);
        } catch (err) {
            // Fall back to form parameters if body is URL-encoded.
        }
    }
    return (e && e.parameter) || {};
}

function getOrInitializeSheet(ss) {
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
    if (sheet.getLastRow() === 0) {
        sheet.appendRow(HEADERS);
        sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
        sheet.setFrozenRows(1);
    }
    return sheet;
}

function doGet() {
    return jsonResponse({ ok: true, service: "rehab-inquiry-webhook" });
}

function doPost(e) {
    const lock = LockService.getScriptLock();
    try {
        lock.waitLock(10000);

        const payload = parsePayload(e);
        const expectedSecret = PropertiesService
            .getScriptProperties()
            .getProperty("WEBHOOK_SECRET");

        if (expectedSecret && payload.secret !== expectedSecret) {
            return jsonResponse({ ok: false, error: "Unauthorized" });
        }

        const supportFor = String(payload.supportFor || "").trim();
        const name = String(payload.name || "").trim();
        const email = String(payload.email || "").trim();
        const phone = String(payload.phone || "").trim();
        if (!supportFor || !name || !email || !phone) {
            return jsonResponse({
                ok: false,
                error: "Enquiry type, name, email, and phone number are required."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
            return jsonResponse({ ok: false, error: "Please enter a valid email address." });
        }

        const ss = SpreadsheetApp.getActiveSpreadsheet();
        const sheet = getOrInitializeSheet(ss);
        const timezone = ss.getSpreadsheetTimeZone() || "Asia/Kolkata";
        const submittedDate = payload.submittedAt ? new Date(payload.submittedAt) : new Date();
        const safeDate = Number.isNaN(submittedDate.getTime()) ? new Date() : submittedDate;
        const formattedTimestamp = Utilities.formatDate(safeDate, timezone, "yyyy-MM-dd HH:mm:ss");

        sheet.appendRow([
            formattedTimestamp,
            escapeSheetFormula(supportFor),
            escapeSheetFormula(name),
            escapeSheetFormula(email),
            escapeSheetFormula(phone),
            escapeSheetFormula(payload.message || "")
        ]);

        return jsonResponse({ ok: true });
    } catch (err) {
        return jsonResponse({
            ok: false,
            error: err && err.message ? err.message : "Failed to save enquiry."
        });
    } finally {
        try {
            lock.releaseLock();
        } catch (releaseErr) {
            // Lock may not have been acquired.
        }
    }
}
