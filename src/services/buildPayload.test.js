import { buildPayload, describeSettings } from "./buildPayload";

const form = {
  key: "  secret-key  ",
  name: "Asha",
  university: "BBDU",
  gpa: "7.5",
  specializedCourses: "AI, DBMS",
  python: "2",
  java: "1",
  webdev: "",
  ml: "3",
  aiMlInterest: ["computerVision", "generativeAi"],
  projectFocus: "realWorld",
  hardwareSoftware: "software",
  problemSolving: "balanced",
  hobbies: "Photography",
  teamOrIndividual: "team",
  year: "4",
  internships: "   ",
  resultIdeas: "1",
  resultDifficulty: "hard",
  resultLanguage: "hindi",
};

test("converts coded values to readable labels", () => {
  const p = buildPayload(form);
  expect(p.programming_skills).toEqual([
    "Python: Intermediate",
    "Java: Beginner",
    "Machine Learning: Advanced",
  ]);
  expect(p.ai_ml_domains).toEqual(["Computer Vision", "Generative AI"]);
  expect(p.project_type).toBe("Real-world Problem");
  expect(p.implementation_preference).toBe("Software-based");
  expect(p.hardware_requirements).toBe("Not Required");
});

test("sends previously dropped answers in additional_profile, skipping blanks", () => {
  const p = buildPayload(form);
  expect(p.additional_profile["Hobbies / skills outside CS"]).toBe("Photography");
  expect(p.additional_profile["Team or individual project"]).toBe("Team-based");
  expect(p.additional_profile["Current year of study"]).toBe("4th Year");
  expect(p.additional_profile["Problem-solving approach"]).toBe(
    "Balance planning and adaptability"
  );
  expect(p.additional_profile).not.toHaveProperty("Internships / work experience");
});

test("problem-solving style is no longer sent as the problem statement", () => {
  expect(buildPayload(form).problem_description).toBe("");
});

test("result settings and trimmed api key", () => {
  const p = buildPayload(form);
  expect(p.api_key).toBe("secret-key");
  expect(p.num_ideas).toBe(1);
  expect(p.difficulty).toBe("hard");
  expect(p.language).toBe("hindi");
  expect(p).not.toHaveProperty("model_name");
});

test("defaults when settings are missing", () => {
  const p = buildPayload({ key: "k" });
  expect(p.num_ideas).toBe(3);
  expect(p.difficulty).toBe("medium");
  expect(p.language).toBe("english");
  expect(p.programming_skills).toEqual([]);
  expect(p.project_type).toBeNull();
});

test("a model name (e.g. from an old saved draft) is never sent", () => {
  expect(buildPayload({ modelName: "gemini/x" })).not.toHaveProperty("model_name");
});

test("describeSettings", () => {
  expect(describeSettings({ num_ideas: 3, difficulty: "easy", language: "english" })).toBe(
    "3 options · easy · english"
  );
});

test("duration is sent in weeks and kept in a sane range", () => {
  expect(buildPayload({}).duration_weeks).toBe(14);
  expect(buildPayload({ projectDuration: "8" }).duration_weeks).toBe(8);
  expect(buildPayload({ projectDuration: "1" }).duration_weeks).toBe(2);
  expect(buildPayload({ projectDuration: "500" }).duration_weeks).toBe(52);
  expect(buildPayload({ projectDuration: "abc" }).duration_weeks).toBe(14);
  expect(describeSettings({ num_ideas: 1, difficulty: "hard", language: "hindi", duration_weeks: 8 })).toBe(
    "1 detailed plan · hard · hindi · 8 weeks"
  );
});
