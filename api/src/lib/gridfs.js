const { connectDb, getMongoose } = require("./db");

const BUCKET_NAME = "shushthoai_files";

async function getBucket() {
  const conn = await connectDb();
  const mongoose = getMongoose();
  const db = mongoose.connection.db;
  const bucket = new conn.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
  return bucket;
}

async function uploadBuffer({ buffer, filename, contentType }) {
  const bucket = await getBucket();
  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, { contentType });
    uploadStream.on("error", reject);
    uploadStream.on("finish", () => {
      // In some driver versions the "finish" event does not pass a file document.
      // The file id is always available as uploadStream.id.
      resolve({ _id: uploadStream.id, filename, contentType });
    });
    uploadStream.end(buffer);
  });
}

async function openDownloadStream(fileId) {
  const bucket = await getBucket();
  return bucket.openDownloadStream(fileId);
}

module.exports = { BUCKET_NAME, uploadBuffer, openDownloadStream };
