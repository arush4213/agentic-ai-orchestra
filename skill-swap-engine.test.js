const test = require("node:test");
const assert = require("node:assert/strict");
const { getAvailabilitySlots, recommendExchanges } = require("./skill-swap-engine.js");

function participant(name, skillsOffered, learningGoals, availability, conflict = "No scheduling conflict") {
  return { name, skillsOffered, learningGoals, availability, conflict };
}

test("recommends a complementary pair with a data-derived fit and learning steps", () => {
  const profiles = [
    participant("Alex", ["UX research", "accessibility"], ["Cloud observability fundamentals"], "Monday and Wednesday evenings"),
    participant("Riley", ["Kubernetes", "observability"], ["Cloud security practices"], "Monday and Friday evenings")
  ];

  const [match] = recommendExchanges(profiles);

  assert.equal(match.exchanges.length, 1);
  assert.equal(match.exchanges[0].learner, "Alex");
  assert.equal(match.exchanges[0].mentor, "Riley");
  assert.equal(match.exchanges[0].goal, "Cloud observability fundamentals");
  assert.equal(match.exchanges[0].skill, "observability");
  assert.equal(match.fit, 85);
  assert.deepEqual(match.scheduling.sharedSlots, ["Monday evening"]);
  assert.match(match.learningPlans[0].steps[2], /observability expertise/);
});

test("marks reciprocal exchanges and expands weekday availability", () => {
  const profiles = [
    participant("Jordan", ["SQL"], ["Dashboard design"], "Weekday afternoons"),
    participant("Taylor", ["Dashboard design"], ["SQL"], "Tuesday and Friday afternoons")
  ];

  const [match] = recommendExchanges(profiles);

  assert.equal(match.reciprocal, true);
  assert.equal(match.exchanges.length, 2);
  assert.equal(match.fit, 100);
  assert.deepEqual(match.scheduling.sharedSlots, ["Tuesday afternoon", "Friday afternoon"]);
  assert.deepEqual(getAvailabilitySlots("Monday mornings and Tuesday evenings"), [
    "Monday morning",
    "Tuesday evening"
  ]);
});

test("does not claim a match or shared time when profile data does not support either", () => {
  const profiles = [
    participant("Alex", ["UX research"], ["Cloud observability"], "Monday evenings"),
    participant("Casey", ["Threat modeling"], ["Kubernetes operations"], "Tuesday afternoons")
  ];

  assert.deepEqual(recommendExchanges(profiles), []);
  assert.deepEqual(getAvailabilitySlots("Weekday afternoons"), [
    "Monday afternoon",
    "Tuesday afternoon",
    "Wednesday afternoon",
    "Thursday afternoon",
    "Friday afternoon"
  ]);
});

test("flags non-overlapping schedules and preserves profile conflict notes", () => {
  const profiles = [
    participant("Alex", ["Threat modeling"], ["Cloud observability"], "Monday evenings"),
    participant("Riley", ["Observability"], ["Kubernetes operations"], "Friday afternoons", "Friday slot unavailable; Monday alternative proposed")
  ];

  const [match] = recommendExchanges(profiles);

  assert.deepEqual(match.scheduling.sharedSlots, []);
  assert.equal(match.scheduling.status, "No overlap could be confirmed from the listed availability");
  assert.deepEqual(match.scheduling.notes, ["Riley: Friday slot unavailable; Monday alternative proposed"]);
  assert.match(match.learningPlans[0].steps[0], /does not overlap/);
});
