const express = require("express");
const User = require("../models/User");
const DoctorProfile = require("../models/DoctorProfile");

const router = express.Router();

router.get("/", async (_req, res, next) => {
  try {
    const profiles = await DoctorProfile.find({ active: true }).sort({ createdAt: -1 }).limit(200).lean();
    const userIds = profiles.map((p) => p.userId);
    const users = await User.find({ _id: { $in: userIds }, isActive: true }).lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));

    const doctors = profiles
      .map((p) => {
        const u = byId.get(String(p.userId));
        if (!u) return null;
        return {
          userId: u._id,
          fullName: u.fullName,
          district: p.district || u.district,
          specialty: p.specialty,
          bio: p.bio,
          feeBDT: p.feeBDT,
          availability: p.availability,
          contactPhone: p.contactPhone || u.phone
        };
      })
      .filter(Boolean);

    res.json({ doctors });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

