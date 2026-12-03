(function () {
  const MODEL = (window.GEMINI_MODEL && String(window.GEMINI_MODEL).trim()) || "gemini-2.0-flash";
  const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent";

  function clean(text) {
    return String(text || "").replace(/\./g, "").toLowerCase().trim();
  }

  function safeJsonParse(text) {
    if (!text) return null;
    const trimmed = String(text).trim();
    try {
      return JSON.parse(trimmed);
    } catch (e) {}
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (e) {}
    }
    return null;
  }

  function normalizeResult(raw, command) {
    const rawActions = Array.isArray(raw && raw.nextActions) ? raw.nextActions : [];
    let nextActions = rawActions.map(clean).filter(Boolean).slice(0, 5);
    if (!nextActions.length) {
      nextActions = [
        "schedule the first complementary skill exchange session",
        "create a focused learning plan for identified skill gaps",
        "review progress and propose follow-up matches"
      ];
    }

    const confidenceValue = parseInt(raw && raw.confidence, 10);
    const confidence = Number.isFinite(confidenceValue) ? Math.min(100, Math.max(0, confidenceValue)) : null;
    const thought = clean(raw && raw.thought) || "applying the skill exchange workflow";

    return { nextActions, confidence, thought };
  }

  async function generateSkillSwapResult(command) {
    const key = typeof window !== "undefined" ? window.GEMINI_API_KEY : "";
    if (!key || String(key).includes("PASTE_YOUR_GEMINI_API_KEY_HERE")) {
      return { error: "missing gemini api key", ...normalizeResult({}, command) };
    }

    const prompt = [
      "you are the reasoning engine for an ai skill exchange workflow",
      "recommend workflow next actions for the user command and return only valid json with no markdown or extra text",
      "all string values must be lowercase and must not contain periods",
      "use this exact shape:",
      "{",
      '  "thought": "short orchestration thought",',
      '  "nextActions": [],',
      '  "confidence": 0',
      "}",
      "rules:",
      "- do not return participant profiles or claim to have checked profile data",
      "- do not invent session confirmations or participant availability",
      "- keep actions relevant to the requested skill exchange workflow",
      "- keep output factual and concise",
      "user command:",
      clean(command)
    ].join("\n");

    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": String(key)
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.8,
            topP: 0.95,
            maxOutputTokens: 1400,
            responseMimeType: "application/json"
          }
        })
      });
    } catch (e) {
      const msg = clean((e && e.message) ? e.message : "gemini request failed");
      console.warn("skillswap gemini request error", e);
      return { error: msg, ...normalizeResult({}, command) };
    }

    if (!response.ok) {
      let detail = "";
      try {
        const err = await response.json();
        detail = clean(err && err.error && err.error.message ? err.error.message : "");
      } catch (e) {}
      console.warn("skillswap gemini response error", response.status, detail);
      return { error: clean("gemini request failed " + (detail || response.status)), ...normalizeResult({}, command) };
    }

    let data;
    try {
      data = await response.json();
    } catch (e) {
      console.warn("skillswap gemini json parse error", e);
      return { error: "gemini returned unreadable output", ...normalizeResult({}, command) };
    }
    const text = (((data || {}).candidates || [])[0] || {}).content &&
      ((((data.candidates || [])[0].content || {}).parts || [])[0] || {}).text || "";
    const raw = safeJsonParse(text);
    if (!raw) {
      console.warn("skillswap gemini payload parse failed", text);
      return { error: "gemini returned unreadable output", ...normalizeResult({}, command) };
    }
    const normalized = normalizeResult(raw, command);
    normalized.source = "gemini";
    return normalized;
  }

  window.SkillSwapReasoning = { generateSkillSwapResult };
})();