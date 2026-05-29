const { Schema, model } = require("mongoose");

const DoctorProfileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true, index: true },
    specialty: { type: String, required: true, trim: true, maxlength: 120 },
    bio: { type: String, default: "", trim: true, maxlength: 1000 },
    district: { type: String, default: "", trim: true, maxlength: 60 },
    feeBDT: { type: Number, default: 0, min: 0 },
    availability: { type: String, default: "", trim: true, maxlength: 300 },
    contactPhone: { type: String, default: "", trim: true, maxlength: 30 },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

module.exports = model("DoctorProfile", DoctorProfileSchema);

