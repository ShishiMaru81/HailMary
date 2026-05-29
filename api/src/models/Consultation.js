const { Schema, model } = require("mongoose");

const MessageSchema = new Schema(
  {
    role: { type: String, enum: ["user", "ai"], required: true },
    text: { type: String, required: true, maxlength: 8000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const ConsultationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    topicTab: {
      type: String,
      required: true,
      enum: ["General Health", "Maternal Health", "Child Health", "Mental Health", "Nutrition"]
    },
    messages: { type: [MessageSchema], default: [] },
    emergencyFlag: { type: Boolean, default: false },
    lastSummary: { type: String, default: "", maxlength: 5000 }
  },
  { timestamps: true }
);

module.exports = model("Consultation", ConsultationSchema);

