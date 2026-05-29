const express = require("express");
const DoctorChat = require("../models/DoctorChat");
const User = require("../models/User");
const DoctorProfile = require("../models/DoctorProfile");
const ActivityLog = require("../models/ActivityLog");
const { doctorOnly } = require("../middleware/auth");

const router = express.Router();

async function getDoctorUser(doctorUserId) {
  const user = await User.findById(doctorUserId).lean();
  if (!user || user.role !== "doctor" || user.isActive === false) return null;
  const profile = await DoctorProfile.findOne({ userId: user._id, active: true }).lean();
  if (!profile) return null;
  return { user, profile };
}

// Patient starts a chat with a doctor
router.post("/start", async (req, res, next) => {
  try {
    const { doctorUserId } = req.body || {};
    if (!doctorUserId) return res.status(400).json({ error: "doctorUserId required" });

    const doctor = await getDoctorUser(doctorUserId);
    if (!doctor) return res.status(404).json({ error: "Doctor not found" });

    // one open chat per (user, doctor)
    let chat = await DoctorChat.findOne({ userId: req.user._id, doctorUserId, status: "open" });
    if (!chat) {
      chat = await DoctorChat.create({ userId: req.user._id, doctorUserId, messages: [] });
      await ActivityLog.create({ actorUserId: req.user._id, action: "doctor_chat.start", entityType: "DoctorChat", entityId: chat._id });
    }
    res.json({ chat });
  } catch (err) {
    next(err);
  }
});

// Patient list their chats
router.get("/my", async (req, res, next) => {
  try {
    const chats = await DoctorChat.find({ userId: req.user._id }).sort({ updatedAt: -1 }).limit(50).lean();
    res.json({ chats });
  } catch (err) {
    next(err);
  }
});

// Doctor list assigned chats
router.get("/assigned", doctorOnly, async (req, res, next) => {
  try {
    const chats = await DoctorChat.find({ doctorUserId: req.user._id }).sort({ updatedAt: -1 }).limit(80).lean();
    res.json({ chats });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const chat = await DoctorChat.findById(req.params.id).lean();
    if (!chat) return res.status(404).json({ error: "Not found" });
    const isParticipant = String(chat.userId) === String(req.user._id) || String(chat.doctorUserId) === String(req.user._id);
    if (!isParticipant) return res.status(403).json({ error: "Forbidden" });
    res.json({ chat });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/message", async (req, res, next) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: "text required" });

    const chat = await DoctorChat.findById(req.params.id);
    if (!chat) return res.status(404).json({ error: "Not found" });

    const isPatient = String(chat.userId) === String(req.user._id);
    const isDoctor = String(chat.doctorUserId) === String(req.user._id) && req.user.role === "doctor";
    if (!isPatient && !isDoctor) return res.status(403).json({ error: "Forbidden" });

    chat.messages.push({ role: isDoctor ? "doctor" : "user", text });
    chat.messages = chat.messages.slice(-60);
    await chat.save();

    await ActivityLog.create({
      actorUserId: req.user._id,
      action: isDoctor ? "doctor_chat.doctor_message" : "doctor_chat.user_message",
      entityType: "DoctorChat",
      entityId: chat._id
    });

    res.json({ chat });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/close", async (req, res, next) => {
  try {
    const chat = await DoctorChat.findById(req.params.id);
    if (!chat) return res.status(404).json({ error: "Not found" });

    const isParticipant = String(chat.userId) === String(req.user._id) || String(chat.doctorUserId) === String(req.user._id);
    if (!isParticipant) return res.status(403).json({ error: "Forbidden" });

    chat.status = "closed";
    await chat.save();
    await ActivityLog.create({ actorUserId: req.user._id, action: "doctor_chat.close", entityType: "DoctorChat", entityId: chat._id });
    res.json({ chat });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

