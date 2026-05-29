const rateLimit = require("express-rate-limit");

// Basic protection at API edge (per IP)
const apiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

module.exports = { apiLimiter };

