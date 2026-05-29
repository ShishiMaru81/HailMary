function getGeminiEndpoint() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Missing GEMINI_API_KEY");
  return `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
    key
  )}`;
}

async function geminiGenerateText({ system, user, temperature = 0.4 }) {
  const endpoint = getGeminiEndpoint();

  const body = {
    contents: [
      ...(system
        ? [
            {
              role: "user",
              parts: [{ text: `SYSTEM:\n${system}` }]
            }
          ]
        : []),
      { role: "user", parts: [{ text: user }] }
    ],
    generationConfig: { temperature, maxOutputTokens: 800 }
  };

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    const msg = `Gemini API error (${resp.status}): ${text || resp.statusText}`;
    const err = new Error(msg);
    err.statusCode = 502;
    throw err;
  }

  const data = await resp.json();
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const out = parts.map((p) => p.text).filter(Boolean).join("\n").trim();
  return out || "Sorry, I couldn't generate a response.";
}

module.exports = { geminiGenerateText };

