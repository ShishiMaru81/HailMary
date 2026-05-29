const { Schema, model } = require("mongoose");

const ActivityLogSchema = new Schema(
  {
    actorUserId: { type: Schema.Types.ObjectId },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    entityType: { type: String, default: "", trim: true, maxlength: 60 },
    entityId: { type: Schema.Types.ObjectId },
    meta: { type: Object, default: {} }
  },
  { timestamps: true }
);

ActivityLogSchema.index({ createdAt: -1 });

module.exports = model("ActivityLog", ActivityLogSchema);

