const express = require("express");
const HospitalTest = require("../models/HospitalTest");
const ActivityLog = require("../models/ActivityLog");
const { authRequired, adminOnly } = require("../middleware/auth");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();

function estimateDistanceKm(userDistrict, hospitalDistrict) {
  if (!userDistrict || !hospitalDistrict) return null;
  if (String(userDistrict).toLowerCase() === String(hospitalDistrict).toLowerCase()) return 0;
  // Simple heuristic (placeholder). Real geo would need coordinates.
  return 80;
}

router.get("/search", async (req, res, next) => {
  try {
    const { q, district, min, max, type, sort, serviceType } = req.query;

    const filter = { approved: true };
    if (q) filter.$text = { $search: String(q) };
    if (district) filter.district = String(district);
    if (type) filter.hospitalType = String(type);
    if (serviceType) filter.serviceType = String(serviceType);
    if (min || max) {
      filter.priceBDT = {};
      if (min) filter.priceBDT.$gte = Number(min);
      if (max) filter.priceBDT.$lte = Number(max);
    }

    let query = HospitalTest.find(filter);
    if (q) query = query.sort({ score: { $meta: "textScore" } });

    const results = await query.limit(200).lean();

    const enriched = results.map((r) => ({
      ...r,
      distanceKm: estimateDistanceKm(req.user?.district, r.district),
      communityRating: 4.2 // placeholder (could be computed from review model)
    }));

    const sorted = [...enriched];
    if (sort === "price") sorted.sort((a, b) => a.priceBDT - b.priceBDT);
    if (sort === "rating") sorted.sort((a, b) => (b.communityRating || 0) - (a.communityRating || 0));
    if (sort === "distance") sorted.sort((a, b) => (a.distanceKm || 9999) - (b.distanceKm || 9999));

    return res.json({ results: sorted });
  } catch (err) {
    next(err);
  }
});

// Everything below requires auth (AI quota) and/or admin.
router.use(authRequired);

