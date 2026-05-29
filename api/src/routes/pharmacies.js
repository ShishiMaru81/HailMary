const express = require("express");
const Pharmacy = require("../models/Pharmacy");
const ActivityLog = require("../models/ActivityLog");

const router = express.Router();

router.post("/register", async (req, res, next) => {
  try {
    const { shopName, address, district, contactNumber, openingHours } = req.body || {};
    if (!shopName || !address || !district || !contactNumber) return res.status(400).json({ error: "Missing fields" });

    const existing = await Pharmacy.findOne({ ownerUserId: req.user._id });
    if (existing) return res.status(409).json({ error: "You already have a pharmacy profile" });

    const pharmacy = await Pharmacy.create({
      ownerUserId: req.user._id,
      shopName,
      address,
      district,
      contactNumber,
      openingHours: openingHours || "",
      approved: false
    });

    await ActivityLog.create({
      actorUserId: req.user._id,
      action: "pharmacy.register",
      entityType: "Pharmacy",
      entityId: pharmacy._id
    });

    res.json({ pharmacy });
  } catch (err) {
    next(err);
  }
});

router.get("/my", async (req, res, next) => {
  try {
    const pharmacy = await Pharmacy.findOne({ ownerUserId: req.user._id }).lean();
    res.json({ pharmacy });
  } catch (err) {
    next(err);
  }
});

router.patch("/my", async (req, res, next) => {
  try {
    const pharmacy = await Pharmacy.findOne({ ownerUserId: req.user._id });
    if (!pharmacy) return res.status(404).json({ error: "No pharmacy profile" });

    const allowed = ["shopName", "address", "district", "contactNumber", "openingHours"];
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) pharmacy[k] = req.body[k];
    }
    pharmacy.approved = false; // changes require re-approval
    await pharmacy.save();

    await ActivityLog.create({
      actorUserId: req.user._id,
      action: "pharmacy.update_pending",
      entityType: "Pharmacy",
      entityId: pharmacy._id
    });

    res.json({ pharmacy });
  } catch (err) {
    next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const { district } = req.query;
    const filter = { approved: true };
    if (district) filter.district = String(district);
    const pharmacies = await Pharmacy.find(filter).sort({ shopName: 1 }).limit(200).lean();
    res.json({ pharmacies });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

