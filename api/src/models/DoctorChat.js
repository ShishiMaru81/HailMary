const { Schema, model } = require("mongoose");

const DoctorChatSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    doctorUserId: { type: Schema.Types.ObjectId, required: true, index: true },
    status: { type: String, default: "open", enum: ["open", "closed"] },
    messages: {
      type: [
        {
          role: { type: String, enum: ["user", "doctor"], required: true },
          text: { type: String, required: true, trim: true, maxlength: 4000 },
          createdAt: { type: Date, default: Date.now }
        }
      ],
      default: []
    }
  },
  { timestamps: true }
);

DoctorChatSchema.index({ userId: 1, doctorUserId: 1, updatedAt: -1 });

module.exports = model("DoctorChat", DoctorChatSchema);

