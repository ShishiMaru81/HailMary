require("dotenv").config();
const path = require("path");
const express = require("express");

const apiApp = require("./api/src/app");

const app = apiApp;

// Serve static SPA
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`ShushthoAI dev server running on http://localhost:${port}`);
});
