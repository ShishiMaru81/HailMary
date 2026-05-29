const { Schema, model } = require("mongoose");

const PharmacySchema = new Schema(
  {
    ownerUserId: { type: Schema.Types.ObjectId, required: true, index: true },
    shopName: { type: String, required: true, trim: true, maxlength: 140 },
    address: { type: String, required: true, trim: true, maxlength: 220 },
    district: { type: String, required: true, trim: true, maxlength: 60 },
    contactNumber: { type: String, required: true, trim: true, maxlength: 30 },
    openingHours: { type: String, default: "", trim: true, maxlength: 120 },
    approved: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = model("Pharmacy", PharmacySchema);

