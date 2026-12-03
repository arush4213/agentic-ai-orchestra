(function (root, factory) {
  const engine = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = engine;
  } else {
    root.SkillSwapEngine = engine;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DAYS = [
    ["Monday", /\bmonday\b/],
    ["Tuesday", /\btuesday\b/],
    ["Wednesday", /\bwednesday\b/],
    ["Thursday", /\bthursday\b/],
    ["Friday", /\bfriday\b/],
    ["Saturday", /\bsaturday\b/],
    ["Sunday", /\bsunday\b/]
  ];
  const PERIODS = [
    ["morning", /\bmornings?\b/],
    ["afternoon", /\bafternoons?\b/],
    ["evening", /\bevenings?\b/]
  ];
  const STOP_WORDS = new Set([
    "a", "an", "and", "basics", "for", "fundamentals", "in", "of", "or",
    "operations", "practices", "principles", "the", "to", "with"
  ]);

  function getTerms(value) {
    return String(value || "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) || [];
  }

  function getMeaningfulTerms(value) {
    return getTerms(value)
      .filter((term) => !STOP_WORDS.has(term));
  }

  function compareSkill(learningGoal, offeredSkill) {
    const goal = String(learningGoal || "").trim();
    const skill = String(offeredSkill || "").trim();
    const goalText = goal.toLowerCase();
    const skillText = skill.toLowerCase();
    if (!goal || !skill) return 0;
    if (goalText === skillText || goalText.includes(skillText) || skillText.includes(goalText)) return 1;

    const goalTerms = getMeaningfulTerms(goal);
    const skillTerms = getMeaningfulTerms(skill);
    if (!goalTerms.length || !skillTerms.length) return 0;
    const skillTermSet = new Set(skillTerms);
    const overlap = goalTerms.filter((term) => skillTermSet.has(term)).length;
    const goalCoverage = overlap / goalTerms.length;
    const skillCoverage = overlap / skillTerms.length;
    const score = 0.65 * goalCoverage + 0.35 * skillCoverage;
    return goalCoverage >= 0.45 && score >= 0.62 ? score : 0;
  }

  function findBestExchange(learner, mentor) {
    let best = null;
    (learner.learningGoals || []).forEach((goal) => {
      (mentor.skillsOffered || []).forEach((skill) => {
        const score = compareSkill(goal, skill);
        if (score > 0 && (!best || score > best.score)) {
          best = {
            learner: learner.name,
            mentor: mentor.name,
            goal,
            skill,
            score
          };
        }
      });
    });
    return best;
  }

  function getAvailabilitySlots(value) {
    const text = String(value || "").toLowerCase();
    const slots = new Set();
    const dayPattern = DAYS.map(([day]) => day.toLowerCase()).join("|");
    const dayListPattern = `(?:${dayPattern})(?:\\s*(?:,|and|&)\\s*(?:${dayPattern}))*`;
    const periodPattern = PERIODS.map(([period]) => period).join("|");
    const groupedAvailability = new RegExp(`(${dayListPattern})\\s+(${periodPattern})s?\\b`, "g");
    let group;

    while ((group = groupedAvailability.exec(text)) !== null) {
      const days = DAYS.filter(([, pattern]) => pattern.test(group[1])).map(([day]) => day);
      const period = PERIODS.find(([, pattern]) => pattern.test(group[2]))[0];
      days.forEach((day) => slots.add(`${day} ${period}`));
    }

    const weekdayPeriod = text.match(/\bweekdays?\s+(morning|afternoon|evening)s?\b/);
    if (weekdayPeriod) {
      ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].forEach((day) => {
        slots.add(`${day} ${weekdayPeriod[1]}`);
      });
    }

    const weekendPeriod = text.match(/\bweekends?\s+(morning|afternoon|evening)s?\b/);
    if (weekendPeriod) {
      ["Saturday", "Sunday"].forEach((day) => {
        slots.add(`${day} ${weekendPeriod[1]}`);
      });
    }
    return Array.from(slots);
  }

  function getSchedulingInfo(first, second) {
    const firstSlots = new Set(getAvailabilitySlots(first.availability));
    const sharedSlots = getAvailabilitySlots(second.availability).filter((slot) => firstSlots.has(slot));
    const notes = [first, second]
      .filter((profile) => profile.conflict && !/no scheduling conflict/i.test(profile.conflict))
      .map((profile) => `${profile.name}: ${profile.conflict}`);
    return {
      sharedSlots,
      notes,
      status: sharedSlots.length
        ? "Shared availability found"
        : "No overlap could be confirmed from the listed availability"
    };
  }

  function createLearningPlan(exchange, sharedSlots) {
    const timeStep = sharedSlots.length
      ? `Schedule a session during ${sharedSlots.join(" or ")}.`
      : "Agree on a shared session time before starting; the listed availability does not overlap.";
    return [
      timeStep,
      `Set a practical outcome for learning ${exchange.goal}.`,
      `Practice ${exchange.goal} with ${exchange.mentor}'s ${exchange.skill} expertise.`,
      "Review a small exercise or task together and note the learner's next step."
    ];
  }

  function recommendExchanges(profiles, requestedCount) {
    const limit = Number.isFinite(requestedCount)
      ? Math.max(1, Math.min(8, Math.floor(requestedCount)))
      : 4;
    const recommendations = [];

    for (let firstIndex = 0; firstIndex < profiles.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < profiles.length; secondIndex += 1) {
        const first = profiles[firstIndex];
        const second = profiles[secondIndex];
        const exchanges = [
          findBestExchange(first, second),
          findBestExchange(second, first)
        ].filter(Boolean);
        if (!exchanges.length) continue;

        const scheduling = getSchedulingInfo(first, second);
        const averageSkillScore = exchanges.reduce((sum, exchange) => sum + exchange.score, 0) / exchanges.length;
        const fit = Math.round(100 * (0.7 * averageSkillScore + 0.3 * (exchanges.length / 2)));
        recommendations.push({
          participants: [first, second],
          exchanges,
          reciprocal: exchanges.length === 2,
          fit,
          scheduling,
          learningPlans: exchanges.map((exchange) => ({
            ...exchange,
            steps: createLearningPlan(exchange, scheduling.sharedSlots)
          }))
        });
      }
    }

    recommendations.sort((first, second) =>
      Number(second.reciprocal) - Number(first.reciprocal) ||
      Number(second.scheduling.sharedSlots.length > 0) - Number(first.scheduling.sharedSlots.length > 0) ||
      second.fit - first.fit
    );
    return recommendations.slice(0, limit);
  }

  return { getAvailabilitySlots, recommendExchanges };
});
