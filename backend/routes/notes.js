const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const Note = require("../models/Note");
const { detectContentType, safeFilename } = require("../utils/attachments");

const router = express.Router();
const allowedFields = ["title", "content", "category", "color", "pinned", "archived"];
const createFields = ["title", "content", "category"];
const maxAttachmentSize = 10 * 1024 * 1024;
const maxAttachmentsPerNote = 10;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxAttachmentSize, files: 1 },
});

function getBucket(req) {
  return req.app.locals.attachmentsBucket;
}

router.get("/", async (req, res, next) => {
  try {
    const notes = await Note.find({ trashed: { $ne: true } })
      .sort({ pinned: -1, updatedAt: -1 })
      .lean();
    res.json(notes);
  } catch (error) {
    next(error);
  }
});

router.get("/trash", async (req, res, next) => {
  try {
    const notes = await Note.find({ trashed: true }).sort({ updatedAt: -1 }).lean();
    res.json(notes);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const values = Object.fromEntries(
      Object.entries(req.body || {}).filter(([field]) => createFields.includes(field))
    );
    const note = await Note.create(values);
    res.status(201).json(note);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/restore", async (req, res, next) => {
  try {
    const note = await Note.findByIdAndUpdate(
      req.params.id,
      { trashed: false },
      { new: true, runValidators: true }
    );
    if (!note) return res.status(404).json({ message: "Note not found." });
    res.json(note);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/attachments", upload.single("file"), async (req, res, next) => {
  let uploadedFileId;
  const bucket = getBucket(req);
  try {
    const note = await Note.findById(req.params.id);
    if (!note) return res.status(404).json({ message: "Note not found." });
    if (note.trashed) return res.status(409).json({ message: "Restore this note before adding attachments." });
    if (note.attachments.length >= maxAttachmentsPerNote) {
      return res.status(400).json({ message: `A note can have up to ${maxAttachmentsPerNote} attachments.` });
    }
    if (!req.file) return res.status(400).json({ message: "Choose a PDF or photo to attach." });

    const contentType = detectContentType(req.file.buffer);
    if (!contentType) {
      return res.status(415).json({ message: "Only PDF, JPEG, PNG, WebP, and GIF files are supported." });
    }

    const filename = safeFilename(req.file.originalname);
    const uploadStream = bucket.openUploadStream(filename, { contentType });
    uploadedFileId = uploadStream.id;
    try {
      await pipeline(Readable.from([req.file.buffer]), uploadStream);
    } catch (error) {
      try {
        await bucket.delete(uploadedFileId);
      } catch (cleanupError) {
        console.error("Could not clean up an incomplete attachment upload:", cleanupError);
      }
      uploadedFileId = null;
      throw error;
    }

    note.attachments.push({
      fileId: uploadedFileId,
      filename,
      contentType,
      size: req.file.size,
    });
    await note.save();
    res.status(201).json(note);
  } catch (error) {
    if (uploadedFileId) {
      try {
        await bucket.delete(uploadedFileId);
      } catch (cleanupError) {
        console.error("Could not clean up an incomplete attachment upload:", cleanupError);
      }
    }
    next(error);
  }
});

router.get("/:id/attachments/:attachmentId", async (req, res, next) => {
  try {
    if (!/^[\da-f]{24}$/i.test(req.params.attachmentId)) {
      return res.status(400).json({ message: "Invalid attachment ID." });
    }

    const note = await Note.findById(req.params.id).lean();
    if (!note) return res.status(404).json({ message: "Note not found." });
    const attachment = note.attachments.find(
      (item) => item.fileId.toString() === req.params.attachmentId
    );
    if (!attachment) return res.status(404).json({ message: "Attachment not found." });

    const fileId = new mongoose.Types.ObjectId(req.params.attachmentId);
    const file = await getBucket(req).find({ _id: fileId }).next();
    if (!file) return res.status(404).json({ message: "Attachment file not found." });

    res.set({
      "Content-Type": attachment.contentType,
      "Content-Length": String(attachment.size),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    });
    getBucket(req).openDownloadStream(fileId).on("error", next).pipe(res);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/attachments/:attachmentId", async (req, res, next) => {
  try {
    if (!/^[\da-f]{24}$/i.test(req.params.attachmentId)) {
      return res.status(400).json({ message: "Invalid attachment ID." });
    }

    const note = await Note.findById(req.params.id);
    if (!note) return res.status(404).json({ message: "Note not found." });
    if (note.trashed) return res.status(409).json({ message: "Restore this note before removing attachments." });
    const index = note.attachments.findIndex(
      (item) => item.fileId.toString() === req.params.attachmentId
    );
    if (index === -1) return res.status(404).json({ message: "Attachment not found." });

    const [attachment] = note.attachments.splice(index, 1);
    await note.save();
    try {
      await getBucket(req).delete(attachment.fileId);
    } catch (error) {
      console.error("Could not remove the attachment file from GridFS:", error);
      return res.status(500).json({
        message: "The attachment was removed from the note, but its stored file could not be deleted.",
      });
    }

    res.json(note);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = Object.fromEntries(
      Object.entries(body).filter(([field]) => allowedFields.includes(field))
    );
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "Add at least one valid note field to update." });
    }

    const existingNote = await Note.findById(req.params.id);
    if (!existingNote) return res.status(404).json({ message: "Note not found." });
    if (existingNote.trashed) {
      return res.status(409).json({ message: "Restore this note before editing it." });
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

router.delete("/:id/permanent", async (req, res, next) => {
  try {
    const note = await Note.findById(req.params.id);
    if (!note) return res.status(404).json({ message: "Note not found." });
    if (!note.trashed) {
      return res.status(409).json({ message: "Move the note to Trash before permanently deleting it." });
    }
    await note.deleteOne();
    try {
      await Promise.all(note.attachments.map((attachment) => getBucket(req).delete(attachment.fileId)));
    } catch (error) {
      console.error("Could not remove one or more attachment files from GridFS:", error);
      return res.status(500).json({
        message: "The note was deleted, but one or more stored attachment files could not be removed.",
      });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const note = await Note.findByIdAndUpdate(
      req.params.id,
      { trashed: true },
      { new: true, runValidators: true }
    );
    if (!note) return res.status(404).json({ message: "Note not found." });
    res.json(note);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
