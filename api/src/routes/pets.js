const express = require("express");
const multer = require("multer");

const PetAdoption = require("../models/PetAdoption");
const ActivityLog = require("../models/ActivityLog");
const { uploadBuffer } = require("../lib/gridfs");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

router.get("/adoptions", async (req, res, next) => {
  try {
    const { district, petType, ageMaxMonths, vaccinated } = req.query;
    const filter = { status: "available" };
    if (district) filter.district = String(district);
    if (petType) filter.petType = String(petType);
    if (ageMaxMonths) filter.ageMonths = { $lte: Number(ageMaxMonths) };
    if (String(vaccinated) === "1") filter.vaccinated = true;

    const posts = await PetAdoption.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

router.post("/adoptions", upload.single("photo"), async (req, res, next) => {
  try {
    const { petType, ageMonths, breed, district, locationDetails, vaccinated, healthStatus, reasonForAdoption, contact } =
      req.body || {};
    if (!petType || !district || !contact) return res.status(400).json({ error: "Missing fields" });

    let photoFileId;
    if (req.file) {
      const file = await uploadBuffer({
        buffer: req.file.buffer,
        filename: `pet_${req.user._id}_${Date.now()}`,
        contentType: req.file.mimetype
      });
      photoFileId = file._id;
    }

    const post = await PetAdoption.create({
      posterUserId: req.user._id,
      petType,
      ageMonths: Number(ageMonths || 0),
      breed: breed || "",
      district,
      locationDetails: locationDetails || "",
      vaccinated: String(vaccinated) === "true" || vaccinated === true,
      healthStatus: healthStatus || "",
      reasonForAdoption: reasonForAdoption || "",
      photoFileId,
      contact
    });

    await ActivityLog.create({ actorUserId: req.user._id, action: "pet.adoption_post", entityType: "PetAdoption", entityId: post._id });
    res.json({ post });
  } catch (err) {
    next(err);
  }
});

router.post("/ai/pet-advisor", aiQuotaRequired, async (req, res, next) => {
  try {
    const { monthlyBudgetBDT, livingSituation, district, familySize, experience } = req.body || {};
    if (!monthlyBudgetBDT || !livingSituation || !district) return res.status(400).json({ error: "Missing fields" });

    const system = `You are ShushthoAI Pet Care Advisor for Bangladesh. Recommend a suitable pet type, estimated monthly cost breakdown, care requirements, and notes about local vet availability. Be practical and kind.`;
    const userPrompt = `Monthly budget (BDT): ${monthlyBudgetBDT}
Living situation: ${livingSituation}
District: ${district}
Family size: ${familySize || "N/A"}
Experience with pets: ${experience || "N/A"}`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.35 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.pet_advisor", entityType: "User", entityId: req.user._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

router.post("/ai/adoption-match", aiQuotaRequired, async (req, res, next) => {
  try {
    const { district, monthlyBudgetBDT, lifestyle, petPreference } = req.body || {};
    const posts = await PetAdoption.find({
      status: "available",
      ...(district ? { district: String(district) } : {})
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const system = `You are ShushthoAI Adoption Matcher. Match adopter preferences with available pets. Provide top 3 matches with reasons.`;
    const userPrompt = `Adopter district: ${district || "(any)"}
Monthly budget (BDT): ${monthlyBudgetBDT || "N/A"}
Lifestyle: ${lifestyle || "N/A"}
Preference: ${petPreference || "N/A"}

Available pets JSON:
${JSON.stringify(posts, null, 2)}`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.35 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.adoption_match", entityType: "User", entityId: req.user._id });
    res.json({ text, posts, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
