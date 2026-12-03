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
    const fallback = window.__SKILLSWAP_FALLBACK_PARSE ? window.__SKILLSWAP_FALLBACK_PARSE(command) : {
      text: clean(command),
      count: 0,
      role: "",
      project: "",
      actions: []
    };

    const hasRaw = raw && typeof raw === "object";
    const rawParsed = hasRaw && raw.parsed && typeof raw.parsed === "object" ? raw.parsed : {};
    const parsedCount = parseInt(rawParsed.count, 10);
    let parsed = {
      text: clean(command),
      count: Number.isFinite(parsedCount) ? Math.max(0, parsedCount) : fallback.count,
      role: clean(rawParsed.role || fallback.role),
      project: clean(rawParsed.project || fallback.project),
      actions: Array.isArray(rawParsed.actions) && rawParsed.actions.length
        ? rawParsed.actions.map(clean).filter(Boolean).slice(0, 4)
        : []
    };

    const rawParticipants = Array.isArray(raw && raw.participants) ? raw.participants : [];
    let participants = rawParticipants.map((c) => {
      const gaps = Array.isArray(c && c.gaps) ? c.gaps.map(clean).filter(Boolean) : [];
      const fitValue = parseInt(c && c.fit, 10);
      return {
        name: clean(c && c.name),
        role: clean(c && c.role),
        fit: Number.isFinite(fitValue) ? fitValue : null,
        readiness: clean(c && c.readiness),
        gaps,
        action: clean(c && c.action),
        compatibility: clean(c && c.compatibility),
        availability: clean(c && c.availability),
        conflict: clean(c && c.conflict),
        learningPlan: clean(c && c.learningPlan),
        progress: clean(c && c.progress)
      };
    });
    if (!participants.length && window.__SKILLSWAP_FALLBACK_PARTICIPANTS) {
      participants = window.__SKILLSWAP_FALLBACK_PARTICIPANTS(parsed);
    }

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

    return { parsed, participants, nextActions, confidence, thought };
  }

  async function generateSkillSwapResult(command) {
    const key = typeof window !== "undefined" ? window.GEMINI_API_KEY : "";
    if (!key || String(key).includes("PASTE_YOUR_GEMINI_API_KEY_HERE")) {
      return { error: "missing gemini api key", ...normalizeResult({}, command) };
    }

    const prompt = [
      "you are the reasoning engine for an ai skill exchange workflow",
      "analyze the user command and return only valid json with no markdown and no extra text",
      "all string values must be lowercase and must not contain periods",
      "the output must be specific to the user command and must not reuse generic placeholder names or generic project text",
      "use this exact shape:",
      "{",
      '  "thought": "short orchestration thought",',
      '  "parsed": { "count": 0, "role": "", "project": "", "actions": [] },',
      '  "participants": [ { "name": "", "role": "", "fit": 0, "readiness": "", "gaps": [], "action": "", "compatibility": "", "availability": "", "conflict": "", "learningPlan": "", "progress": "" } ],',
      '  "nextActions": [],',
      '  "confidence": 0',
      "}",
      "rules:",
      "- count must reflect the explicit requested participant count, or be 0 when no count is stated",
      "- participants length must equal count",
      "- infer role and project only from the command",
      "- tailor gaps, readiness, and actions to the command intent",
      "- include availability and conflict resolution for every participant",
      "- include a structured learningPlan and progress status for every participant",
      "- use real data from the profiles or explicitly state unavailable fields",
      "- never invent participant names, scores, availability, conflicts, learning plans, or progress",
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
    const text = (((data || {}).participants || [])[0] || {}).content &&
      ((((data.participants || [])[0].content || {}).parts || [])[0] || {}).text || "";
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