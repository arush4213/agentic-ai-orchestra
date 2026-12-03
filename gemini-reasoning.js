(function () {
  const MODEL = (window.GEMINI_MODEL && String(window.GEMINI_MODEL).trim()) || "gemini-2.0-flash";
  const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":streamGenerateContent?alt=sse";

  function getPlanLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^(?:\d+[.)]\s*|[-*]\s*)/, ""))
      .filter((line) => line && !/^plan:?\s*$/i.test(line))
      .slice(0, 10);
  }

  async function generateSkillSwapPlan(command, onUpdate) {
    const key = typeof window !== "undefined" ? window.GEMINI_API_KEY : "";
    if (!key || String(key).includes("PASTE_YOUR_GEMINI_API_KEY_HERE")) {
      return { error: "Gemini API key is not configured" };
    }

    const prompt = [
      "Create a user-visible plan for the SkillSwap AI request below.",
      "Return only seven concise action steps, one step per line, in the required workflow order:",
      "1. Analyze participant profiles, skills, learning goals, and availability.",
      "2. Identify skill gaps and expertise participants can offer.",
      "3. Match complementary participants and assess compatibility.",
      "4. Resolve availability conflicts and unsuitable matches.",
      "5. Create learning plans with objectives and session durations.",
      "6. Plan simulated learning sessions, record updates, and invitations.",
      "7. Evaluate progress and recommend follow-up sessions or alternate matches.",
      "Tailor each step to the request. Do not claim actions have already happened.",
      "Do not provide hidden chain-of-thought or private deliberation; provide only the concise action plan.",
      "Do not add an introduction, conclusion, markdown, or extra steps.",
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
      if (typeof onUpdate === "function") onUpdate(getPlanLines(generatedText));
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

    const plan = getPlanLines(generatedText);
    if (!plan.length) {
      return { error: parseError ? "Gemini returned an unreadable planning response" : "Gemini returned no planning steps" };
    }

    return { plan, nextActions: plan.slice(-3) };
  }

  window.SkillSwapReasoning = { generateSkillSwapPlan };
})();
