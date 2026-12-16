const mongoose = require("mongoose");

const attachmentSchema = new mongoose.Schema(
  {
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true, trim: true, maxlength: 255 },
    contentType: {
      type: String,
      enum: ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"],
      required: true,
    },
    size: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const noteSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 160, default: "" },
    content: { type: String, maxlength: 20000, default: "" },
    category: { type: String, trim: true, maxlength: 40, default: "Personal" },
    color: {
      type: String,
      enum: ["lavender", "peach", "mint", "blue", "cream"],
      default: "lavender",
    },
    pinned: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    trashed: { type: Boolean, default: false },
    attachments: { type: [attachmentSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Note", noteSchema);