router.post("/", async (req, res, next) => {
  try {
    // Admin can add single row (test or treatment).
    const { hospitalName, hospitalType, district, address, testName, priceBDT, available, serviceType } = req.body || {};
    if (!hospitalName || !district || !testName || priceBDT === undefined) {
      return res.status(400).json({ error: "Missing fields" });
    }
    // Only admin can create directly (everyone can view).
    if (req.user.email !== (process.env.ADMIN_EMAIL || "admin@shushthoai.com")) {
      return res.status(403).json({ error: "Admin only" });
    }
    const approved = true;

    const doc = await HospitalTest.create({
      hospitalName,
      hospitalType: hospitalType || "private",
      district,
      address: address || "",
      serviceType: serviceType || "test",
      testName,
      priceBDT: Number(priceBDT),
      available: available !== false,
      approved,
      createdByUserId: req.user._id
    });

    await ActivityLog.create({
      actorUserId: req.user._id,
      action: approved ? "hospital.add" : "hospital.suggest",
      entityType: "HospitalTest",
      entityId: doc._id
    });

    res.json({ hospitalTest: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/ai-budget", aiQuotaRequired, async (req, res, next) => {
  try {
    const { testsNeeded, budgetBDT, district } = req.body || {};
    if (!testsNeeded || !budgetBDT || !district) return res.status(400).json({ error: "Missing fields" });

    const testsList = Array.isArray(testsNeeded)
      ? testsNeeded.map(String).slice(0, 20)
      : String(testsNeeded)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20);

    const candidates = await HospitalTest.find({
      approved: true,
      district: String(district),
      serviceType: "test",
      testName: { $in: testsList }
    })
      .limit(100)
      .lean();

    const system = `You are ShushthoAI Budget Recommender for Bangladesh. Be concise, practical, and culturally aware. Output in the user's language if the prompt contains Bengali; otherwise English. Use BDT.`;

    const userPrompt = `User district: ${district}
User budget (BDT): ${budgetBDT}
Tests needed: ${testsList.join(", ")}

Hospital price options (JSON array):
${JSON.stringify(candidates, null, 2)}

Task:
1) Recommend the best hospital option within budget (or nearest alternative if impossible).
2) Estimate total cost.
3) Money-saving tips and which tests to prioritize.
4) Nearest affordable option in the district.

Return as short bullet points.`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.3 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.hospital_budget", entityType: "User", entityId: req.user._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

// Manual compare: user pastes a list of hospital test/treatment prices, AI recommends best option
// body: { neededServices, budgetBDT, district, dataText }
router.post("/ai-compare-manual", aiQuotaRequired, async (req, res, next) => {
  try {
    const { neededServices, budgetBDT, district, dataText } = req.body || {};
    if (!neededServices || !budgetBDT || !district || !dataText) return res.status(400).json({ error: "Missing fields" });

    const neededList = Array.isArray(neededServices)
      ? neededServices.map(String).slice(0, 30)
      : String(neededServices)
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
        // Format: hospital|type(test/treatment)|name|price|district(optional)|hospitalType(optional)
        const parts = l.split("|").map((x) => x.trim());
        const [hospitalName, serviceTypeRaw, name, priceRaw, districtRaw, hospTypeRaw] = parts;
        const price = Number(priceRaw);
        if (!hospitalName || !name || !Number.isFinite(price)) return null;
        return {
          hospitalName,
          serviceType: serviceTypeRaw === "treatment" ? "treatment" : "test",
          name,
          priceBDT: price,
          district: districtRaw || "",
          hospitalType: hospTypeRaw || ""
        };
      })
      .filter(Boolean);

    const system =
      "You are ShushthoAI Hospital Price Comparator for Bangladesh. Choose the best option for the user given needed tests/treatments, budget, and distance preference. Be concise. Use BDT. If something is missing in data, say so.";
    const userPrompt = `User district: ${district}
User budget (BDT): ${budgetBDT}
Needed services: ${neededList.join(", ")}

Manual price list entries (JSON):
${JSON.stringify(parsed, null, 2)}

Task:
1) Recommend best hospital (or top 2) that covers most needed services within budget
2) Estimated total cost (show calculation)
3) Money-saving tips + missing-price warnings
4) If budget is too low, propose a prioritization`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.25 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.hospital_compare_manual", entityType: "User", entityId: req.user._id });
    res.json({ text, parsedCount: parsed.length, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// AI recommend using database prices (multiple tests at once)
// body: { testsNeeded, budgetBDT, district }
router.post("/ai-recommend", aiQuotaRequired, async (req, res, next) => {
  try {
    const { testsNeeded, budgetBDT, district } = req.body || {};
    if (!testsNeeded) return res.status(400).json({ error: "testsNeeded required" });

    const testsList = Array.isArray(testsNeeded)
      ? testsNeeded.map(String).slice(0, 20)
      : String(testsNeeded)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20);

    const or = testsList.map((t) => ({ testName: { $regex: new RegExp(escapeRegex(t), "i") } }));

    const candidates = await HospitalTest.find({
      approved: true,
      serviceType: "test",
      ...(district ? { district: String(district) } : {}),
      $or: or
    })
      .limit(1500)
      .lean();

    // group by hospital
    const keyOf = (x) => `${x.hospitalName}||${x.district}||${x.address || ""}`;
    const map = new Map();
    for (const row of candidates) {
      const k = keyOf(row);
      if (!map.has(k)) {
        map.set(k, {
          hospitalName: row.hospitalName,
          district: row.district,
          address: row.address || "",
          phone: row.phone || "",
          tier: row.tier || "",
          hospitalType: row.hospitalType || "",
          prices: {} // neededTest -> best price
        });
      }
      const g = map.get(k);
      for (const needed of testsList) {
        if (new RegExp(escapeRegex(needed), "i").test(row.testName)) {
          const cur = g.prices[needed];
          if (cur === undefined || row.priceBDT < cur) g.prices[needed] = row.priceBDT;
        }
      }
    }

    const options = [];
    for (const g of map.values()) {
      const missing = testsList.filter((t) => g.prices[t] === undefined);
      const total = missing.length ? null : testsList.reduce((sum, t) => sum + (g.prices[t] || 0), 0);
      options.push({ ...g, missing, totalBDT: total });
    }

    const ranked = options
      .filter((o) => o.totalBDT !== null)
      .sort((a, b) => (a.totalBDT || 0) - (b.totalBDT || 0))
      .slice(0, 25);

    const system =
      "You are ShushthoAI Hospital Price Finder for Bangladesh. Recommend the best option based on the database price comparison. Be precise, show total cost, and list alternative options. If budget is given, prefer within budget. Use BDT.";

    const userPrompt = `User district: ${district || "(any)"}
Budget (BDT): ${budgetBDT || "N/A"}
Tests needed: ${testsList.join(", ")}

Computed options (JSON):
${JSON.stringify(ranked, null, 2)}

Return:
1) Best recommended hospital (with total)
2) Next best 3 alternatives
3) If some tests missing in data, mention it and suggest how to confirm.`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.25 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.hospital_recommend_db", entityType: "User", entityId: req.user._id });
    res.json({ text, options: ranked, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
