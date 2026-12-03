(function () {
  const MODEL = (window.GEMINI_MODEL && String(window.GEMINI_MODEL).trim()) || "gemini-2.0-flash";
  const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent";

  function clean(text) {
    return String(text || "").replace(/\./g, "").toLowerCase().trim();
  }

  function hashSeed(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pick(arr, seed, offset) {
    if (!arr || !arr.length) return "";
    return arr[(seed + offset) % arr.length];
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
    const fallback = window.__HRX_FALLBACK_PARSE ? window.__HRX_FALLBACK_PARSE(command) : {
      text: clean(command),
      count: 4,
      role: "talent specialist",
      project: "strategic initiative",
      actions: ["match", "assess", "schedule"]
    };

    const hasRaw = raw && typeof raw === "object";
    const rawParsed = hasRaw && raw.parsed && typeof raw.parsed === "object" ? raw.parsed : {};
    let parsed = {
      text: clean(command),
      count: Math.min(8, Math.max(2, parseInt(rawParsed.count, 10) || fallback.count)),
      role: clean(rawParsed.role || fallback.role),
      project: clean(rawParsed.project || fallback.project),
      actions: Array.isArray(rawParsed.actions) && rawParsed.actions.length
        ? rawParsed.actions.map(clean).filter(Boolean).slice(0, 4)
        : fallback.actions
    };
    const cmd = clean(command);
    if (parsed.project === "fintech cloud migration" && !cmd.includes("fintech")) parsed.project = fallback.project;
    if (parsed.role === "backend engineer" && !cmd.includes("backend engineer") && !cmd.includes("backend")) parsed.role = fallback.role;

    const rawCandidates = Array.isArray(raw && raw.candidates) ? raw.candidates : [];
    let candidates = rawCandidates.slice(0, parsed.count).map((c, i) => {
      const gaps = Array.isArray(c && c.gaps) ? c.gaps.map(clean).filter(Boolean) : [];
      const fit = Math.min(99, Math.max(60, parseInt(c && c.fit, 10) || (92 - i)));
      return {
        name: clean((c && c.name) || ("candidate " + (i + 1))),
        role: clean((c && c.role) || parsed.role),
        fit,
        readiness: clean((c && c.readiness) || "ready with guided ramp"),
        gaps: gaps.length ? gaps.slice(0, 3) : ["none identified"],
        action: clean((c && c.action) || "profile shortlisted"),
        compatibility: clean((c && c.compatibility) || (fit >= 92 ? "high compatibility" : fit >= 84 ? "good compatibility" : "conditional compatibility")),
        availability: clean((c && c.availability) || "available next week"),
        conflict: clean((c && c.conflict) || "no scheduling conflict"),
        learningPlan: clean((c && c.learningPlan) || "3-session mentorship plan"),
        progress: clean((c && c.progress) || "baseline set; biweekly evaluation scheduled")
      };
    });

    if (!candidates.length) {
      candidates = window.__HRX_FALLBACK_CANDIDATES ? window.__HRX_FALLBACK_CANDIDATES(parsed) : [];
    }
    if (candidates.length < parsed.count && window.__HRX_FALLBACK_CANDIDATES) {
      const extra = window.__HRX_FALLBACK_CANDIDATES(parsed);
      for (let i = candidates.length; i < parsed.count && i < extra.length; i++) candidates.push(extra[i]);
    }
    candidates = candidates.slice(0, parsed.count);

    const rawActions = Array.isArray(raw && raw.nextActions) ? raw.nextActions : [];
    const nextActions = (rawActions.length ? rawActions : [
      "confirm top matches with project lead for " + parsed.project,
      "launch targeted upskilling plan for flagged skill gaps before full allocation",
      "send intro sync invites and track responses within 24 hours"
    ]).map(clean).filter(Boolean).slice(0, 5);

    const confidence = Math.min(99, Math.max(70, parseInt(raw && raw.confidence, 10) || (90 + (hashSeed(command) % 8))));
    let thought = clean((raw && raw.thought) || ("deconstructing task for " + parsed.project + " and routing to talent exchange sub-agent"));
    if (thought.includes("fintech cloud migration") && !clean(command).includes("fintech")) {
      thought = clean("deconstructing task for " + parsed.project + " and routing to talent exchange sub-agent");
    }

    return { parsed, candidates, nextActions, confidence, thought };
  }

  async function generateHRXResult(command) {
    const key = typeof window !== "undefined" ? window.GEMINI_API_KEY : "";
    if (!key || String(key).includes("PASTE_YOUR_GEMINI_API_KEY_HERE")) {
      return { error: "missing gemini api key", ...normalizeResult({}, command) };
    }

    const seed = hashSeed(clean(command));
    const prompt = [
      "you are the reasoning engine for an ai human resource exchange workflow",
      "analyze the user command and return only valid json with no markdown and no extra text",
      "all string values must be lowercase and must not contain periods",
      "the output must be specific to the user command and must not reuse generic placeholder names or generic project text",
      "use this exact shape:",
      "{",
      '  "thought": "short orchestration thought",',
      '  "parsed": { "count": 4, "role": "backend engineer", "project": "fintech cloud migration", "actions": ["match","assess","schedule"] },',
      '  "candidates": [ { "name": "alex mercer", "role": "backend engineer", "fit": 96, "readiness": "ready now", "gaps": ["cloud observability"], "action": "intro sync proposed", "compatibility": "high compatibility", "availability": "available next week", "conflict": "no scheduling conflict", "learningPlan": "3-session mentorship plan", "progress": "baseline set; biweekly evaluation scheduled" } ],',
      '  "nextActions": ["confirm top matches with project lead", "send simulated session invitations", "track progress with biweekly evaluation"],',
      '  "confidence": 96',
      "}",
      "rules:",
      "- count should reflect the command and be between 2 and 8",
      "- candidates length must equal count",
      "- infer role and project from the command; do not default to fintech cloud migration unless the command says so",
      "- tailor gaps, readiness, and actions to the command intent",
      "- include availability and conflict resolution for every candidate",
      "- include a structured learningPlan and progress status for every candidate",
      "- produce varied realistic candidate names and fit scores",
      "- keep output realistic and concise",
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
      console.warn("hrx gemini request error", e);
      return { error: msg, ...normalizeResult({}, command) };
    }

    if (!response.ok) {
      let detail = "";
      try {
        const err = await response.json();
        detail = clean(err && err.error && err.error.message ? err.error.message : "");
      } catch (e) {}
      console.warn("hrx gemini response error", response.status, detail);
      return { error: clean("gemini request failed " + (detail || response.status)), ...normalizeResult({}, command) };
    }

    let data;
    try {
      data = await response.json();
    } catch (e) {
      console.warn("hrx gemini json parse error", e);
      return { error: "gemini returned unreadable output", ...normalizeResult({}, command) };
    }
    const text = (((data || {}).candidates || [])[0] || {}).content &&
      (((data.candidates[0].content || {}).parts || [])[0] || {}).text || "";
    const raw = safeJsonParse(text);
    if (!raw) {
      console.warn("hrx gemini payload parse failed", text);
      return { error: "gemini returned unreadable output", ...normalizeResult({}, command) };
    }
    const normalized = normalizeResult(raw, command);
    normalized.source = "gemini";
    return normalized;
  }

  window.HRXGeminiReasoning = { generateHRXResult };
})();