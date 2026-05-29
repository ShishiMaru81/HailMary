const AiUsage = require("../models/AiUsage");

function getHourKeyUtc(d = new Date()) {
  const iso = new Date(d.toISOString()); // ensure UTC
  const y = iso.getUTCFullYear();
  const m = String(iso.getUTCMonth() + 1).padStart(2, "0");
  const day = String(iso.getUTCDate()).padStart(2, "0");
  const hh = String(iso.getUTCHours()).padStart(2, "0");
  return `${y}-${m}-${day}T${hh}`;
}

async function aiQuotaRequired(req, res, next) {
  try {
    const maxPerHour = 10;
    const hourKey = getHourKeyUtc(new Date());

    const doc = await AiUsage.findOneAndUpdate(
      { userId: req.user._id, hourKey },
      { $inc: { count: 1 } },
      { upsert: true, new: true }
    );

    if (doc.count > maxPerHour) {
      // rollback increment best-effort (avoid double call limit)
      await AiUsage.updateOne({ _id: doc._id }, { $inc: { count: -1 } });
      return res.status(429).json({ error: "AI limit reached (10 requests per hour). Please try later." });
    }

    req.aiUsage = { hourKey, count: doc.count, maxPerHour };
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { aiQuotaRequired, getHourKeyUtc };

