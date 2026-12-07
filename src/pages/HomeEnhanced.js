import React, { useEffect, useMemo, useRef, useState } from "react";
import Cookies from "js-cookie";
import { useNavigate } from "react-router-dom";
import {
  LuArrowLeft, LuArrowRight, LuBrainCircuit, LuCircleAlert, LuCircleCheck, LuCode,
  LuFolderKanban, LuGlobe, LuKey, LuLightbulb, LuLoaderCircle, LuSettings2,
  LuSlidersHorizontal, LuSparkles, LuTarget, LuUser,
} from "react-icons/lu";
import InputField from "../components/form/InputField";
import SelectField from "../components/form/SelectField";
import RadioGroup from "../components/form/RadioGroup";
import TextAreaField from "../components/form/TextAreaField";
import ChecklistGroup from "../components/form/CheckListGroup";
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
  YES_NO_OPTIONS,
} from "../data/formOptions";

const STEPS = [
  { label: "Personal Info", icon: LuUser },
  { label: "Technical Skills", icon: LuCode },
  { label: "AI / ML", icon: LuBrainCircuit },
  { label: "Career Goals", icon: LuTarget },
  { label: "Project Preferences", icon: LuFolderKanban },
  { label: "Work Style", icon: LuLightbulb },
  { label: "Interests & Settings", icon: LuGlobe },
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

// Required fields per step, with the short name used in the error summary.
const REQUIRED_BY_STEP = {
  1: { key: "API key", name: "Full name", year: "Year of study", university: "University", gpa: "GPA", interestAreas: "Areas of interest", specializedCourses: "Specialised courses" },
  2: { python: "Python level", java: "Java level", webdev: "Web development level", ml: "Machine learning level", proficiency: "Overall proficiency", challengingProject: "Challenging project" },
  3: { aiMlInterest: "AI/ML areas", aiMlProjects: "AI/ML projects", mlAlgorithms: "ML algorithms", deepLearning: "Deep learning experience", researchInterest: "Research interest", challenges: "Biggest challenges" },
  4: { postGradRole: "Post-graduation role", companiesIndustries: "Companies or industries", furtherStudies: "Further studies", careerVision: "5-year vision", aiMlExcitement: "What excites you" },
  5: { projectSize: "Project size", teamOrIndividual: "Team or individual", startupInterest: "Startup potential", projectFocus: "Project focus", projectIndustry: "Industry", dataType: "Data type" },
  6: { problemSolving: "Problem-solving approach", challengingTasks: "Challenging tasks", learningMethod: "Learning method", comfortAmbiguity: "Comfort with ambiguity", goalPreference: "Goal preference", setbacks: "Handling setbacks", thinkingStyle: "Thinking style", workLifeBalance: "Work-life balance" },
  7: { otherFields: "Other fields", globalIssues: "Global issues", hobbies: "Hobbies", interdisciplinaryProjects: "Interdisciplinary interest" },
};

const isEmpty = (value) =>
  Array.isArray(value) ? value.length === 0 : value == null || String(value).trim() === "";

// Fields answered by picking an option (radio / select) rather than typing.
const CHOICE_FIELDS = new Set([
  "year", "python", "java", "webdev", "ml", "proficiency", "researchInterest",
  "postGradRole", "furtherStudies", "teamOrIndividual", "startupInterest", "projectFocus",
  "problemSolving", "challengingTasks", "learningMethod", "comfortAmbiguity",
  "goalPreference", "thinkingStyle", "workLifeBalance",
]);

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
    modelName: "",
    ...DEFAULT_RESULT_SETTINGS,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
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

    setIsSubmitting(true);
    const payload = buildPayload(formData);
    setLastPayload(payload); // memory only, for "Regenerate"

    const result = await generateProjects(payload);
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

  const renderPageContent = () => {
    switch (currentPage) {
      case 1:
        return (
          <>
            <SectionTitle icon={LuKey} description="Your key is used only to generate your ideas. It is never saved by this app.">
              AI access
            </SectionTitle>
            <InputField label="API key" type="password" id="key" name="key"
              placeholder="Paste your API key" value={formData.key}
              onChange={handleInputChange} required autoComplete="off"
              helpText="Get a free Gemini key at aistudio.google.com → “Get API key”." />
            <details className="group mb-5 rounded-xl border border-border bg-muted/50 px-4 py-1">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground">
                <LuSettings2 aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                Advanced: choose a different AI model
                <span className="ml-auto text-muted-foreground transition-transform duration-200 group-open:rotate-90">›</span>
              </summary>
              <div className="pb-1 pt-3">
                <InputField label="AI model (optional)" id="modelName" name="modelName"
                  placeholder="Leave empty to use the default" value={formData.modelName}
                  onChange={handleInputChange}
                  helpText="Any LiteLLM model name, e.g. gemini/<model-name>. Use an API key from the same provider." />
              </div>
            </details>

            <SectionTitle icon={LuUser}>About you</SectionTitle>
            <InputField label="Full name" id="name" name="name" autoComplete="name"
              placeholder="e.g. Asha Verma" value={formData.name}
              onChange={handleInputChange} required />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <SelectField label="Current year of study" id="year" name="year"
                options={YEAR_OPTIONS} value={formData.year} onChange={handleSelectChange} required />
              <InputField label="GPA or academic standing" id="gpa" name="gpa" inputMode="decimal"
                placeholder="e.g. 7.8 CGPA" value={formData.gpa}
                onChange={handleInputChange} required />
            </div>
            <InputField label="University" id="university" name="university" autoComplete="organization"
              placeholder="e.g. BBD University, Lucknow" value={formData.university}
              onChange={handleInputChange} required />
            <InputField label="Main areas of interest in computer science" id="interestAreas" name="interestAreas"
              placeholder="e.g. web apps, data science, cyber security" value={formData.interestAreas}
              onChange={handleInputChange} required />
            <InputField label="Courses you've taken in AI, ML or data science" id="specializedCourses" name="specializedCourses"
              placeholder="e.g. Machine Learning, DBMS, Python for Data Science" value={formData.specializedCourses}
              onChange={handleInputChange} required />
            <TextAreaField label="Internships or work experience" id="internships" name="internships"
              placeholder="Optional - e.g. 2-month web development internship at a startup"
              value={formData.internships} onChange={handleTextChange} />
          </>
        );
      case 2:
        return (
          <>
            <SectionTitle icon={LuCode} description="Be honest - this helps us suggest a project you can actually finish.">
              Your skill levels
            </SectionTitle>
            <RadioGroup label="Python" name="python" options={SKILL_LEVEL_OPTIONS}
              value={formData.python} onChange={handleSelectChange} required />
            <RadioGroup label="Java" name="java" options={SKILL_LEVEL_OPTIONS}
              value={formData.java} onChange={handleSelectChange} required />
            <RadioGroup label="Web development" name="webdev" options={SKILL_LEVEL_OPTIONS}
              value={formData.webdev} onChange={handleSelectChange} required />
            <RadioGroup label="Machine learning" name="ml" options={SKILL_LEVEL_OPTIONS}
              value={formData.ml} onChange={handleSelectChange} required />
            <RadioGroup label="Overall programming confidence" name="proficiency" layout="inline"
              options={RATING_OPTIONS} value={formData.proficiency} onChange={handleSelectChange} required
              helpText="1 = just starting, 5 = very confident" />

            <SectionTitle icon={LuFolderKanban}>Experience</SectionTitle>
            <TextAreaField label="Describe a challenging technical project you built" id="challengingProject" name="challengingProject"
              placeholder="What did it do, which tools did you use, and what was hard?"
              value={formData.challengingProject} onChange={handleTextChange} required />
            <InputField label="Open-source contributions" id="openSource" name="openSource"
              placeholder="Optional" value={formData.openSource} onChange={handleInputChange} />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <InputField label="Development methodologies" id="methodologies" name="methodologies"
                placeholder="Optional - e.g. Agile, Scrum" value={formData.methodologies} onChange={handleInputChange} />
              <InputField label="AI/ML techniques used" id="aiMlTechniques" name="aiMlTechniques"
                placeholder="Optional - e.g. CNNs, regression" value={formData.aiMlTechniques} onChange={handleInputChange} />
              <InputField label="Big data technologies" id="bigDataTech" name="bigDataTech"
                placeholder="Optional - e.g. Spark, Hadoop" value={formData.bigDataTech} onChange={handleInputChange} />
              <InputField label="Testing / QA experience" id="testing" name="testing"
                placeholder="Optional - e.g. unit tests, Selenium" value={formData.testing} onChange={handleInputChange} />
            </div>
          </>
        );
      case 3:
        return (
          <>
            <SectionTitle icon={LuBrainCircuit}>AI & machine learning</SectionTitle>
            <ChecklistGroup label="Which AI/ML areas interest you?" name="aiMlInterest"
              options={AI_ML_INTEREST_OPTIONS} formData={formData} setFormData={setFormData} required />
            <TextAreaField label="AI/ML projects you've worked on" id="aiMlProjects" name="aiMlProjects"
              placeholder="Write “none yet” if you haven't built one" value={formData.aiMlProjects}
              onChange={handleTextChange} required />
            <InputField label="ML algorithms you know" id="mlAlgorithms" name="mlAlgorithms"
              placeholder="e.g. linear regression, decision trees, k-means" value={formData.mlAlgorithms}
              onChange={handleInputChange} required />
            <TextAreaField label="Experience with deep learning architectures" id="deepLearning" name="deepLearning"
              placeholder="e.g. built a CNN for digit recognition, or “none yet”" value={formData.deepLearning}
              onChange={handleTextChange} required />
            <RadioGroup label="Do you prefer theoretical research or practical applications?" name="researchInterest"
              options={RESEARCH_INTEREST_OPTIONS} value={formData.researchInterest} onChange={handleSelectChange} required />
            <TextAreaField label="What do you see as the biggest challenges in AI/ML?" id="challenges" name="challenges"
              value={formData.challenges} onChange={handleTextChange} required />
            <TextAreaField label="AI/ML competitions (Kaggle, hackathons)" id="competitions" name="competitions"
              placeholder="Optional" value={formData.competitions} onChange={handleTextChange} />
            <InputField label="AI/ML tools or platforms you'd like to use" id="toolsPlatforms" name="toolsPlatforms"
              placeholder="Optional - e.g. TensorFlow, Hugging Face, OpenCV" value={formData.toolsPlatforms} onChange={handleInputChange} />
          </>
        );
      case 4:
        return (
          <>
            <SectionTitle icon={LuTarget} description="Your project can double as a portfolio piece for the career you want.">
              Career goals
            </SectionTitle>
            <SelectField label="Role you want after graduation" id="postGradRole" name="postGradRole"
              options={POST_GRAD_ROLE_OPTIONS} value={formData.postGradRole} onChange={handleSelectChange} required />
            <InputField label="Companies or industries you're interested in" id="companiesIndustries" name="companiesIndustries"
              placeholder="e.g. healthcare startups, Google, fintech" value={formData.companiesIndustries}
              onChange={handleInputChange} required />
            <RadioGroup label="Are you considering further studies (MS / PhD)?" name="furtherStudies"
              options={YES_NO_OPTIONS} value={formData.furtherStudies} onChange={handleSelectChange} required />
            <InputField label="Where do you see yourself in 5 years?" id="careerVision" name="careerVision"
              placeholder="e.g. leading an ML team at a product company" value={formData.careerVision}
              onChange={handleInputChange} required />
            <TextAreaField label="What excites you most about AI/ML?" id="aiMlExcitement" name="aiMlExcitement"
              value={formData.aiMlExcitement} onChange={handleTextChange} required />
          </>
        );
      case 5:
        return (
          <>
            <SectionTitle icon={LuFolderKanban}>Project preferences</SectionTitle>
            <SelectField label="How much time do you have to build the project?" id="projectDuration" name="projectDuration"
              options={DURATION_OPTIONS} value={formData.projectDuration} onChange={handleSelectChange}
              helpText="Your project ideas and the week-by-week plan will fit this time." />
            <InputField label="Preferred project size and scope" id="projectSize" name="projectSize"
              placeholder="e.g. a working web app with one ML model" value={formData.projectSize}
              onChange={handleInputChange} required />
            <RadioGroup label="Team or individual project?" name="teamOrIndividual"
              options={TEAM_OPTIONS} value={formData.teamOrIndividual} onChange={handleSelectChange} required />
            <RadioGroup label="Should it have startup potential?" name="startupInterest"
              options={YES_NO_OPTIONS} value={formData.startupInterest} onChange={handleSelectChange} required />
            <RadioGroup label="Project focus" name="projectFocus"
              options={PROJECT_FOCUS_OPTIONS} value={formData.projectFocus} onChange={handleSelectChange} required />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <InputField label="Industry for the project" id="projectIndustry" name="projectIndustry"
                placeholder="e.g. agriculture, education" value={formData.projectIndustry}
                onChange={handleInputChange} required />
              <InputField label="Preferred data type" id="dataType" name="dataType"
                placeholder="e.g. images, text, sensor data" value={formData.dataType}
                onChange={handleInputChange} required />
            </div>
            <RadioGroup label="Hardware or software project?" name="hardwareSoftware"
              options={HARDWARE_SOFTWARE_OPTIONS} value={formData.hardwareSoftware} onChange={handleSelectChange} />
            <InputField label="How important is publishing a paper or patent?" id="publicationImportance" name="publicationImportance"
              placeholder="Optional - e.g. would like to publish at a conference" value={formData.publicationImportance}
              onChange={handleInputChange} />
          </>
        );
      case 6:
        return (
          <>
            <SectionTitle icon={LuLightbulb} description="There are no right answers - this helps match the project to how you work best.">
              How you work
            </SectionTitle>
            <RadioGroup label="How do you approach problem-solving?" name="problemSolving"
              options={PROBLEM_SOLVING_OPTIONS} value={formData.problemSolving} onChange={handleSelectChange} required />
            <RadioGroup label="Faced with a hard task, you usually…" name="challengingTasks"
              options={CHALLENGING_TASK_OPTIONS} value={formData.challengingTasks} onChange={handleSelectChange} required />
            <RadioGroup label="How do you learn best?" name="learningMethod"
              options={LEARNING_METHOD_OPTIONS} value={formData.learningMethod} onChange={handleSelectChange} required />
            <RadioGroup label="How comfortable are you with ambiguity?" name="comfortAmbiguity" layout="inline"
              options={RATING_OPTIONS} value={formData.comfortAmbiguity} onChange={handleSelectChange} required
              helpText="1 = I need clear instructions, 5 = I enjoy figuring things out" />
            <RadioGroup label="Do you prefer defined goals or open-ended exploration?" name="goalPreference"
              options={GOAL_PREFERENCE_OPTIONS} value={formData.goalPreference} onChange={handleSelectChange} required />
            <TextAreaField label="How do you handle setbacks or failures?" id="setbacks" name="setbacks"
              value={formData.setbacks} onChange={handleTextChange} required />
            <RadioGroup label="Thinking style" name="thinkingStyle"
              options={THINKING_STYLE_OPTIONS} value={formData.thinkingStyle} onChange={handleSelectChange} required />
            <RadioGroup label="How important is work-life balance during the project?" name="workLifeBalance"
              options={WORK_LIFE_OPTIONS} value={formData.workLifeBalance} onChange={handleSelectChange} required />
          </>
        );
      case 7:
        return (
          <>
            <SectionTitle icon={LuGlobe}>Interests beyond CS</SectionTitle>
            <InputField label="Other academic fields you're interested in" id="otherFields" name="otherFields"
              placeholder="e.g. psychology, economics, biology" value={formData.otherFields}
              onChange={handleInputChange} required />
            <InputField label="Global issues or causes you care about" id="globalIssues" name="globalIssues"
              placeholder="e.g. climate change, mental health, education access" value={formData.globalIssues}
              onChange={handleInputChange} required />
            <InputField label="Hobbies or skills outside computer science" id="hobbies" name="hobbies"
              placeholder="e.g. photography, music, cricket" value={formData.hobbies}
              onChange={handleInputChange} required />
            <InputField label="Interest in combining AI/ML with other fields" id="interdisciplinaryProjects" name="interdisciplinaryProjects"
              placeholder="e.g. AI for agriculture or healthcare" value={formData.interdisciplinaryProjects}
              onChange={handleInputChange} required />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <InputField label="Inspiring non-CS courses" id="inspiringCourses" name="inspiringCourses"
                placeholder="Optional" value={formData.inspiringCourses} onChange={handleInputChange} />
              <InputField label="Emerging tech that excites you" id="emergingTech" name="emergingTech"
                placeholder="Optional - e.g. AR, edge AI" value={formData.emergingTech} onChange={handleInputChange} />
            </div>

            <div className="mt-8 rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <SectionTitle icon={LuSlidersHorizontal} description="Choose how you'd like your results.">
                Result settings
              </SectionTitle>
              <RadioGroup label="What would you like?" name="resultIdeas"
                options={NUM_IDEAS_OPTIONS} value={formData.resultIdeas} onChange={handleSelectChange} />
              <RadioGroup label="Project difficulty" name="resultDifficulty"
                options={DIFFICULTY_OPTIONS} value={formData.resultDifficulty} onChange={handleSelectChange} />
              <SelectField label="Language of the answer" id="resultLanguage" name="resultLanguage"
                options={LANGUAGE_OPTIONS} value={formData.resultLanguage} onChange={handleSelectChange} />
            </div>
          </>
        );
      default:
        return null;
    }
  };

  const errorEntries = Object.entries(visibleErrors);
  const requiredLabels = REQUIRED_BY_STEP[currentPage] || {};
  const isLastStep = currentPage === STEPS.length;

  return (
    <div className="relative overflow-hidden">
      {/* Soft decorative background (static, no animation) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 bg-gradient-to-b from-primary/15 to-transparent" />

      <GeneratingOverlay open={isSubmitting} />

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
            Answer 7 short steps (about 10 minutes). We'll suggest projects matched to your skills, interests and career goals.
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
