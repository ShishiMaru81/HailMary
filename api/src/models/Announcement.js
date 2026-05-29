const { Schema, model } = require("mongoose");

const AnnouncementSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    createdByAdminId: { type: Schema.Types.ObjectId, required: true }
  },
  { timestamps: true }
);

module.exports = model("Announcement", AnnouncementSchema);

