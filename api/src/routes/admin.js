const express = require("express");

const User = require("../models/User");
const Post = require("../models/Post");
const Consultation = require("../models/Consultation");
const HospitalTest = require("../models/HospitalTest");
const Pharmacy = require("../models/Pharmacy");
const Announcement = require("../models/Announcement");
const ActivityLog = require("../models/ActivityLog");
const PetAdoption = require("../models/PetAdoption");
const DoctorProfile = require("../models/DoctorProfile");
const bcrypt = require("bcryptjs");

const router = express.Router();

router.get("/stats", async (_req, res, next) => {
  try {
    const [totalUsers, totalPosts, totalConsultations, totalHospitals, totalPharmacies] = await Promise.all([
      User.countDocuments({ isActive: true }),
      Post.countDocuments({}),
      Consultation.countDocuments({}),
      HospitalTest.countDocuments({ approved: true }),
      Pharmacy.countDocuments({ approved: true })
    ]);
    res.json({ totalUsers, totalPosts, totalConsultations, totalHospitals, totalPharmacies });
  } catch (err) {
    next(err);
  }
});

// Users
router.get("/users", async (_req, res, next) => {
  try {
    const users = await User.find({}).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.post("/users/:id/deactivate", async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.params.id }, { $set: { isActive: false } });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.user_deactivate", entityType: "User", entityId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Hospitals
router.get("/hospitals", async (_req, res, next) => {
  try {
    const items = await HospitalTest.find({}).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post("/hospitals", async (req, res, next) => {
  try {
    const doc = await HospitalTest.create({ ...req.body, approved: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.hospital_add", entityType: "HospitalTest", entityId: doc._id });
    res.json({ item: doc });
  } catch (err) {
    next(err);
  }
});

// Add a hospital with multiple test + treatment prices at once.
// body:
// {
//   hospital: { hospitalName, hospitalType, district, address },
//   services: [{ serviceType: "test"|"treatment", name, priceBDT, available }]
// }
router.post("/hospitals/bulk", async (req, res, next) => {
  try {
    const { hospital, services } = req.body || {};
    if (!hospital?.hospitalName || !hospital?.district || !Array.isArray(services) || services.length === 0) {
      return res.status(400).json({ error: "Missing hospital or services" });
    }
    const hospitalName = String(hospital.hospitalName).trim();
    const hospitalType = hospital.hospitalType || "private";
    const district = String(hospital.district).trim();
    const address = hospital.address ? String(hospital.address).trim() : "";

    const rows = services.slice(0, 200).map((s) => ({
      hospitalName,
      hospitalType,
      district,
      address,
      serviceType: s.serviceType === "treatment" ? "treatment" : "test",
      testName: String(s.name || "").trim(),
      priceBDT: Number(s.priceBDT || 0),
      available: s.available !== false,
      approved: true,
      createdByUserId: req.user._id
    })).filter((r) => r.testName);

    if (rows.length === 0) return res.status(400).json({ error: "No valid services" });

    const inserted = await HospitalTest.insertMany(rows);
    await ActivityLog.create({
      actorUserId: req.user._id,
      action: "admin.hospital_bulk_add",
      entityType: "HospitalTest",
      meta: { hospitalName, district, rows: inserted.length }
    });

    res.json({ insertedCount: inserted.length, items: inserted });
  } catch (err) {
    next(err);
  }
});

function parseBdHospitalPriceText(rawText) {
  const lines = String(rawText || "")
    .split("\n")
    .map((l) => l.replace(/\r/g, "").trim())
    .filter((l) => l.length > 0);

  const hospitals = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith("#")) {
      i++;
      continue;
    }
    // block start
    i++;
    const hospitalName = lines[i++] || "";
    const tier = lines[i++] || "";
    const locLine = lines[i++] || "";

    let address = "";
    let phone = "";
    let district = "";

    // Example: "📍 Panthapath, Dhaka  |  📞 10616"
    const parts = locLine.split("|").map((x) => x.trim());
    const locPart = parts.find((p) => p.includes("📍")) || parts[0] || "";
    const phonePart = parts.find((p) => p.includes("📞")) || "";
    address = locPart.replace("📍", "").trim();
    phone = phonePart.replace("📞", "").trim();
    const addrPieces = address.split(",").map((x) => x.trim()).filter(Boolean);
    district = addrPieces.length ? addrPieces[addrPieces.length - 1] : "";

    const items = [];
    let lastName = null;
    while (i < lines.length && !lines[i].startsWith("#")) {
      const line = lines[i];
      if (line.includes("৳")) {
        const price = Number(line.replace(/[^\d]/g, ""));
        if (lastName && Number.isFinite(price)) {
          items.push({ name: lastName, priceBDT: price });
        }
        lastName = null;
      } else {
        lastName = line;
      }
      i++;
    }

    hospitals.push({ hospitalName, tier, address, phone, district, items });
  }

  return hospitals;
}

// Import the text list like the one you pasted (Bangladesh hospitals + test prices)
router.post("/hospitals/import-text", async (req, res, next) => {
  try {
    const { rawText } = req.body || {};
    if (!rawText) return res.status(400).json({ error: "rawText required" });

    const parsed = parseBdHospitalPriceText(rawText);
    if (parsed.length === 0) return res.status(400).json({ error: "No hospitals found in text" });

    const hospitalNames = parsed.map((h) => h.hospitalName).filter(Boolean);
    await HospitalTest.deleteMany({ hospitalName: { $in: hospitalNames }, serviceType: "test" });

    const rows = [];
    for (const h of parsed) {
      // map tier to existing enum (govt/private)
      const hospitalType = /govt/i.test(h.tier) ? "govt" : "private";
      for (const it of h.items) {
        rows.push({
          hospitalName: h.hospitalName,
          hospitalType,
          tier: h.tier,
          district: h.district || "Dhaka",
          address: h.address,
          phone: h.phone,
          serviceType: "test",
          testName: it.name,
          priceBDT: it.priceBDT,
          available: true,
          approved: true,
          createdByUserId: req.user._id
        });
      }
    }

    const inserted = await HospitalTest.insertMany(rows);
    await ActivityLog.create({
      actorUserId: req.user._id,
      action: "admin.hospital_import_text",
      entityType: "HospitalTest",
      meta: { hospitals: parsed.length, rows: inserted.length }
    });

    res.json({ hospitals: parsed.length, insertedCount: inserted.length });
  } catch (err) {
    next(err);
  }
});

router.patch("/hospitals/:id", async (req, res, next) => {
  try {
    const item = await HospitalTest.findByIdAndUpdate(req.params.id, req.body, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.hospital_edit", entityType: "HospitalTest", entityId: req.params.id });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.delete("/hospitals/:id", async (req, res, next) => {
  try {
    await HospitalTest.deleteOne({ _id: req.params.id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.hospital_delete", entityType: "HospitalTest", entityId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/hospitals/:id/approve", async (req, res, next) => {
  try {
    const item = await HospitalTest.findByIdAndUpdate(req.params.id, { approved: true }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.hospital_approve", entityType: "HospitalTest", entityId: req.params.id });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.post("/hospitals/:id/reject", async (req, res, next) => {
  try {
    const item = await HospitalTest.findByIdAndUpdate(req.params.id, { approved: false }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.hospital_reject", entityType: "HospitalTest", entityId: req.params.id });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

// Pharmacies approval
router.get("/pharmacies", async (_req, res, next) => {
  try {
    const pharmacies = await Pharmacy.find({}).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ pharmacies });
  } catch (err) {
    next(err);
  }
});

router.post("/pharmacies/:id/approve", async (req, res, next) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndUpdate(req.params.id, { approved: true }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.pharmacy_approve", entityType: "Pharmacy", entityId: req.params.id });
    res.json({ pharmacy });
  } catch (err) {
    next(err);
  }
});

router.post("/pharmacies/:id/reject", async (req, res, next) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndUpdate(req.params.id, { approved: false }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.pharmacy_reject", entityType: "Pharmacy", entityId: req.params.id });
    res.json({ pharmacy });
  } catch (err) {
    next(err);
  }
});

// Posts moderation
router.get("/posts", async (_req, res, next) => {
  try {
    const posts = await Post.find({}).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

router.post("/posts/:id/verify", async (req, res, next) => {
  try {
    const post = await Post.findByIdAndUpdate(req.params.id, { verified: true }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.post_verify", entityType: "Post", entityId: req.params.id });
    res.json({ post });
  } catch (err) {
    next(err);
  }
});

router.delete("/posts/:id", async (req, res, next) => {
  try {
    await Post.deleteOne({ _id: req.params.id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.post_delete", entityType: "Post", entityId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Announcements
router.post("/announcements", async (req, res, next) => {
  try {
    const { title, message } = req.body || {};
    if (!title || !message) return res.status(400).json({ error: "Missing fields" });
    const ann = await Announcement.create({ title, message, createdByAdminId: req.user._id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.announcement_create", entityType: "Announcement", entityId: ann._id });
    res.json({ announcement: ann });
  } catch (err) {
    next(err);
  }
});

router.get("/announcements", async (_req, res, next) => {
  try {
    const announcements = await Announcement.find({}).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ announcements });
  } catch (err) {
    next(err);
  }
});

router.get("/activity", async (_req, res, next) => {
  try {
    const items = await ActivityLog.find({}).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// Pets (adoption posts)
router.get("/pets/adoptions", async (_req, res, next) => {
  try {
    const posts = await PetAdoption.find({}).sort({ createdAt: -1 }).limit(300).lean();
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

router.post("/pets/adoptions/:id/mark-adopted", async (req, res, next) => {
  try {
    const post = await PetAdoption.findByIdAndUpdate(req.params.id, { status: "adopted" }, { new: true });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.pet_mark_adopted", entityType: "PetAdoption", entityId: req.params.id });
    res.json({ post });
  } catch (err) {
    next(err);
  }
});

router.delete("/pets/adoptions/:id", async (req, res, next) => {
  try {
    await PetAdoption.deleteOne({ _id: req.params.id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.pet_delete", entityType: "PetAdoption", entityId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Doctors: admin can create doctor accounts + profiles
router.get("/doctors", async (_req, res, next) => {
  try {
    const profiles = await DoctorProfile.find({}).sort({ createdAt: -1 }).limit(200).lean();
    const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }).lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    res.json({
      doctors: profiles
        .map((p) => {
          const u = byId.get(String(p.userId));
          if (!u) return null;
          return { ...p, user: { id: u._id, fullName: u.fullName, email: u.email, phone: u.phone, district: u.district, role: u.role, isActive: u.isActive } };
        })
        .filter(Boolean)
    });
  } catch (err) {
    next(err);
  }
});

router.post("/doctors", async (req, res, next) => {
  try {
    const { fullName, email, password, phone, district, specialty, bio, feeBDT, availability } = req.body || {};
    if (!fullName || !email || !password || !phone || !district || !specialty) return res.status(400).json({ error: "Missing fields" });
    if (String(password).length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });

    const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (existing) return res.status(409).json({ error: "Email already exists" });

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      fullName,
      email: String(email).toLowerCase().trim(),
      passwordHash,
      phone,
      district,
      age: 30,
      gender: "Other",
      role: "doctor",
      isActive: true
    });

    const profile = await DoctorProfile.create({
      userId: user._id,
      specialty,
      bio: bio || "",
      district,
      feeBDT: Number(feeBDT || 0),
      availability: availability || "",
      contactPhone: phone,
      active: true
    });

    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.doctor_create", entityType: "DoctorProfile", entityId: profile._id });
    res.json({ doctor: { user, profile } });
  } catch (err) {
    next(err);
  }
});

router.post("/doctors/:userId/toggle", async (req, res, next) => {
  try {
    const { userId } = req.params;
    const profile = await DoctorProfile.findOne({ userId });
    if (!profile) return res.status(404).json({ error: "Not found" });
    profile.active = !profile.active;
    await profile.save();
    await ActivityLog.create({ actorUserId: req.user._id, action: "admin.doctor_toggle", entityType: "DoctorProfile", entityId: profile._id, meta: { active: profile.active } });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
