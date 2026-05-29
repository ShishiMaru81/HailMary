const { Schema, model } = require("mongoose");

const PetAdoptionSchema = new Schema(
  {
    posterUserId: { type: Schema.Types.ObjectId, required: true, index: true },
    petType: { type: String, required: true, enum: ["Dog", "Cat", "Bird", "Fish", "Rabbit", "Other"] },
    ageMonths: { type: Number, default: 0, min: 0, max: 360 },
    breed: { type: String, default: "", trim: true, maxlength: 120 },
    district: { type: String, required: true, trim: true, maxlength: 60 },
    locationDetails: { type: String, default: "", trim: true, maxlength: 200 },
    vaccinated: { type: Boolean, default: false },
    healthStatus: { type: String, default: "", trim: true, maxlength: 300 },
    reasonForAdoption: { type: String, default: "", trim: true, maxlength: 600 },
    photoFileId: { type: Schema.Types.ObjectId },
    contact: { type: String, required: true, trim: true, maxlength: 120 },
    status: { type: String, default: "available", enum: ["available", "adopted"] }
  },
  { timestamps: true }
);

PetAdoptionSchema.index({ district: 1, petType: 1, status: 1, createdAt: -1 });

module.exports = model("PetAdoption", PetAdoptionSchema);

