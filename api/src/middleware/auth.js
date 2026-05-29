const User = require("../models/User");
const { verifyToken } = require("../lib/jwt");

const COOKIE_NAME = "shushthoai_token";

async function attachUserIfPresent(req, _res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME] || (req.headers.authorization || "").replace("Bearer ", "");
    if (!token) return next();

    const decoded = verifyToken(token);
    if (!decoded?.uid) return next();

    const user = await User.findById(decoded.uid).lean();
    if (!user || user.isActive === false) return next();
    req.user = user;
    return next();
  } catch (_err) {
    return next();
  }
}

function authRequired(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Unauthorized" });
  return next();
}

function adminOnly(req, res, next) {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@shushthoai.com";
  if (!req.user || req.user.email !== adminEmail) return res.status(403).json({ error: "Forbidden" });
  return next();
}

function doctorOnly(req, res, next) {
  if (!req.user || req.user.role !== "doctor") return res.status(403).json({ error: "Doctor only" });
  return next();
}

module.exports = { COOKIE_NAME, attachUserIfPresent, authRequired, adminOnly, doctorOnly };
