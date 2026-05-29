const { Schema, model } = require("mongoose");

const PostSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    isAnonymous: { type: Boolean, default: false },

    diagnosisName: { type: String, required: true, trim: true, maxlength: 120 },
    category: {
      type: String,
      required: true,
      enum: [
        "Cancer",
        "Diabetes",
        "Heart",
        "Kidney",
        "Liver",
        "Maternal",
        "Child Health",
        "Eye",
        "Dental",
        "Orthopedic",
        "General",
        "Other"
      ]
    },
    hospitalVisited: { type: String, default: "", trim: true, maxlength: 140 },
    totalCostBDT: { type: Number, default: 0, min: 0 },
    recoveryExperience: { type: String, default: "", maxlength: 6000 },
    tips: { type: String, default: "", maxlength: 4000 },

    reportFileId: { type: Schema.Types.ObjectId },
    verified: { type: Boolean, default: false },

    likedBy: { type: [Schema.Types.ObjectId], default: [] },
    savedBy: { type: [Schema.Types.ObjectId], default: [] },
    commentsCount: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

PostSchema.index({ diagnosisName: "text", recoveryExperience: "text", tips: "text", hospitalVisited: "text" });
PostSchema.index({ category: 1, createdAt: -1 });

module.exports = model("Post", PostSchema);
