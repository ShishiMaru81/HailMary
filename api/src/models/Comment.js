const { Schema, model } = require("mongoose");

const CommentSchema = new Schema(
  {
    postId: { type: Schema.Types.ObjectId, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 }
  },
  { timestamps: true }
);

module.exports = model("Comment", CommentSchema);

