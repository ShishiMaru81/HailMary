const { Schema, model } = require("mongoose");

// Tracks number of AI calls per user per hour (rolling by hour bucket)
const AiUsageSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    hourKey: { type: String, required: true, index: true }, // YYYY-MM-DDTHH (UTC)
    count: { type: Number, default: 0 }
  },
  { timestamps: true }
);

AiUsageSchema.index({ userId: 1, hourKey: 1 }, { unique: true });

module.exports = model("AiUsage", AiUsageSchema);

