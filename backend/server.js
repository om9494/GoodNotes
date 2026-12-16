const path = require("node:path");
require("dotenv").config({
  path: [path.resolve(__dirname, "../.env"), path.resolve(__dirname, ".env")],
});

const cors = require("cors");
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const notesRouter = require("./routes/notes");

const app = express();
const port = process.env.PORT || 4000;

app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "64kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});
app.use("/api/notes", notesRouter);

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      message: tooLarge ? "Attachments must be 10 MB or smaller." : "Choose one file at a time.",
    });
  }
  if (error.name === "CastError") return res.status(400).json({ message: "Invalid note ID." });
  if (error.name === "ValidationError") return res.status(400).json({ message: error.message });
  console.error(error);
  res.status(500).json({ message: "Something went wrong while saving your notes." });
});

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is missing. Copy .env.example to .env and add your MongoDB Atlas URI.");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  app.locals.attachmentsBucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: "attachments",
  });
  app.listen(port, () => {
    console.log(`GoodNotes API is running at http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error(`Could not start GoodNotes API: ${error.message}`);
  process.exitCode = 1;
});
