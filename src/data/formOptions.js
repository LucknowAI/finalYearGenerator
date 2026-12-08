// Single source of truth for coded form answers.
// The form shows these options, and buildPayload turns the stored values
// (e.g. "realWorld") back into readable labels (e.g. "Real-world Problem")
// before they are sent to the AI.

export const SKILL_LEVEL_OPTIONS = [
  { value: "1", label: "Beginner" },
  { value: "2", label: "Intermediate" },
  { value: "3", label: "Advanced" },
];

export const YEAR_OPTIONS = [
  { value: "1", label: "1st Year" },
  { value: "2", label: "2nd Year" },
  { value: "3", label: "3rd Year" },
  { value: "4", label: "4th Year" },
];

export const AI_ML_INTEREST_OPTIONS = [
  { value: "computerVision", label: "Computer Vision" },
  { value: "nlp", label: "Natural Language Processing" },
  { value: "reinforcementLearning", label: "Reinforcement Learning" },
  { value: "generativeAi", label: "Generative AI" },
  { value: "robotics", label: "Robotics" },
  { value: "expertSystems", label: "Expert Systems" },
  { value: "evolutionaryComputation", label: "Evolutionary Computation" },
  { value: "aiEthics", label: "AI Ethics and Fairness" },
  { value: "explainableAi", label: "Explainable AI" },
  { value: "other", label: "Other" },
];

export const RESEARCH_INTEREST_OPTIONS = [
  { value: "theoretical", label: "Theoretical Research" },
  { value: "practical", label: "Practical Applications" },
];

export const POST_GRAD_ROLE_OPTIONS = [
  { value: "dataScientist", label: "Data Scientist" },
  { value: "mlEngineer", label: "Machine Learning Engineer" },
  { value: "aiResearcher", label: "AI Researcher" },
  { value: "fullStackDeveloper", label: "Full-stack Developer with AI focus" },
  { value: "cloudAiArchitect", label: "Cloud AI Architect" },
  { value: "aiProductManager", label: "AI Product Manager" },
  { value: "other", label: "Other" },
];

export const YES_NO_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const TEAM_OPTIONS = [
  { value: "team", label: "Team-based" },
  { value: "individual", label: "Individual" },
];

export const PROJECT_FOCUS_OPTIONS = [
  { value: "realWorld", label: "Real-world Problem" },
  { value: "theoretical", label: "Theoretical/Research" },
];

export const HARDWARE_SOFTWARE_OPTIONS = [
  { value: "hardware", label: "Hardware Components" },
  { value: "software", label: "Software-based" },
];

export const PROBLEM_SOLVING_OPTIONS = [
  { value: "detailedPlanning", label: "Plan everything in detail" },
  { value: "adaptable", label: "Dive in and figure out as I go" },
  { value: "balanced", label: "Balance planning and adaptability" },
];

export const GOAL_PREFERENCE_OPTIONS = [
  { value: "defined", label: "Clear, defined goals" },
  { value: "openEnded", label: "Open-ended exploration" },
];

export const THINKING_STYLE_OPTIONS = [
  { value: "bigPicture", label: "Big-picture thinker" },
  { value: "detailOriented", label: "Detail-oriented" },
];

export const WORK_LIFE_OPTIONS = [
  { value: "important", label: "Important" },
  { value: "notImportant", label: "Not Important" },
];

// ---- Result settings (new) ----
export const NUM_IDEAS_OPTIONS = [
  { value: "3", label: "3 project options to compare" },
  { value: "1", label: "1 detailed project plan" },
];

export const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard / Ambitious" },
];

export const LANGUAGE_OPTIONS = [
  { value: "english", label: "English" },
  { value: "hindi", label: "Hindi (हिंदी)" },
  { value: "hinglish", label: "Hinglish" },
];

// How long the student has to build the project. The ideas and the
// week-by-week plan are sized to it.
export const DURATION_OPTIONS = [
  { value: "4", label: "1 month (4 weeks)" },
  { value: "6", label: "6 weeks" },
  { value: "8", label: "2 months (8 weeks)" },
  { value: "12", label: "3 months (12 weeks)" },
  { value: "14", label: "1 semester (14 weeks)" },
  { value: "16", label: "4 months (16 weeks)" },
  { value: "24", label: "6 months (24 weeks)" },
  { value: "36", label: "2 semesters (36 weeks)" },
];

