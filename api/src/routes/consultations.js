const express = require("express");
const Consultation = require("../models/Consultation");
const ActivityLog = require("../models/ActivityLog");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();

const EMERGENCY_KEYWORDS = [
  "chest pain",
  "unconscious",
  "heavy bleeding",
  "severe bleeding",
  "not breathing",
  "can't breathe",
  "stroke",
  "heart attack",
  "suicide",
  "overdose",
  // Bengali
  "বুকে ব্যথা",
  "অজ্ঞান",
  "রক্তপাত",
  "অনেক রক্ত",
  "শ্বাস নিতে পারছি না",
  "স্ট্রোক",
  "হার্ট অ্যাটাক",
  "আত্মহত্যা"
];

function detectEmergency(text) {
  const t = String(text || "").toLowerCase();
  return EMERGENCY_KEYWORDS.some((k) => t.includes(String(k).toLowerCase()));
}

router.get("/", async (req, res, next) => {
  try {
    const consultations = await Consultation.find({ userId: req.user._id }).sort({ updatedAt: -1 }).limit(50).lean();
    res.json({ consultations });
  } catch (err) {
    next(err);
  }
});

router.post("/start", async (req, res, next) => {
  try {
    const { topicTab } = req.body || {};
    if (!topicTab) return res.status(400).json({ error: "topicTab required" });

    const c = await Consultation.create({ userId: req.user._id, topicTab, messages: [] });
    await ActivityLog.create({ actorUserId: req.user._id, action: "consult.start", entityType: "Consultation", entityId: c._id });
    res.json({ consultation: c });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const c = await Consultation.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!c) return res.status(404).json({ error: "Not found" });
    res.json({ consultation: c });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/message", aiQuotaRequired, async (req, res, next) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: "Text required" });

    const c = await Consultation.findOne({ _id: req.params.id, userId: req.user._id });
    if (!c) return res.status(404).json({ error: "Not found" });

    const emergency = detectEmergency(text);
    c.emergencyFlag = c.emergencyFlag || emergency;
    c.messages.push({ role: "user", text });
    c.messages = c.messages.slice(-40);

    const system = `You are ShushthoAI Doctor Consultation assistant.
- Ask 1-2 short follow-up questions when needed.
- Suggest possible conditions (not a diagnosis), relevant tests, and which specialist to see.
- If emergency signs are present, strongly urge emergency care and show Bangladesh numbers: 999, 16000 (DGDA hotline).
- Always include this disclaimer at the end: "This is AI assistance. Please consult a real doctor for diagnosis."
Keep response concise and friendly.`;

    const convo = c.messages
      .map((m) => `${m.role === "user" ? "USER" : "AI"}: ${m.text}`)
      .join("\n")
      .slice(-8000);

    const aiText = await aiGenerateText({
      system,
      user: `Topic tab: ${c.topicTab}\nConversation so far:\n${convo}\n\nNow respond to the latest user message.`,
      temperature: 0.35
    });

    c.messages.push({ role: "ai", text: aiText });
    c.messages = c.messages.slice(-40);
    await c.save();

    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.consult", entityType: "Consultation", entityId: c._id });
    res.json({
      aiText,
      emergency: c.emergencyFlag,
      emergencyNumbers: c.emergencyFlag ? ["999", "16000"] : [],
      quota: req.aiUsage
    });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/doctor-summary", aiQuotaRequired, async (req, res, next) => {
  try {
    const c = await Consultation.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!c) return res.status(404).json({ error: "Not found" });

    const system = `Create a short consultation summary to share with a real doctor. Be factual. No diagnosis.`;
    const convo = (c.messages || []).map((m) => `${m.role}: ${m.text}`).join("\n").slice(-9000);

    const text = await aiGenerateText({
      system,
      user: `Conversation:\n${convo}\n\nReturn a structured summary:\n- Main symptoms\n- Duration\n- Red flags\n- Suggested tests\n- Suggested specialist`,
      temperature: 0.2
    });

    await Consultation.updateOne({ _id: c._id }, { $set: { lastSummary: text } });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.consult_summary", entityType: "Consultation", entityId: c._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

// Maternal health helpers
router.post("/maternal/clinic-finder", aiQuotaRequired, async (req, res, next) => {
  try {
    const { district } = req.body || {};
    if (!district) return res.status(400).json({ error: "district required" });

    const system = `You are ShushthoAI Maternal Clinic Finder for Bangladesh.
Give practical options in the user's district:
- District Hospital
- Maternal & Child Welfare Centre (MCWC)
- Upazila Health Complex
If specific facility names are unknown, say "District Hospital (district name)" etc.
Return bullet points with what to ask for and what to bring.`;
    const text = await aiGenerateText({ system, user: `District: ${district}`, temperature: 0.25 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.maternal_clinic_finder", entityType: "User", entityId: req.user._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
