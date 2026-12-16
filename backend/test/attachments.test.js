const assert = require("node:assert/strict");
const test = require("node:test");
const { detectContentType, safeFilename } = require("../utils/attachments");

test("detects supported attachment types from their file signatures", () => {
  const supportedFiles = [
    ["application/pdf", Buffer.from("%PDF-1.7")],
    ["image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0x00])],
    ["image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ["image/webp", Buffer.from("RIFF0000WEBP")],
    ["image/gif", Buffer.from("GIF89a")],
  ];

  for (const [contentType, signature] of supportedFiles) {
    assert.equal(detectContentType(signature), contentType);
  }
});

test("rejects unknown content and strips paths and control characters from filenames", () => {
  assert.equal(detectContentType(Buffer.from("<html>not a PDF</html>")), null);
  assert.equal(safeFilename("C:\\Users\\me\\photo\u0000.jpg"), "photo.jpg");
  assert.equal(safeFilename("../../  "), "attachment");
});
