const express = require("express");
const Drug = require("../models/Drug");
const Pharmacy = require("../models/Pharmacy");
const ActivityLog = require("../models/ActivityLog");
const DrugAlert = require("../models/DrugAlert");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();

async function requirePharmacyOwner(req, res, next) {
  const pharmacy = await Pharmacy.findOne({ ownerUserId: req.user._id });
  if (!pharmacy) return res.status(403).json({ error: "You must register as a Pharmacy Partner first" });
  req.pharmacy = pharmacy;
  next();
}

router.post("/", requirePharmacyOwner, async (req, res, next) => {
  try {
    const { drugName, genericName, brandName, category, pricePerUnitBDT, unit, quantityAvailable } = req.body || {};
    if (!drugName || !category || pricePerUnitBDT === undefined) return res.status(400).json({ error: "Missing fields" });

    const drug = await Drug.create({
      pharmacyId: req.pharmacy._id,
      drugName,
      genericName: genericName || "",
      brandName: brandName || "",
      category,
      pricePerUnitBDT: Number(pricePerUnitBDT),
      unit: unit || "unit",
      quantityAvailable: Number(quantityAvailable || 0),
      lastUpdatedAt: new Date()
    });

    await ActivityLog.create({ actorUserId: req.user._id, action: "drug.add", entityType: "Drug", entityId: drug._id });
    res.json({ drug });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requirePharmacyOwner, async (req, res, next) => {
  try {
    const drug = await Drug.findOne({ _id: req.params.id, pharmacyId: req.pharmacy._id });
    if (!drug) return res.status(404).json({ error: "Not found" });

    const allowed = ["drugName", "genericName", "brandName", "category", "pricePerUnitBDT", "unit", "quantityAvailable"];
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) drug[k] = req.body[k];
    }
    drug.lastUpdatedAt = new Date();
    await drug.save();
    await ActivityLog.create({ actorUserId: req.user._id, action: "drug.update", entityType: "Drug", entityId: drug._id });
    res.json({ drug });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", requirePharmacyOwner, async (req, res, next) => {
  try {
    const drug = await Drug.findOne({ _id: req.params.id, pharmacyId: req.pharmacy._id });
    if (!drug) return res.status(404).json({ error: "Not found" });
    await Drug.deleteOne({ _id: drug._id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "drug.delete", entityType: "Drug", entityId: drug._id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get("/search", async (req, res, next) => {
  try {
    const { q, district, min, max, inStock, category } = req.query;
    const drugFilter = {};
    if (q) drugFilter.$text = { $search: String(q) };
    if (category) drugFilter.category = String(category);
    if (min || max) {
      drugFilter.pricePerUnitBDT = {};
      if (min) drugFilter.pricePerUnitBDT.$gte = Number(min);
      if (max) drugFilter.pricePerUnitBDT.$lte = Number(max);
    }
    if (String(inStock) === "1") drugFilter.quantityAvailable = { $gt: 0 };

    // join with approved pharmacies (and district filter)
    const pipeline = [
      { $match: drugFilter },
      {
        $lookup: {
          from: "pharmacies",
          localField: "pharmacyId",
          foreignField: "_id",
          as: "pharmacy"
        }
      },
      { $unwind: "$pharmacy" },
      { $match: { "pharmacy.approved": true, ...(district ? { "pharmacy.district": String(district) } : {}) } },
      { $limit: 200 }
    ];

    const results = await Drug.aggregate(pipeline);
    res.json({ results });
  } catch (err) {
    next(err);
  }
});

// Out-of-stock notification system (MVP): users can save alerts; actual push/email can be added later.
router.get("/alerts", async (req, res, next) => {
  try {
    const alerts = await DrugAlert.find({ userId: req.user._id, active: true }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ alerts });
  } catch (err) {
    next(err);
  }
});

router.post("/alerts", async (req, res, next) => {
  try {
    const { drugQuery, district } = req.body || {};
    if (!drugQuery) return res.status(400).json({ error: "drugQuery required" });
    const alert = await DrugAlert.create({ userId: req.user._id, drugQuery, district: district || "" });
    await ActivityLog.create({ actorUserId: req.user._id, action: "drug.alert_create", entityType: "DrugAlert", entityId: alert._id });
    res.json({ alert });
  } catch (err) {
    next(err);
  }
});

router.delete("/alerts/:id", async (req, res, next) => {
  try {
    await DrugAlert.updateOne({ _id: req.params.id, userId: req.user._id }, { $set: { active: false } });
    await ActivityLog.create({ actorUserId: req.user._id, action: "drug.alert_delete", entityType: "DrugAlert", entityId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/ai/cheapest", aiQuotaRequired, async (req, res, next) => {
  try {
    const { drugName, district } = req.body || {};
    if (!drugName) return res.status(400).json({ error: "drugName required" });

    const matches = await Drug.aggregate([
      { $match: { $text: { $search: String(drugName) } } },
      {
        $lookup: {
          from: "pharmacies",
          localField: "pharmacyId",
          foreignField: "_id",
          as: "pharmacy"
        }
      },
      { $unwind: "$pharmacy" },
      { $match: { "pharmacy.approved": true, ...(district ? { "pharmacy.district": String(district) } : {}) } },
      { $sort: { pricePerUnitBDT: 1 } },
      { $limit: 20 }
    ]);

    const system = `You are ShushthoAI Pharmacy Price Finder for Bangladesh. Recommend cheapest in-stock option, suggest cheaper generic alternatives if possible, and always add: "Consult your doctor before taking any medication".`;
    const userPrompt = `User district: ${district || "(any)"}
Drug query: ${drugName}
Matching inventory (JSON):
${JSON.stringify(matches, null, 2)}

Return:
- Cheapest option (pharmacy name, price, availability)
- Cheaper generic alternatives
- 1-2 safety notes
`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.3 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.drug_cheapest", entityType: "User", entityId: req.user._id });
    res.json({ text, matches, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

router.post("/ai/advisor", aiQuotaRequired, async (req, res, next) => {
  try {
    const { drugName } = req.body || {};
    if (!drugName) return res.status(400).json({ error: "drugName required" });

    const system = `You are ShushthoAI Drug Advisor. Explain what the drug is, common uses, common side effects, and whether a cheaper generic might exist in Bangladesh. Do not provide dosage. Always add: "Consult your doctor before taking any medication".`;
    const text = await aiGenerateText({ system, user: `Drug name: ${drugName}` });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.drug_advisor", entityType: "User", entityId: req.user._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

// Manual compare: user pastes medicine prices, AI suggests best option
// body: { neededMedicines, district, dataText }
router.post("/ai-compare-manual", aiQuotaRequired, async (req, res, next) => {
  try {
    const { neededMedicines, district, dataText } = req.body || {};
    if (!neededMedicines || !dataText) return res.status(400).json({ error: "Missing fields" });

    const neededList = Array.isArray(neededMedicines)
      ? neededMedicines.map(String).slice(0, 30)
      : String(neededMedicines)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30);

    const lines = String(dataText)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 400);

    const parsed = lines
      .map((l) => {
        // Format: pharmacy|medicine|price|inStock(optional 0/1)|district(optional)
        const parts = l.split("|").map((x) => x.trim());
        const [pharmacyName, medicineName, priceRaw, inStockRaw, districtRaw] = parts;
        const price = Number(priceRaw);
        if (!pharmacyName || !medicineName || !Number.isFinite(price)) return null;
        const inStock = inStockRaw === undefined ? null : !(String(inStockRaw) === "0" || String(inStockRaw).toLowerCase() === "false");
        return { pharmacyName, medicineName, pricePerUnitBDT: price, inStock, district: districtRaw || "" };
      })
      .filter(Boolean);

    const system =
      "You are ShushthoAI Pharmacy Price Comparator for Bangladesh. Based on the pasted price list, suggest the cheapest reliable option in the user's district (if provided) and suggest generic alternatives when appropriate. Always add: Consult your doctor before taking any medication.";
    const userPrompt = `User district: ${district || "(any)"}
Needed medicines: ${neededList.join(", ")}

Manual price list entries (JSON):
${JSON.stringify(parsed, null, 2)}

Task:
1) Best pharmacy choice (or top 2) that covers most medicines with lowest total cost
2) Estimated total cost (show calculation)
3) If out-of-stock, suggest nearest/next best
4) Generic alternatives notes (no dosage)
End with: "Consult your doctor before taking any medication."`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.25 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.drug_compare_manual", entityType: "User", entityId: req.user._id });
    res.json({ text, parsedCount: parsed.length, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
