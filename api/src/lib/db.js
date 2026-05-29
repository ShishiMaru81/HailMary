const mongoose = require("mongoose");
const dns = require("dns");

let cached = global.__MONGO_CONN__;

if (!cached) {
  cached = global.__MONGO_CONN__ = { conn: null, promise: null };
}

function ensureDnsServers() {
  // Some environments have resolv.conf pointing to 127.0.0.1 with no resolver.
  // MongoDB SRV (mongodb+srv://) requires DNS SRV lookups.
  try {
    const servers = (process.env.DNS_SERVERS || "8.8.8.8,1.1.1.1")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    dns.setServers(servers);
  } catch (_e) {
    // ignore
  }
}

async function connectDb() {
  if (cached.conn) return cached.conn;

  if (!process.env.MONGODB_URI) {
    throw new Error("Missing MONGODB_URI env var");
  }

  if (!cached.promise) {
    ensureDnsServers();
    cached.promise = mongoose
      .connect(process.env.MONGODB_URI, {
        autoIndex: true,
        serverSelectionTimeoutMS: 10000
      })
      .then((m) => m);
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

function getMongoose() {
  return mongoose;
}

module.exports = { connectDb, getMongoose };
