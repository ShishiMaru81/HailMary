const express = require("express");
const { Types } = require("mongoose");
const { connectDb, getMongoose } = require("../lib/db");
const { openDownloadStream, BUCKET_NAME } = require("../lib/gridfs");

const router = express.Router();

router.get("/:id", async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid file id" });

    await connectDb();
    const mongoose = getMongoose();
    const filesCol = mongoose.connection.db.collection(`${BUCKET_NAME}.files`);
    const fileDoc = await filesCol.findOne({ _id: new Types.ObjectId(id) });
    if (!fileDoc) return res.status(404).json({ error: "File not found" });

    res.setHeader("Content-Type", fileDoc.contentType || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

    const stream = await openDownloadStream(new Types.ObjectId(id));
    stream.on("error", (err) => next(err));
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

