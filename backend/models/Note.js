const mongoose = require("mongoose");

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
  },
  { timestamps: true }
);

module.exports = mongoose.model("Note", noteSchema);
