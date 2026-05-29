const { Schema, model } = require("mongoose");

const DrugSchema = new Schema(
  {
    pharmacyId: { type: Schema.Types.ObjectId, required: true, index: true },
    drugName: { type: String, required: true, trim: true, maxlength: 140 },
    genericName: { type: String, default: "", trim: true, maxlength: 140 },
    brandName: { type: String, default: "", trim: true, maxlength: 140 },
    category: {
      type: String,
      required: true,
      enum: ["Antibiotic", "Diabetes", "Heart", "Painkiller", "Vitamin", "Maternal", "Child", "Skin", "Eye", "Other"]
    },
    pricePerUnitBDT: { type: Number, required: true, min: 0 },
    unit: { type: String, default: "unit", trim: true, maxlength: 40 },
    quantityAvailable: { type: Number, default: 0, min: 0 },
    lastUpdatedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

DrugSchema.index({ drugName: "text", genericName: "text", brandName: "text" });

module.exports = model("Drug", DrugSchema);

