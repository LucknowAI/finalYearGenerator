import React, { useEffect, useMemo, useRef, useState } from "react";
import Cookies from "js-cookie";
import { useNavigate } from "react-router-dom";
import {
  LuArrowLeft, LuArrowRight, LuBriefcase, LuCircleAlert, LuCircleCheck, LuClock, LuCode,
  LuGlobe, LuKey, LuLightbulb, LuLoaderCircle, LuMessageSquarePlus,
  LuSlidersHorizontal, LuSparkles, LuTarget, LuUser, LuWrench,
} from "react-icons/lu";
import InputField from "../components/form/InputField";
import TextAreaField from "../components/form/TextAreaField";
import ChecklistGroup from "../components/form/CheckListGroup";
import ChoiceChips from "../components/form/ChoiceChips";
import SkillMatrix from "../components/form/SkillMatrix";
import SuggestionInput from "../components/form/SuggestionInput";
import OptionalSection from "../components/form/OptionalSection";
import FormStepper from "../components/form/FormStepper";
import { FormErrorsContext } from "../components/form/Field";
import GeneratingOverlay from "../components/common/GeneratingOverlay";
import { buildPayload, describeSettings } from "../services/buildPayload";
import { generateProjects } from "../services/generate";
import { addHistoryEntry, loadDraft, saveDraft, withoutSecrets } from "../services/storage";
import { setLastPayload } from "../services/session";
import {
  AI_ML_INTEREST_OPTIONS, DEFAULT_RESULT_SETTINGS, DIFFICULTY_OPTIONS, DURATION_OPTIONS,
  GOAL_PREFERENCE_OPTIONS, HARDWARE_SOFTWARE_OPTIONS, LANGUAGE_OPTIONS,
  NUM_IDEAS_OPTIONS, POST_GRAD_ROLE_OPTIONS, PROBLEM_SOLVING_OPTIONS,
  PROJECT_FOCUS_OPTIONS, RESEARCH_INTEREST_OPTIONS, SKILL_LEVEL_OPTIONS,
  TEAM_OPTIONS, THINKING_STYLE_OPTIONS, WORK_LIFE_OPTIONS, YEAR_OPTIONS,
  YES_NO_OPTIONS, labelFor,
} from "../data/formOptions";

// Four short steps. Only a handful of answers are required; everything
// else is optional detail that makes the ideas sharper.
const STEPS = [
  { label: "Basics", icon: LuUser },
  { label: "Skills", icon: LuCode },
  { label: "Goals", icon: LuTarget },
  { label: "Finish", icon: LuSparkles },
];

