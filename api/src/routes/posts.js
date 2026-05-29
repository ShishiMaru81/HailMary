const express = require("express");
const multer = require("multer");

const Post = require("../models/Post");
const Comment = require("../models/Comment");
const ActivityLog = require("../models/ActivityLog");
const { uploadBuffer } = require("../lib/gridfs");
const { aiQuotaRequired } = require("../middleware/aiQuota");
const { aiGenerateText } = require("../lib/ai");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

router.get("/", async (req, res, next) => {
  try {
    const { category, trending } = req.query;
    const filter = {};
    if (category) filter.category = String(category);

    const isTrending = String(trending) === "1";
    const pipeline = [
      { $match: filter },
      { $addFields: { likesCount: { $size: { $ifNull: ["$likedBy", []] } } } },
      // comment count without fetching comment bodies
      {
        $lookup: {
          from: "comments",
          let: { pid: "$_id" },
          pipeline: [{ $match: { $expr: { $eq: ["$postId", "$$pid"] } } }, { $count: "count" }],
          as: "c"
        }
      },
      { $addFields: { commentsCount: { $ifNull: [{ $arrayElemAt: ["$c.count", 0] }, { $ifNull: ["$commentsCount", 0] }] } } },
      { $project: { c: 0 } },
      { $sort: isTrending ? { likesCount: -1, createdAt: -1 } : { createdAt: -1 } },
      { $limit: isTrending ? 20 : 50 }
    ];

    const posts = await Post.aggregate(pipeline);
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

router.post("/", upload.single("report"), async (req, res, next) => {
  try {
    const { diagnosisName, category, hospitalVisited, totalCostBDT, recoveryExperience, tips, isAnonymous } = req.body || {};
    if (!diagnosisName || !category) return res.status(400).json({ error: "Diagnosis name and category are required" });

    let reportFileId;
    if (req.file) {
      const file = await uploadBuffer({
        buffer: req.file.buffer,
        filename: `report_${req.user._id}_${Date.now()}`,
        contentType: req.file.mimetype
      });
      reportFileId = file._id;
    }

    const post = await Post.create({
      userId: req.user._id,
      isAnonymous: String(isAnonymous) === "true" || isAnonymous === true,
      diagnosisName,
      category,
      hospitalVisited: hospitalVisited || "",
      totalCostBDT: Number(totalCostBDT || 0),
      recoveryExperience: recoveryExperience || "",
      tips: tips || "",
      reportFileId,
      verified: false
    });

    await ActivityLog.create({ actorUserId: req.user._id, action: "post.create", entityType: "Post", entityId: post._id });
    res.json({ post });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Not found" });

    const isAdmin = req.user.email === (process.env.ADMIN_EMAIL || "admin@shushthoai.com");
    if (!isAdmin && String(post.userId) !== String(req.user._id)) return res.status(403).json({ error: "Forbidden" });

    await Comment.deleteMany({ postId: post._id });
    await Post.deleteOne({ _id: post._id });
    await ActivityLog.create({ actorUserId: req.user._id, action: "post.delete", entityType: "Post", entityId: post._id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/like", async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Not found" });

    const uid = String(req.user._id);
    const has = post.likedBy.map(String).includes(uid);
    if (has) post.likedBy = post.likedBy.filter((x) => String(x) !== uid);
    else post.likedBy.push(req.user._id);
    await post.save();

    res.json({ liked: !has, likesCount: post.likedBy.length });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/save", async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Not found" });

    const uid = String(req.user._id);
    const has = post.savedBy.map(String).includes(uid);
    if (has) post.savedBy = post.savedBy.filter((x) => String(x) !== uid);
    else post.savedBy.push(req.user._id);
    await post.save();

    res.json({ saved: !has });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/comments", async (req, res, next) => {
  try {
    const comments = await Comment.find({ postId: req.params.id }).sort({ createdAt: 1 }).limit(200).lean();
    res.json({ comments });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/comments", async (req, res, next) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: "Text required" });
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: "Not found" });

    const c = await Comment.create({ postId: post._id, userId: req.user._id, text });
    await Post.updateOne({ _id: post._id }, { $inc: { commentsCount: 1 } });
    await ActivityLog.create({ actorUserId: req.user._id, action: "post.comment", entityType: "Post", entityId: post._id });
    res.json({ comment: c });
  } catch (err) {
    next(err);
  }
});

router.delete("/:postId/comments/:commentId", async (req, res, next) => {
  try {
    const { postId, commentId } = req.params;
    const comment = await Comment.findOne({ _id: commentId, postId });
    if (!comment) return res.status(404).json({ error: "Not found" });

    const isAdmin = req.user.email === (process.env.ADMIN_EMAIL || "admin@shushthoai.com");
    if (!isAdmin && String(comment.userId) !== String(req.user._id)) return res.status(403).json({ error: "Forbidden" });

    await Comment.deleteOne({ _id: comment._id });
    await Post.updateOne({ _id: postId, commentsCount: { $gt: 0 } }, { $inc: { commentsCount: -1 } });
    await ActivityLog.create({ actorUserId: req.user._id, action: "post.comment_delete", entityType: "Post", entityId: postId });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/report", async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    await ActivityLog.create({
      actorUserId: req.user._id,
      action: "post.report",
      entityType: "Post",
      entityId: req.params.id,
      meta: { reason: reason || "" }
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// AI: user types symptoms/diagnosis, find similar experiences + summary
router.post("/ai/symptom-match", aiQuotaRequired, async (req, res, next) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: "Text required" });

    const posts = await Post.find({ $text: { $search: String(text) } })
      .sort({ score: { $meta: "textScore" } })
      .limit(12)
      .lean();

    const system = `You are ShushthoAI Symptom Matcher. Summarize similar real community experiences. Do NOT give diagnosis; encourage consulting a doctor.`;
    const userPrompt = `User input symptoms/diagnosis: ${text}

Matching posts (JSON):
${JSON.stringify(posts, null, 2)}

Return:
1) A short summary of common themes (cost range, hospitals, tips)
2) List the top 5 most relevant post IDs (exact _id values)`;

    const aiText = await aiGenerateText({ system, user: userPrompt, temperature: 0.3 });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.symptom_match", entityType: "User", entityId: req.user._id });
    res.json({ text: aiText, matchedPosts: posts, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

// AI: summarize all posts in a category
router.post("/ai/category-summary", aiQuotaRequired, async (req, res, next) => {
  try {
    const { category } = req.body || {};
    if (!category) return res.status(400).json({ error: "Category required" });

    const posts = await Post.find({ category: String(category) }).sort({ createdAt: -1 }).limit(80).lean();

    const system = `You are ShushthoAI Post Summarizer. Summarize community experiences for a disease category in Bangladesh:
- average cost (approx)
- average recovery time (if stated)
- most recommended hospitals
- most common tips
Use bullet points.`;

    const aiText = await aiGenerateText({
      system,
      user: `Category: ${category}\nPosts JSON:\n${JSON.stringify(posts, null, 2)}`,
      temperature: 0.3
    });
    await ActivityLog.create({ actorUserId: req.user._id, action: "ai.category_summary", entityType: "User", entityId: req.user._id });
    res.json({ text: aiText, quota: req.aiUsage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
