const { Schema, model } = require("mongoose");

const HospitalTestSchema = new Schema(
  {
    hospitalName: { type: String, required: true, trim: true, maxlength: 140 },
    hospitalType: { type: String, default: "private", enum: ["govt", "private"] },
    tier: { type: String, default: "", trim: true, maxlength: 80 }, // e.g., Premium, JCI Accredited, Specialist
    district: { type: String, required: true, trim: true, maxlength: 60 },
    address: { type: String, default: "", trim: true, maxlength: 200 },
    phone: { type: String, default: "", trim: true, maxlength: 40 },

    // "test" and "treatment" prices share the same collection so admins can add all at once.
    serviceType: { type: String, default: "test", enum: ["test", "treatment"] },
    testName: { type: String, required: true, trim: true, maxlength: 120 },
    priceBDT: { type: Number, required: true, min: 0 },
    available: { type: Boolean, default: true },

    approved: { type: Boolean, default: true }, // admin can approve/reject new listings
    createdByUserId: { type: Schema.Types.ObjectId }
  },
  { timestamps: true }
);

HospitalTestSchema.index({ hospitalName: 1, serviceType: 1, testName: 1, district: 1 });
HospitalTestSchema.index({ testName: "text", hospitalName: "text", address: "text" });

module.exports = model("HospitalTest", HospitalTestSchema);