const RATING_OPTIONS = ["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v }));

const CHALLENGING_TASK_OPTIONS = [
  { value: "Break it into smaller parts", label: "Break it into smaller parts" },
  { value: "Tackle the most difficult aspect first", label: "Tackle the hardest part first" },
];

const LEARNING_METHOD_OPTIONS = [
  { value: "Hands-on experimentation", label: "Hands-on experimentation" },
  { value: "Study theory first", label: "Study theory first" },
  { value: "Discussion and collaboration", label: "Discussion and collaboration" },
];

const SKILLS = [
  { name: "python", label: "Python" },
  { name: "java", label: "Java" },
  { name: "webdev", label: "Web development" },
  { name: "ml", label: "Machine learning" },
];

const SUGGESTIONS = {
  interestAreas: ["Web apps", "Mobile apps", "Data science", "AI / ML", "Cyber security", "Cloud", "IoT", "Blockchain"],
  specializedCourses: ["Machine Learning", "Deep Learning", "Data Mining", "DBMS", "Computer Vision", "NLP"],
  projectIndustry: ["Healthcare", "Education", "Agriculture", "Finance", "Environment", "Retail", "Transport"],
  dataType: ["Images", "Text", "Tabular data", "Audio", "Video", "Sensor / IoT data", "Time series"],
  companiesIndustries: ["Product startups", "Big tech", "Fintech", "Healthtech", "Research labs", "Consulting"],
  otherFields: ["Psychology", "Economics", "Biology", "Design", "Physics"],
  globalIssues: ["Climate change", "Mental health", "Education access", "Healthcare access", "Road safety"],
  hobbies: ["Music", "Photography", "Sports", "Gaming", "Reading", "Art"],
};

// Required fields per step, with the short name used in the error summary.
const REQUIRED_BY_STEP = {
  1: { key: "API key", year: "Year of study" },
  2: { python: "Python level", java: "Java level", webdev: "Web development level", ml: "Machine learning level", aiMlInterest: "AI/ML areas" },
  3: { postGradRole: "Role after graduation" },
  4: {},
};

// Optional panels on the last step: which fields each one holds.
const OPTIONAL_GROUPS = {
  experience: ["challengingProject", "aiMlProjects", "internships", "mlAlgorithms", "deepLearning", "gpa"],
  tech: ["openSource", "methodologies", "aiMlTechniques", "bigDataTech", "testing", "competitions", "toolsPlatforms"],
  career: ["companiesIndustries", "careerVision", "aiMlExcitement", "furtherStudies", "startupInterest", "researchInterest", "projectSize", "publicationImportance", "challenges"],
  style: ["problemSolving", "challengingTasks", "learningMethod", "comfortAmbiguity", "goalPreference", "thinkingStyle", "workLifeBalance", "setbacks"],
  beyond: ["otherFields", "globalIssues", "hobbies", "interdisciplinaryProjects", "inspiringCourses", "emergingTech"],
};

const isEmpty = (value) =>
  Array.isArray(value) ? value.length === 0 : value == null || String(value).trim() === "";

// Fields answered by picking an option rather than typing.
const CHOICE_FIELDS = new Set(["year", "python", "java", "webdev", "ml", "postGradRole"]);

const errorMessageFor = (name) => {
  if (name === "aiMlInterest") return "Choose at least one area.";
  if (CHOICE_FIELDS.has(name)) return "Please choose an option.";
  return "This field is required.";
};

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const SectionTitle = ({ icon: Icon, children, description }) => (
  <div className="mb-5 mt-8 first:mt-0">
    <h2 className="flex items-center gap-2.5 text-lg font-bold text-heading">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary dark:text-heading">
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      {children}
    </h2>
    {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
  </div>
);

const levelLabel = (value) => (SKILL_LEVEL_OPTIONS.find((o) => o.value === value) || {}).label;

const HomeEnhanced = () => {
  const [currentPage, setCurrentPage] = useState(1);
  const [formData, setFormData] = useState({
    key: "", name: "", year: "", university: "", gpa: "", internships: "",
    interestAreas: "", specializedCourses: "", python: "", java: "", webdev: "",
    ml: "", proficiency: "", challengingProject: "", openSource: "", methodologies: "",
    aiMlTechniques: "", bigDataTech: "", testing: "", aiMlInterest: [],
    aiMlProjects: "", mlAlgorithms: "", deepLearning: "", researchInterest: "",
    challenges: "", competitions: "", toolsPlatforms: "", postGradRole: "",
    companiesIndustries: "", furtherStudies: "", careerVision: "", aiMlExcitement: "",
    projectSize: "", teamOrIndividual: "", startupInterest: "", projectFocus: "",
    projectIndustry: "", dataType: "", hardwareSoftware: "", publicationImportance: "",
    problemSolving: "", challengingTasks: "", learningMethod: "", comfortAmbiguity: "",
    goalPreference: "", setbacks: "", thinkingStyle: "", workLifeBalance: "",
    otherFields: "", globalIssues: "", hobbies: "", interdisciplinaryProjects: "",
    inspiringCourses: "", emergingTech: "",
    ...DEFAULT_RESULT_SETTINGS,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [streamed, setStreamed] = useState("");
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [errors, setErrors] = useState({});
  const navigate = useNavigate();
  const summaryRef = useRef(null);
  const cardRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    // Restore the saved draft (never contains the API key).
    let saved = loadDraft();
    if (!saved) {
      // Migrate the old cookie, which also stored the API key in plain text.
      try {
        const cookie = Cookies.get("formData");
        saved = cookie ? withoutSecrets(JSON.parse(cookie)) : null;
      } catch {
        saved = null;
      }
    }
    Cookies.remove("formData");
    if (saved) {
      // Merge so fields added later get their defaults.
      setFormData((prev) => ({ ...prev, ...saved, key: prev.key }));
    }
    setDraftLoaded(true);
  }, []);

  // Auto-save answers so a refresh does not lose them (API key excluded).
  useEffect(() => {
    if (!draftLoaded) return;
    saveDraft(formData);
    if (firstRender.current) {
      firstRender.current = false;
    } else {
      setDraftSaved(true);
    }
  }, [formData, draftLoaded]);

  // Errors disappear as soon as the student fills the field.
  const visibleErrors = useMemo(
    () => Object.fromEntries(Object.entries(errors).filter(([name]) => isEmpty(formData[name]))),
    [errors, formData]
  );

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };
  const handleTextChange = handleInputChange;
  const handleSelectChange = handleInputChange;

  const goToStep = (step) => {
    setErrors({});
    setCurrentPage(step);
    const top = cardRef.current ? cardRef.current.getBoundingClientRect().top + window.scrollY - 80 : 0;
    window.scrollTo({ top: Math.max(top, 0), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const validateCurrentPage = () => {
    const required = REQUIRED_BY_STEP[currentPage] || {};
    const found = {};
    Object.keys(required).forEach((name) => {
      if (isEmpty(formData[name])) found[name] = errorMessageFor(name);
    });
    setErrors(found);
    const isValid = Object.keys(found).length === 0;
    if (!isValid) {
      // Move focus to the error summary so screen readers announce it.
      setTimeout(() => summaryRef.current && summaryRef.current.focus(), 0);
    }
    return isValid;
  };

  const focusField = (name) => {
    const el = document.querySelector(`[name="${name}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  };

  const handleNext = () => {
    if (validateCurrentPage()) goToStep(Math.min(currentPage + 1, STEPS.length));
  };

  const handlePrevious = () => goToStep(Math.max(currentPage - 1, 1));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (currentPage < STEPS.length) {
      // Enter key on an earlier step behaves like "Next".
      handleNext();
      return;
    }
    if (!validateCurrentPage()) return;
    if (isEmpty(formData.key)) {
      goToStep(1);
      setErrors({ key: "Please enter your API key." });
      return;
    }

    setStreamed("");
    setIsSubmitting(true);
    const payload = buildPayload(formData);
    setLastPayload(payload); // memory only, for "Regenerate"

    const result = await generateProjects(payload, { onDelta: setStreamed });
    setIsSubmitting(false);

    if (result.ok) {
      const entry = addHistoryEntry({
        markdown: result.markdown,
        settings: describeSettings(payload),
        model: result.model,
      });
      navigate(`/result?id=${entry.id}`);
    } else {
      navigate("/result", { state: { error: result.error } });
    }
  };

  const answered = (fields) => fields.filter((f) => !isEmpty(formData[f])).length;
  const chips = (name, label, options, extra = {}) => (
    <ChoiceChips label={label} name={name} options={options} value={formData[name]} onChange={handleSelectChange} {...extra} />
  );
  const suggest = (name, label, extra = {}) => (
    <SuggestionInput label={label} id={name} name={name} value={formData[name]} onChange={handleInputChange}
      suggestions={SUGGESTIONS[name]} {...extra} />
  );
  const text = (name, label, placeholder) => (
    <InputField label={label} id={name} name={name} placeholder={placeholder} value={formData[name]} onChange={handleInputChange} />
  );
  const area = (name, label, placeholder) => (
    <TextAreaField label={label} id={name} name={name} rows={2} placeholder={placeholder} value={formData[name]} onChange={handleTextChange} />
  );

  const renderPageContent = () => {
    switch (currentPage) {
      case 1:
        return (
          <>
            <SectionTitle icon={LuKey} description="Used only to generate your ideas. It is never saved by this app.">
              AI access
            </SectionTitle>
            <InputField label="API key" type="password" id="key" name="key"
              placeholder="Paste your API key" value={formData.key}
              onChange={handleInputChange} required autoComplete="off"
              helpText="Get a free Gemini key at aistudio.google.com → “Get API key”. Ideas are generated with Gemini Helium." />

            <SectionTitle icon={LuUser}>About you</SectionTitle>
            {chips("year", "Current year of study", YEAR_OPTIONS, { required: true, size: "lg" })}
            <div className="grid gap-x-4 sm:grid-cols-2">
              <InputField label="Your name" id="name" name="name" autoComplete="name"
                placeholder="Optional" value={formData.name} onChange={handleInputChange} />
              <InputField label="University" id="university" name="university" autoComplete="organization"
                placeholder="Optional" value={formData.university} onChange={handleInputChange} />
            </div>
            {suggest("interestAreas", "What do you enjoy in computer science?")}
          </>
        );
      case 2:
        return (
          <>
            <SectionTitle icon={LuCode} description="Be honest. It helps us suggest a project you can actually finish.">
              Your skills
            </SectionTitle>
            <SkillMatrix label="Your level in each skill" skills={SKILLS} levels={SKILL_LEVEL_OPTIONS}
              values={formData} onChange={handleSelectChange} required />
            <ChecklistGroup label="Which AI/ML areas interest you?" name="aiMlInterest"
              options={AI_ML_INTEREST_OPTIONS} formData={formData} setFormData={setFormData} required />
            {chips("proficiency", "Overall coding confidence", RATING_OPTIONS, { helpText: "1 = just starting, 5 = very confident" })}
            {suggest("specializedCourses", "Relevant courses you have taken")}
          </>
        );
      case 3:
        return (
          <>
            <SectionTitle icon={LuTarget} description="Your project can double as a portfolio piece for the job you want.">
              Your goals
            </SectionTitle>
            {chips("postGradRole", "Role you want after graduation", POST_GRAD_ROLE_OPTIONS, { required: true })}
            {chips("projectDuration", "How much time do you have to build it?", DURATION_OPTIONS,
              { clearable: false, helpText: "The ideas and the week-by-week plan will fit this time." })}
            <div className="grid gap-x-6 sm:grid-cols-2">
              {chips("teamOrIndividual", "Team or solo?", TEAM_OPTIONS)}
              {chips("projectFocus", "Project focus", PROJECT_FOCUS_OPTIONS)}
            </div>
            {chips("hardwareSoftware", "Hardware or software?", HARDWARE_SOFTWARE_OPTIONS)}
            {suggest("projectIndustry", "Which field should it help?")}
            {suggest("dataType", "What kind of data would you like to work with?")}
          </>
        );
      case 4:
        return (
          <>
            <div className="mb-8 rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <SectionTitle icon={LuSlidersHorizontal} description="Choose how you'd like your results.">
                Your results
              </SectionTitle>
              {chips("resultIdeas", "What would you like?", NUM_IDEAS_OPTIONS, { clearable: false, size: "lg" })}
              {chips("resultDifficulty", "Project difficulty", DIFFICULTY_OPTIONS, { clearable: false })}
              {chips("resultLanguage", "Language of the answer", LANGUAGE_OPTIONS, { clearable: false })}
            </div>

            <SectionTitle icon={LuMessageSquarePlus}
              description="All optional. Each answer makes your ideas more personal, but you can generate right now.">
              Want sharper ideas? Tell us more
            </SectionTitle>
            <OptionalSection icon={LuBriefcase} title="Your experience" description="Projects, internships, ML you know"
              answered={answered(OPTIONAL_GROUPS.experience)} total={OPTIONAL_GROUPS.experience.length}>
              {area("challengingProject", "A project you are proud of", "What did it do, which tools did you use, and what was hard?")}
              {area("aiMlProjects", "AI/ML projects you've worked on", "Leave empty if none yet")}
              {area("internships", "Internships or work experience", "e.g. 2-month web development internship")}
              <div className="grid gap-x-4 sm:grid-cols-2">
                {text("mlAlgorithms", "ML algorithms you know", "e.g. regression, decision trees")}
                {text("deepLearning", "Deep learning experience", "e.g. built a CNN for digits")}
                {text("gpa", "GPA or academic standing", "e.g. 7.8 CGPA")}
              </div>
            </OptionalSection>
            <OptionalSection icon={LuWrench} title="Extra technical background" description="Open source, tools, competitions"
              answered={answered(OPTIONAL_GROUPS.tech)} total={OPTIONAL_GROUPS.tech.length}>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {text("openSource", "Open-source contributions", "")}
                {text("methodologies", "Development methodologies", "e.g. Agile, Scrum")}
                {text("aiMlTechniques", "AI/ML techniques used", "e.g. CNNs, regression")}
                {text("bigDataTech", "Big data technologies", "e.g. Spark, Hadoop")}
                {text("testing", "Testing / QA experience", "e.g. unit tests, Selenium")}
                {text("toolsPlatforms", "Tools you'd like to use", "e.g. TensorFlow, Hugging Face")}
              </div>
              {text("competitions", "AI/ML competitions (Kaggle, hackathons)", "")}
            </OptionalSection>
            <OptionalSection icon={LuTarget} title="Career & ambitions" description="Dream companies, startups, research"
              answered={answered(OPTIONAL_GROUPS.career)} total={OPTIONAL_GROUPS.career.length}>
              {suggest("companiesIndustries", "Companies or industries you're aiming for")}
              {text("careerVision", "Where do you see yourself in 5 years?", "e.g. leading an ML team")}
              {area("aiMlExcitement", "What excites you most about AI/ML?", "")}
              <div className="grid gap-x-6 sm:grid-cols-2">
                {chips("furtherStudies", "Planning an MS / PhD?", YES_NO_OPTIONS)}
                {chips("startupInterest", "Should it have startup potential?", YES_NO_OPTIONS)}
              </div>
              {chips("researchInterest", "Research or practical work?", RESEARCH_INTEREST_OPTIONS)}
              {text("projectSize", "Preferred project size and scope", "e.g. a working web app with one ML model")}
              {text("publicationImportance", "Would you like to publish a paper or patent?", "")}
              {area("challenges", "Biggest challenges you see in AI/ML", "")}
            </OptionalSection>
            <OptionalSection icon={LuLightbulb} title="How you work" description="No right answers, it helps match the project to you"
              answered={answered(OPTIONAL_GROUPS.style)} total={OPTIONAL_GROUPS.style.length}>
              {chips("problemSolving", "How do you approach problems?", PROBLEM_SOLVING_OPTIONS)}
              {chips("challengingTasks", "Faced with a hard task, you usually…", CHALLENGING_TASK_OPTIONS)}
              {chips("learningMethod", "How do you learn best?", LEARNING_METHOD_OPTIONS)}
              {chips("comfortAmbiguity", "Comfort with ambiguity", RATING_OPTIONS,
                { helpText: "1 = I need clear instructions, 5 = I enjoy figuring things out" })}
              <div className="grid gap-x-6 sm:grid-cols-2">
                {chips("goalPreference", "Goals", GOAL_PREFERENCE_OPTIONS)}
                {chips("thinkingStyle", "Thinking style", THINKING_STYLE_OPTIONS)}
              </div>
              {chips("workLifeBalance", "Work-life balance during the project", WORK_LIFE_OPTIONS)}
              {area("setbacks", "How do you handle setbacks?", "")}
            </OptionalSection>
            <OptionalSection icon={LuGlobe} title="Interests beyond CS" description="Causes, hobbies, other subjects"
              answered={answered(OPTIONAL_GROUPS.beyond)} total={OPTIONAL_GROUPS.beyond.length}>
              {suggest("globalIssues", "Causes you care about")}
              {suggest("hobbies", "Hobbies outside computer science")}
              {suggest("otherFields", "Other subjects you like")}
              <div className="grid gap-x-4 sm:grid-cols-2">
                {text("interdisciplinaryProjects", "Combine AI with another field?", "e.g. AI for agriculture")}
                {text("emergingTech", "Emerging tech that excites you", "e.g. AR, edge AI")}
              </div>
              {text("inspiringCourses", "Inspiring non-CS courses", "")}
            </OptionalSection>
          </>
        );
      default:
        return null;
    }
  };

  const profileSummary = [
    labelFor("year", formData.year),
    ...SKILLS.filter((sk) => formData[sk.name]).map((sk) => `${sk.label}: ${levelLabel(formData[sk.name])}`),
    labelFor("postGradRole", formData.postGradRole),
    formData.projectDuration && `${formData.projectDuration} weeks`,
  ].filter(Boolean);

  const errorEntries = Object.entries(visibleErrors);
  const requiredLabels = REQUIRED_BY_STEP[currentPage] || {};
  const isLastStep = currentPage === STEPS.length;

  return (
    <div className="relative overflow-hidden">
      {/* Soft decorative background (static, no animation) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 bg-gradient-to-b from-primary/15 to-transparent" />

      <GeneratingOverlay open={isSubmitting} preview={streamed} />

      <div className="relative mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-8 text-center">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
            <LuSparkles aria-hidden="true" className="h-4 w-4" />
            AI-powered project advisor
          </p>
          <h1 className="text-balance text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
            Find your perfect final year project
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground">
            4 quick steps, mostly taps. We'll suggest projects matched to your skills, interests and career goals.
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <LuClock aria-hidden="true" className="h-4 w-4" />
            About 2 minutes · only 8 answers are required
          </p>
        </div>

        <div ref={cardRef} className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-8">
          <FormStepper steps={STEPS} current={currentPage} onStepClick={goToStep} />

          {errorEntries.length > 0 && (
            <div
              ref={summaryRef}
              tabIndex={-1}
              role="alert"
              className="mb-6 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 outline-none focus:ring-2 focus:ring-destructive/40"
            >
              <p className="flex items-center gap-2 font-semibold text-destructive">
                <LuCircleAlert aria-hidden="true" className="h-5 w-5" />
                Please complete {errorEntries.length} {errorEntries.length === 1 ? "field" : "fields"} to continue
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {errorEntries.map(([name]) => (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() => focusField(name)}
                      className="min-h-[36px] rounded-lg bg-card px-3 text-sm font-medium text-foreground underline decoration-destructive/50 underline-offset-2 hover:bg-destructive/10"
                    >
                      {requiredLabels[name] || name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isLastStep && profileSummary.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl bg-muted/60 p-3 text-sm">
              <span className="font-semibold text-foreground">Your profile:</span>
              {profileSummary.map((item) => (
                <span key={item} className="rounded-full bg-card px-2.5 py-1 text-muted-foreground ring-1 ring-border">{item}</span>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <FormErrorsContext.Provider value={visibleErrors}>
              <div key={currentPage} className="motion-safe:animate-[fadeIn_200ms_ease-out]">
                {renderPageContent()}
              </div>
            </FormErrorsContext.Provider>

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center">
              {currentPage > 1 ? (
                <button
                  type="button"
                  onClick={handlePrevious}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-input bg-card px-5 font-semibold text-foreground transition-colors duration-150 hover:bg-muted"
                >
                  <LuArrowLeft aria-hidden="true" className="h-5 w-5" />
                  Back
                </button>
              ) : null}

              <p className="flex items-center gap-1.5 text-sm text-muted-foreground sm:mx-auto" aria-live="polite">
                {draftSaved && (
                  <>
                    <LuCircleCheck aria-hidden="true" className="h-4 w-4 text-success" />
                    Answers saved on this device
                  </>
                )}
              </p>

              {isLastStep ? (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-primary px-6 font-semibold text-primary-foreground shadow-sm transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:ml-auto"
                >
                  {isSubmitting ? (
                    <LuLoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />
                  ) : (
                    <LuSparkles aria-hidden="true" className="h-5 w-5" />
                  )}
                  {isSubmitting ? "Generating…" : "Generate my project ideas"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-primary px-6 font-semibold text-primary-foreground shadow-sm transition-colors duration-150 hover:bg-primary-hover sm:ml-auto"
                >
                  Next: {STEPS[currentPage].label}
                  <LuArrowRight aria-hidden="true" className="h-5 w-5" />
                </button>
              )}
            </div>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Your answers stay in this browser. The API key is never stored.
        </p>
      </div>
    </div>
  );
};

export default HomeEnhanced;
