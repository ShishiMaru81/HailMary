const express = require("express");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const ActivityLog = require("../models/ActivityLog");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();

function isPrivateHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "0.0.0.0" || h === "127.0.0.1" || h.startsWith("127.")) return true;
  // Basic private-range hostname checks (if user pastes raw IP)
  if (h.startsWith("10.")) return true;
  if (h.startsWith("192.168.")) return true;
  if (h.startsWith("169.254.")) return true;
  // 172.16.0.0 – 172.31.255.255
  const m = h.match(/^172\.(\d+)\./);
  if (m) {
    const n = Number(m[1]);
    if (n >= 16 && n <= 31) return true;
  }
  return false;
}

function normalizeUrls(urlsRaw) {
  const urls = Array.isArray(urlsRaw)
    ? urlsRaw.map(String)
    : String(urlsRaw || "")
        .split("\n")
        .map((s) => s.trim());
  const cleaned = urls
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, 8);

  const out = [];
  for (const u of cleaned) {
    let parsed;
    try {
      parsed = new URL(u);
    } catch (_e) {
      continue;
    }
    if (!["http:", "https:"].includes(parsed.protocol)) continue;
    if (isPrivateHost(parsed.hostname)) continue;
    out.push(parsed.toString());
  }
  return out;
}

function htmlToText(html) {
  const s = String(html || "");
  // remove script/style blocks
  const noScripts = s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  // strip tags
  const noTags = noScripts.replace(/<[^>]+>/g, " ");
  return noTags.replace(/\s+/g, " ").trim();
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeoutMs = 12000;
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "ShushthoAI/1.0 (+https://shushthoai.local)"
      }
    });
    const ct = String(resp.headers.get("content-type") || "");
    const raw = await resp.text();
    if (!resp.ok) return { url, ok: false, status: resp.status, contentType: ct, text: "" };
    const text = ct.includes("text/html") ? htmlToText(raw) : raw;
    return { url, ok: true, status: resp.status, contentType: ct, text: text.slice(0, 25000) };
  } catch (err) {
    return { url, ok: false, status: 0, contentType: "", text: "", error: err.message || "fetch failed" };
  } finally {
    clearTimeout(t);
  }
}

router.post("/hospital", aiQuotaRequired, async (req, res, next) => {
  try {
    const { neededServices, budgetBDT, district, urls } = req.body || {};
    if (!neededServices || !district || !urls) return res.status(400).json({ error: "Missing fields" });

    const urlList = normalizeUrls(urls);
    if (urlList.length === 0) return res.status(400).json({ error: "No valid URLs. Paste public http/https links." });

    const neededList = Array.isArray(neededServices)
      ? neededServices.map(String).slice(0, 30)
      : String(neededServices)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30);

    const pages = [];
    for (const u of urlList) pages.push(await fetchText(u));

    const system =
      "You are ShushthoAI. Extract hospital test/treatment prices from provided webpages (Bangladesh context). If a price is not explicitly found, say 'not found'. Do not guess. Output a clear recommendation and also list alternative options. Use BDT. Show sources with URLs.";
    const userPrompt = `User district: ${district}
User budget (BDT): ${budgetBDT || "N/A"}
Needed tests/treatments: ${neededList.join(", ")}

Web pages (extracted text, may be incomplete):
${JSON.stringify(
  pages.map((p) => ({ url: p.url, ok: p.ok, status: p.status, contentType: p.contentType, text: p.text.slice(0, 8000) })),
  null,
  2
)}

Task:
1) Build a table: Hospital/Provider, Service name, Price (BDT), Source URL
2) Calculate total cost for each provider for the user's needed services (only if all prices found; otherwise mark missing)
3) Recommend the best option (lowest total within budget; if budget missing, lowest total). Then list 2-3 alternatives.
Return in short bullet points + a compact table.`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.2 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.webscan_hospital", entityType: "User", entityId: req.user._id, meta: { urls: urlList } });
    res.json({ text, urlsUsed: urlList, fetched: pages.map((p) => ({ url: p.url, ok: p.ok, status: p.status })) });
  } catch (err) {
    next(err);
  }
});

router.post("/pharmacy", aiQuotaRequired, async (req, res, next) => {
  try {
    const { neededMedicines, district, urls } = req.body || {};
    if (!neededMedicines || !urls) return res.status(400).json({ error: "Missing fields" });

    const urlList = normalizeUrls(urls);
    if (urlList.length === 0) return res.status(400).json({ error: "No valid URLs. Paste public http/https links." });

    const neededList = Array.isArray(neededMedicines)
      ? neededMedicines.map(String).slice(0, 30)
      : String(neededMedicines)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30);

    const pages = [];
    for (const u of urlList) pages.push(await fetchText(u));

    const system =
      "You are ShushthoAI. Extract medicine prices from provided webpages (Bangladesh context). If a price is not explicitly found, say 'not found'. Do not guess. Recommend best option and show alternatives. Always add: Consult your doctor before taking any medication.";
    const userPrompt = `User district: ${district || "(not provided)"}
Needed medicines: ${neededList.join(", ")}

Web pages (extracted text, may be incomplete):
${JSON.stringify(
  pages.map((p) => ({ url: p.url, ok: p.ok, status: p.status, contentType: p.contentType, text: p.text.slice(0, 8000) })),
  null,
  2
)}

Task:
1) Build a table: Pharmacy/Provider, Medicine name, Unit price (BDT), Source URL
2) Calculate total cost for each provider for needed medicines (only if all prices found; otherwise mark missing)
3) Recommend best option (lowest total) and list alternatives.
End with: "Consult your doctor before taking any medication."`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.2 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.webscan_pharmacy", entityType: "User", entityId: req.user._id, meta: { urls: urlList } });
    res.json({ text, urlsUsed: urlList, fetched: pages.map((p) => ({ url: p.url, ok: p.ok, status: p.status })) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

