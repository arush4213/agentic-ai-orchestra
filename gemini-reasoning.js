(function () {
  const MODEL = (window.GEMINI_MODEL && String(window.GEMINI_MODEL).trim()) || "gemini-2.0-flash";
  const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":streamGenerateContent?alt=sse";

  function getPlanLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^(?:\d+[.)]\s*|[-*]\s*)/, ""))
      .filter((line) => line && !/^plan:?\s*$/i.test(line));
  }

  function getPlanningUpdate(text) {
    const source = String(text || "");
    const planMatch = /(?:^|\n)\s*plan:\s*/i.exec(source);
    const summaryMatch = /(?:^|\n)\s*summary:\s*/i.exec(source);
    const summaryStart = summaryMatch ? summaryMatch.index + summaryMatch[0].length : 0;
    const summaryEnd = planMatch ? planMatch.index : source.length;
    const summary = summaryMatch ? source.slice(summaryStart, summaryEnd).trim() : "";
    const planText = planMatch
      ? source.slice(planMatch.index + planMatch[0].length)
      : source.replace(/^\s*summary:\s*[^\n]*\n?/i, "");

    return { summary, plan: getPlanLines(planText) };
  }

  async function generateSkillSwapPlan(command, onUpdate) {
    const key = typeof window !== "undefined" ? window.GEMINI_API_KEY : "";
    if (!key || String(key).includes("PASTE_YOUR_GEMINI_API_KEY_HERE")) {
      return { error: "Gemini API key is not configured" };
    }

    const prompt = [
      "Act as the Lead Orchestrator for the SkillSwap AI request below.",
      "Create a task-specific plan by deciding which work is needed, how to delegate it, and in what order.",
      "Available sub-agents:",
      "- Profile & Skill Gap Analyst: reviews participant profiles, skills, learning goals, and availability.",
      "- Matching & Learning Planner: finds complementary expertise, assesses compatibility, resolves scheduling, and drafts learning plans.",
      "The participant workbook is processed locally by these sub-agents; you do not receive its rows.",
      "Return exactly this format:",
      "SUMMARY: a brief user-facing explanation of the approach, at most two sentences",
      "PLAN:",
      "one concise, request-specific action per line; choose the number and order of actions yourself",
      "Tailor delegation and steps to the request. Do not claim work has already happened.",
      "Do not reveal hidden chain-of-thought, private deliberation, or internal scratchpad. Give only the concise decision summary and action plan.",
      "Do not add markdown, a preamble, or a conclusion.",
      "Request:",
      String(command || "").trim()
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
            temperature: 0.3,
            topP: 0.9,
            maxOutputTokens: 700,
            responseMimeType: "text/plain"
          }
        })
      });
    } catch (error) {
      console.error("SkillSwap Gemini planning request failed", error);
      return { error: error && error.message ? error.message : "Gemini planning request failed" };
    }

    if (!response.ok) {
      let detail = "";
      try {
        const payload = await response.json();
        detail = payload && payload.error && payload.error.message ? payload.error.message : "";
      } catch (error) {
        console.warn("Could not read Gemini planning error response", error);
      }
      const message = detail || `Gemini planning request failed with status ${response.status}`;
      console.error(message);
      return { error: message };
    }

    if (!response.body || typeof response.body.getReader !== "function") {
      return { error: "This browser does not support streamed Gemini planning" };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let generatedText = "";
    let parseError = null;

    const consumeEvent = (event) => {
      const data = event.split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n");
      if (!data || data === "[DONE]") return;

      let payload;
      try {
        payload = JSON.parse(data);
      } catch (error) {
        parseError = error;
        console.warn("Could not parse a Gemini planning stream event", error);
        return;
      }

      const parts = (((payload || {}).candidates || [])[0] || {}).content;
      const text = parts && Array.isArray(parts.parts)
        ? parts.parts.map((part) => part.text || "").join("")
        : "";
      if (!text) return;

      generatedText += text;
      if (typeof onUpdate === "function") {
        const update = getPlanningUpdate(generatedText);
        onUpdate(update.plan, update.summary);
      }
    };

    try {
      while (true) {
        const result = await reader.read();
        buffer += decoder.decode(result.value || new Uint8Array(), { stream: !result.done });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";
        events.forEach(consumeEvent);
        if (result.done) break;
      }
      if (buffer.trim()) consumeEvent(buffer);
    } catch (error) {
      console.error("SkillSwap Gemini planning stream failed", error);
      return { error: error && error.message ? error.message : "Gemini planning stream failed" };
    }

    const update = getPlanningUpdate(generatedText);
    const plan = update.plan;
    if (!plan.length) {
      return { error: parseError ? "Gemini returned an unreadable planning response" : "Gemini returned no planning steps" };
    }

    return { plan, summary: update.summary, nextActions: plan.slice(-3) };
  }

  window.SkillSwapReasoning = { generateSkillSwapPlan };
})();