export const DEFAULT_DURATION_WEEKS = 14;

export const DEFAULT_RESULT_SETTINGS = {
  resultIdeas: "3",
  resultDifficulty: "medium",
  resultLanguage: "english",
  projectDuration: String(DEFAULT_DURATION_WEEKS),
};

// Which options belong to which coded field.
export const CODED_FIELD_OPTIONS = {
  year: YEAR_OPTIONS,
  python: SKILL_LEVEL_OPTIONS,
  java: SKILL_LEVEL_OPTIONS,
  webdev: SKILL_LEVEL_OPTIONS,
  ml: SKILL_LEVEL_OPTIONS,
  aiMlInterest: AI_ML_INTEREST_OPTIONS,
  researchInterest: RESEARCH_INTEREST_OPTIONS,
  postGradRole: POST_GRAD_ROLE_OPTIONS,
  furtherStudies: YES_NO_OPTIONS,
  teamOrIndividual: TEAM_OPTIONS,
  startupInterest: YES_NO_OPTIONS,
  projectFocus: PROJECT_FOCUS_OPTIONS,
  hardwareSoftware: HARDWARE_SOFTWARE_OPTIONS,
  problemSolving: PROBLEM_SOLVING_OPTIONS,
  goalPreference: GOAL_PREFERENCE_OPTIONS,
  thinkingStyle: THINKING_STYLE_OPTIONS,
  workLifeBalance: WORK_LIFE_OPTIONS,
};

// Answers that used to be dropped. They are now sent to the AI as
// { "label": "answer" } in `additional_profile`.
export const ADDITIONAL_PROFILE_FIELDS = [
  ["year", "Current year of study"],
  ["internships", "Internships / work experience"],
  ["interestAreas", "Primary areas of interest in CS"],
  ["proficiency", "Self-rated overall proficiency (1-5)"],
  ["openSource", "Open-source contributions"],
  ["aiMlProjects", "Significant AI/ML projects"],
  ["mlAlgorithms", "Familiar ML algorithms"],
  ["deepLearning", "Deep learning experience"],
  ["researchInterest", "Theoretical vs practical research interest"],
  ["challenges", "Biggest challenges they see in AI/ML"],
  ["competitions", "AI/ML competitions experience"],
  ["toolsPlatforms", "AI/ML tools or platforms of interest"],
  ["postGradRole", "Target role after graduation"],
  ["companiesIndustries", "Companies or industries of interest"],
  ["furtherStudies", "Considering further studies"],
  ["careerVision", "Career vision in 5 years"],
  ["aiMlExcitement", "What excites them about AI/ML"],
  ["projectSize", "Preferred project size and scope"],
  ["teamOrIndividual", "Team or individual project"],
  ["startupInterest", "Interested in startup potential"],
  ["publicationImportance", "Importance of publication / patent"],
  ["problemSolving", "Problem-solving approach"],
  ["challengingTasks", "Approach to challenging tasks"],
  ["learningMethod", "Preferred learning method"],
  ["comfortAmbiguity", "Comfort with ambiguity (1-5)"],
  ["goalPreference", "Defined goals vs open-ended exploration"],
  ["setbacks", "How they handle setbacks"],
  ["thinkingStyle", "Thinking style"],
  ["workLifeBalance", "Importance of work-life balance"],
  ["otherFields", "Other academic fields of interest"],
  ["globalIssues", "Global issues they care about"],
  ["hobbies", "Hobbies / skills outside CS"],
  ["interdisciplinaryProjects", "Interest in interdisciplinary projects"],
  ["inspiringCourses", "Inspiring non-CS courses"],
  ["emergingTech", "Exciting emerging technologies"],
];

/** Turn a stored value into its human-readable label. */
export const labelFor = (field, value) => {
  const options = CODED_FIELD_OPTIONS[field];
  if (!options) return value;
  const match = options.find((o) => o.value === value);
  return match ? match.label : value;
};
