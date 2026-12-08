import {
  ADDITIONAL_PROFILE_FIELDS,
  DEFAULT_DURATION_WEEKS,
  DEFAULT_RESULT_SETTINGS,
  labelFor,
} from "../data/formOptions";

/** Weeks to build the project: a whole number from 2 to 52 (14 if unset). */
export const durationWeeks = (value) => {
  const weeks = Math.round(Number(value));
  if (!Number.isFinite(weeks) || weeks <= 0) return DEFAULT_DURATION_WEEKS;
  return Math.min(52, Math.max(2, weeks));
};

const text = (value) => (value == null ? "" : String(value).trim());

const SKILLS = [
  ["python", "Python"],
  ["java", "Java"],
  ["webdev", "Web Development"],
  ["ml", "Machine Learning"],
];

/**
 * Convert the form's state into the JSON body for POST /process-form.
 * Pure function (no side effects) so it is easy to test.
 */
export const buildPayload = (formData) => {
  const f = formData || {};

  const programmingSkills = SKILLS.filter(([field]) => text(f[field])).map(
    ([field, name]) => `${name}: ${labelFor(field, text(f[field]))}`
  );

  const technicalAreas = [f.aiMlTechniques, f.bigDataTech, f.testing, f.methodologies]
    .map(text)
    .filter(Boolean);

  const aiMlDomains = (Array.isArray(f.aiMlInterest) ? f.aiMlInterest : [])
    .map((v) => labelFor("aiMlInterest", v))
    .filter(Boolean);

  const additionalProfile = {};
  ADDITIONAL_PROFILE_FIELDS.forEach(([field, label]) => {
    const value = text(labelFor(field, text(f[field])));
    if (value) additionalProfile[label] = value;
  });

  const hardwareSoftware = text(f.hardwareSoftware);
  const numIdeas = Number(f.resultIdeas || DEFAULT_RESULT_SETTINGS.resultIdeas) === 1 ? 1 : 3;

  return {
    api_key: text(f.key),
    // Empty -> the backend uses its DEFAULT_MODEL from .env
    model_name: text(f.modelName) || null,

    num_ideas: numIdeas,
    difficulty: f.resultDifficulty || DEFAULT_RESULT_SETTINGS.resultDifficulty,
    language: f.resultLanguage || DEFAULT_RESULT_SETTINGS.resultLanguage,
    duration_weeks: durationWeeks(f.projectDuration),

    full_name: text(f.name),
    university: text(f.university),
    gpa: text(f.gpa),
    relevant_coursework: text(f.specializedCourses),
    programming_skills: programmingSkills,

    significant_project: text(f.challengingProject),
    technical_areas: technicalAreas,

    ai_ml_domains: aiMlDomains,
    project_type: text(labelFor("projectFocus", f.projectFocus)) || null,
    implementation_preference: text(labelFor("hardwareSoftware", hardwareSoftware)) || null,
    hardware_requirements:
      hardwareSoftware === "hardware"
        ? "Required"
        : hardwareSoftware === "software"
        ? "Not Required"
        : null,

    target_industry: text(f.projectIndustry),
    data_types: text(f.dataType),
    // The form has no free-text problem statement, so leave it empty
    // (it used to receive the problem-solving *style* by mistake).
    problem_description: "",

    additional_profile: additionalProfile,
  };
};

/** Short summary of the settings, for history and the result header. */
export const describeSettings = (payload) => {
  if (!payload) return "";
  const ideas = payload.num_ideas === 1 ? "1 detailed plan" : "3 options";
  const weeks = payload.duration_weeks ? ` · ${payload.duration_weeks} weeks` : "";
  return `${ideas} · ${payload.difficulty} · ${payload.language}${weeks}`;
};
