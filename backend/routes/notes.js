const express = require("express");
const Note = require("../models/Note");

const router = express.Router();
const allowedFields = ["title", "content", "category", "color", "pinned", "archived"];

router.get("/", async (req, res, next) => {
  try {
    const notes = await Note.find().sort({ pinned: -1, updatedAt: -1 }).lean();
    res.json(notes);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const note = await Note.create({});
    res.status(201).json(note);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const updates = Object.fromEntries(
      Object.entries(req.body).filter(([field]) => allowedFields.includes(field))
    );
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "Add at least one valid note field to update." });
    }

    const note = await Note.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!note) return res.status(404).json({ message: "Note not found." });
    res.json(note);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const note = await Note.findByIdAndDelete(req.params.id);
    if (!note) return res.status(404).json({ message: "Note not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
