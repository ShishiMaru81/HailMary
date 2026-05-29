const express = require("express");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");
const ActivityLog = require("../models/ActivityLog");

const router = express.Router();

function computeBmi(weightKg, heightCm) {
  const w = Number(weightKg);
  const h = Number(heightCm);
  if (!w || !h) return { bmi: null, category: null };
  const bmi = w / Math.pow(h / 100, 2);
  const bmiRounded = Math.round(bmi * 10) / 10;
  let category = "Normal";
  if (bmi < 18.5) category = "Underweight";
  else if (bmi < 25) category = "Normal";
  else if (bmi < 30) category = "Overweight";
  else category = "Obese";
  return { bmi: bmiRounded, category };
}

router.post("/plan", aiQuotaRequired, async (req, res, next) => {
  try {
    const { age, weightKg, heightCm, healthCondition, budgetPerDayBDT, season, region } = req.body || {};
    if (!age || !weightKg || !heightCm || !budgetPerDayBDT) return res.status(400).json({ error: "Missing fields" });

    const { bmi, category } = computeBmi(weightKg, heightCm);

    const system = `You are ShushthoAI Nutrition Engine for Bangladesh.
Return a COMPACT response (no long explanations).
Rules:
- First line must be: BMI: <number> (<category>)
- Second line must be: Health status: <one short sentence based on BMI category>
- Then a 1-day diet chart with exactly 5 lines:
  Breakfast:
  Snack 1:
  Lunch:
  Snack 2:
  Dinner:
- Then one line: Approx cost: <BDT>
- Then max 2 short tips.
Use common Bangladeshi foods and keep within the budget if possible.
If a special condition is provided (diabetes/heart/pregnant/child), adjust the diet but stay compact.`;

    const userPrompt = `Age: ${age}
Weight (kg): ${weightKg}
Height (cm): ${heightCm}
BMI: ${bmi ?? "N/A"} (${category ?? "N/A"})
Health condition: ${healthCondition || "None"}
Budget per day (BDT): ${budgetPerDayBDT}
Season: ${season || "N/A"}
Region: ${region || "N/A"}`;

    const text = await aiGenerateText({ system, user: userPrompt, temperature: 0.2 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.nutrition_plan", entityType: "User", entityId: req.user._id });
    res.json({ text, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
