const express = require("express");
const User = require("../models/User");
const Post = require("../models/Post");
const HospitalTest = require("../models/HospitalTest");
const Announcement = require("../models/Announcement");

const router = express.Router();

router.get("/stats", async (_req, res, next) => {
  try {
    const [hospitalsListed, usersHelped, postsShared] = await Promise.all([
      HospitalTest.countDocuments({ approved: true }),
      User.countDocuments({ isActive: true }),
      Post.countDocuments({})
    ]);
    res.json({ hospitalsListed, usersHelped, postsShared });
  } catch (err) {
    next(err);
  }
});

router.get("/announcements", async (_req, res, next) => {
  try {
    const announcements = await Announcement.find({}).sort({ createdAt: -1 }).limit(10).lean();
    res.json({ announcements });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

