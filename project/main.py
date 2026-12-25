from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from typing import Annotated, Callable, Optional, List, Dict, Literal
from pathlib import Path
import json
import logging
import os
import litellm
from dotenv import load_dotenv
from prompt_builder import build_prompt, load_template
from plan_builder import build_plan_prompt, load_plan_template, parse_plan
import career_builder
from chat_builder import build_chat_messages
from replan_builder import build_replan_prompt, load_replan_template, parse_replan
import novelty_builder
from report_builder import build_report_prompt, load_report_template
from usecase_builder import build_usecase_prompt, load_usecase_template, parse_use_cases
from viva_builder import build_viva_prompt, known_id_set, load_viva_template, parse_viva

# Load environment variables
load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("fyg")

# Load prompt template (v1 is kept in prompt/ for reference)
prompt_template = load_template()
plan_template = load_plan_template()
replan_template = load_replan_template()
viva_template = load_viva_template()
usecase_template = load_usecase_template()
report_template = load_report_template()
career_template = career_builder.load_career_template()
novelty_queries_template = novelty_builder.load_template(novelty_builder.QUERIES_TEMPLATE_PATH)
novelty_template = novelty_builder.load_template(novelty_builder.NOVELTY_TEMPLATE_PATH)

# The only model the app uses. Clients cannot pick another one: any
# model_name they send is ignored. Change it in .env (server-side) when a
# model is retired, instead of editing code.
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "gemini/gemini-helium")

# Configuration from environment variables
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
# Convert comma-separated string to list
ALLOWED_ORIGINS_LIST = [origin.strip() for origin in ALLOWED_ORIGINS.split(",")]

SHOW_API_DOCS = os.getenv("SHOW_API_DOCS", "false").lower() == "true"

app = FastAPI(
    title="Final Year Project Generator",
    docs_url="/docs" if SHOW_API_DOCS else None,
    redoc_url="/redoc" if SHOW_API_DOCS else None,
    openapi_url="/openapi.json" if SHOW_API_DOCS else None
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS_LIST,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Define request model
class FormData(BaseModel):
    # LLM Configuration (Required)
    api_key: str  # User's API key for LLM provider

    # Output settings
    num_ideas: Literal[1, 3] = 1
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    language: Literal["english", "hindi", "hinglish"] = "english"
    # Weeks the student has to build the project
    duration_weeks: int = Field(14, ge=2, le=52)

    # Student Profile
    full_name: str = ""
    university: str = ""
    gpa: str = ""
    relevant_coursework: str = ""
    programming_skills: Optional[List[str]] = []

    # Technical Background
    significant_project: str = ""
    technical_areas: Optional[List[str]] = []

    # Project Preferences
    ai_ml_domains: Optional[List[str]] = []
    project_type: Optional[str] = None
    implementation_preference: Optional[str] = None
    hardware_requirements: Optional[str] = None

    # Domain Interest
    target_industry: str = ""
    data_types: str = ""
    problem_description: str = ""

    # Every other form answer, as {"Question label": "answer"}
    additional_profile: Dict[str, str] = {}


class PlanRequest(FormData):
    """The student's profile plus the one idea they chose to build."""
    idea_title: str = Field("", max_length=200)
    idea_markdown: str = Field(..., min_length=1, max_length=20000)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=6000)


class ChatRequest(BaseModel):
    """A doubt about the project (or one task), with the recent conversation."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    duration_weeks: int = Field(14, ge=2, le=52)
    project_title: str = Field("", max_length=200)
    project_summary: str = Field("", max_length=2000)
    tech_stack: str = Field("", max_length=1000)
    task: str = Field("", max_length=600)
    task_context: str = Field("", max_length=3000)
    messages: List[ChatMessage] = Field(..., min_length=1, max_length=40)


Short = lambda n: Field("", max_length=n)  # noqa: E731 - capped optional text


class ReplanTask(BaseModel):
    id: str = Field(..., min_length=1, max_length=60)
    text: str = Field(..., min_length=1, max_length=240)
    changes: List[str] = Field([], max_length=3)


class ReplanPhase(BaseModel):
    title: str = Short(100)
    goal: str = Short(300)
    weeks: str = Short(20)
    tasks: List[ReplanTask] = Field(..., min_length=1, max_length=8)


class ReplanRequest(BaseModel):
    """Unfinished roadmap work to fit into the weeks that are left. No profile data."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    duration_weeks: int = Field(14, ge=2, le=52)
    current_week: int = Field(..., ge=1, le=52)
    project_title: str = Short(200)
    project_summary: str = Short(2000)
    tech_stack: str = Short(1000)
    done_tasks: List[Annotated[str, Field(max_length=240)]] = Field([], max_length=60)
    remaining_phases: List[ReplanPhase] = Field(..., min_length=1, max_length=14)
    student_note: str = Short(500)


TaskLine = Annotated[str, Field(max_length=240)]


class VivaTurn(BaseModel):
    question: str = Field(..., max_length=600)
    topic: str = Short(40)
    answer: str = Short(2000)
    score: Optional[int] = Field(None, ge=0, le=10)


class VivaRequest(BaseModel):
    """One examiner turn. Project facts only - no profile data."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    review_type: Literal["review1", "review2", "review3", "final"] = "review2"
    style: Literal["friendly", "strict"] = "friendly"
    total_questions: int = Field(5, ge=3, le=10)
    project_title: str = Short(200)
    project_summary: str = Short(2000)
    tech_stack: str = Short(1000)
    architecture: str = Short(4000)
    done_tasks: List[TaskLine] = Field([], max_length=60)
    pending_tasks: List[TaskLine] = Field([], max_length=60)
    known_ids: List[Annotated[str, Field(max_length=200)]] = Field([], max_length=120)
    focus_topics: List[Annotated[str, Field(max_length=200)]] = Field([], max_length=5)
    history: List[VivaTurn] = Field([], max_length=10)


class UseCaseRequest(BaseModel):
    """The plan's architecture only - no profile or student data."""
    api_key: str
    idea_title: str = Short(200)
    overview: str = Short(1000)
    components: List[Annotated[str, Field(max_length=160)]] = Field([], max_length=12)
    data_flow: List[Annotated[str, Field(max_length=240)]] = Field([], max_length=12)


class ReportProgress(BaseModel):
    learn_percent: int = Field(0, ge=0, le=100)
    build_percent: int = Field(0, ge=0, le=100)
    pushed_percent: int = Field(0, ge=0, le=100)
    behind_by: int = Field(0, ge=0, le=1000)


class ProgressReportRequest(BaseModel):
    """Tracker facts only. There are deliberately no name / college / guide fields."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    project_title: str = Short(200)
    week_number: int = Field(1, ge=1, le=52)
    total_weeks: int = Field(14, ge=2, le=52)
    completed: List[TaskLine] = Field([], max_length=30)
    in_progress: List[TaskLine] = Field([], max_length=15)
    next_week: List[TaskLine] = Field([], max_length=15)
    overdue: List[TaskLine] = Field([], max_length=15)
    progress: ReportProgress = ReportProgress()
    github_commits: Optional[int] = Field(None, ge=0, le=100000)
    blockers: str = Short(1000)
    notes: str = Short(1000)


class CareerKitRequest(BaseModel):
    """Completed work only - no profile fields and no planned tasks."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    project_title: str = Short(200)
    completed: List[TaskLine] = Field(..., min_length=1, max_length=100)
    finished: bool = False


class NoveltyRequest(BaseModel):
    """The idea only - no profile fields."""
    api_key: str
    language: Literal["english", "hindi", "hinglish"] = "english"
    idea_title: str = Short(200)
    idea_markdown: str = Field(..., min_length=1, max_length=6000)


port = int(os.getenv("PORT", "5000"))

# Health check endpoint
@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "Final Year Project Generator"}

# ---------------------------------------------------------------- errors
# Clients get a short, safe message and a real status code. The full provider
# error (which can echo request details) stays in the server log only.
EMPTY_REPLY = "The model returned an empty response. Please try again."


def error_response(status: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"success": False, "error": message})


def classify_llm_error(exc: Exception):
    """Map a provider error to (HTTP status, message safe to show the student)."""
    text = str(exc).lower()
    if isinstance(exc, litellm.AuthenticationError) or "api key not valid" in text or "api_key_invalid" in text:
        return 400, "Your API key was rejected. Please check it and try again."
    if isinstance(exc, litellm.RateLimitError) or "quota" in text or "resource_exhausted" in text:
        return 429, "Your API key has hit its usage limit. Wait a little or use another key."
    if isinstance(exc, litellm.NotFoundError):
        return 502, "The AI model is not available right now. Please try again later."
    if isinstance(exc, litellm.ServiceUnavailableError):
        return 503, "The AI model is overloaded right now. Please try again in a few minutes."
    return 502, "The AI service failed to answer. Please try again."


def llm_failure(exc: Exception, where: str) -> JSONResponse:
    logger.exception("%s: LLM call failed", where)
    return error_response(*classify_llm_error(exc))


def generate_json(user_model, prompt, parse: Callable, where: str):
    """Ask for JSON and parse it, retrying once with a reminder when the model
    returns broken JSON. Returns the parsed value, or a JSONResponse error."""
    for attempt in range(2):
        try:
            text = user_model.generate_content(
                prompt if attempt == 0
                else prompt + "\n\nYour previous answer was not valid JSON. Return ONLY the JSON object."
            ).text
        except Exception as exc:
            return llm_failure(exc, where)
        try:
            return parse(text)
        except ValueError as exc:  # PlanParseError and the other parse errors
            logger.warning("%s: parse failed (attempt %s): %s", where, attempt + 1, exc)
    return None


def wants_stream(request: Request) -> bool:
    return "text/event-stream" in request.headers.get("accept", "")


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def stream_reply(user_model, prompt, model_name: str, where: str):
    """Server-sent events: `delta` {text} chunks, then `done` {model} or `error` {error}.

    The first chunk is read before the response starts, so a bad key or quota
    error still comes back as a normal JSON error with the right status code.
    """
    chunks = user_model.generate_content_with_stream(prompt)
    try:
        first = next(chunks, "")
    except Exception as exc:
        return llm_failure(exc, where)

    def events():
        text = first
        if first:
            yield sse("delta", {"text": first})
        try:
            for chunk in chunks:
                text += chunk
                yield sse("delta", {"text": chunk})
        except Exception as exc:
            logger.exception("%s: stream failed", where)
            yield sse("error", {"error": classify_llm_error(exc)[1]})
            return
        if not text.strip():
            yield sse("error", {"error": EMPTY_REPLY})
            return
        yield sse("done", {"model": model_name})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        # no-transform/X-Accel-Buffering stop proxies from holding chunks back
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


# API Routes
# Send `Accept: text/event-stream` to /process-form or /project-chat to get the
# answer streamed as server-sent events instead of one JSON response.
# Plain `def` (not async): FastAPI runs it in a worker thread, so a slow
# LLM call does not block every other request.
@app.post("/process-form")
def process_form(data: FormData, request: Request):
    model_name = DEFAULT_MODEL
    # Log settings only - never the API key or the student's personal answers
    logger.info(
        "Request: model=%s ideas=%s difficulty=%s language=%s extra_fields=%s",
        model_name, data.num_ideas, data.difficulty, data.language, len(data.additional_profile),
    )
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    # Import here to avoid circular imports
    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    prompt = build_prompt(data, prompt_template)
    if wants_stream(request):
        return stream_reply(user_model, prompt, model_name, "process-form")
    try:
        text = user_model.generate_content(prompt).text
    except Exception as exc:
        return llm_failure(exc, "process-form")
    if not text:
        return error_response(502, EMPTY_REPLY)
    return {"success": True, "data": text, "model": model_name}


@app.post("/project-plan")
def project_plan(data: PlanRequest):
    """Skill gap + learning tasks, architecture and a week-by-week roadmap
    (sized to duration_weeks) for
    the idea the student chose. Returns structured JSON for the tracker."""
    model_name = DEFAULT_MODEL
    logger.info("Plan request: model=%s language=%s", model_name, data.language)
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    prompt = build_plan_prompt(data, plan_template)

    plan = generate_json(user_model, prompt, parse_plan, "project-plan")
    if isinstance(plan, JSONResponse):
        return plan
    if plan is None:
        return error_response(502, "The AI did not return a usable plan. Please try again.")
    return {"success": True, "plan": plan, "model": model_name}


@app.post("/project-replan")
def project_replan(data: ReplanRequest):
    """Re-scope the unfinished roadmap tasks into the weeks that are left."""
    model_name = DEFAULT_MODEL
    logger.info("Replan request: week=%s/%s phases=%s", data.current_week, data.duration_weeks, len(data.remaining_phases))
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    remaining_ids = [t.id for ph in data.remaining_phases for t in ph.tasks]
    current = min(data.current_week, data.duration_weeks)
    replan = generate_json(
        user_model,
        build_replan_prompt(data, replan_template),
        lambda text: parse_replan(text, remaining_ids, current, data.duration_weeks),
        "project-replan",
    )
    if isinstance(replan, JSONResponse):
        return replan
    if replan is None:
        return error_response(502, "The AI did not return a usable plan. Please try again.")
    return {"success": True, "replan": replan, "model": model_name}


@app.post("/project-chat")
def project_chat(data: ChatRequest, request: Request):
    """Mentor chatbot: answers the student's doubts about a project task."""
    model_name = DEFAULT_MODEL
    logger.info("Chat request: model=%s turns=%s task=%s", model_name, len(data.messages), "yes" if data.task else "no")
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")
    try:
        messages = build_chat_messages(data)
    except ValueError as exc:  # our own validation message, safe to show
        return error_response(400, str(exc))

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    if wants_stream(request):
        return stream_reply(user_model, messages, model_name, "project-chat")
    try:
        reply = (user_model.generate_content(messages).text or "").strip()
    except Exception as exc:
        return llm_failure(exc, "project-chat")
    if not reply:
        return error_response(502, EMPTY_REPLY)
    return {"success": True, "reply": reply, "model": model_name}


@app.post("/project-viva")
def project_viva(data: VivaRequest):
    """Mock examiner: evaluates the latest answer and asks the next question (or sums up)."""
    model_name = DEFAULT_MODEL
    asked = min(len(data.history), data.total_questions)
    logger.info("Viva turn: review=%s style=%s turn=%s/%s", data.review_type, data.style, asked, data.total_questions)
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    known = known_id_set(data.known_ids)
    turn = generate_json(
        user_model,
        build_viva_prompt(data, viva_template),
        lambda text: parse_viva(text, asked, data.total_questions, known),
        "project-viva",
    )
    if isinstance(turn, JSONResponse):
        return turn
    if turn is None:
        return error_response(502, "The examiner did not answer properly. Please try again.")
    return {"success": True, **turn, "model": model_name}


@app.post("/use-cases")
def use_cases(data: UseCaseRequest):
    """Actors and use cases for the report's use-case diagram."""
    model_name = DEFAULT_MODEL
    logger.info("Use-case request: components=%s steps=%s", len(data.components), len(data.data_flow))
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    result = generate_json(user_model, build_usecase_prompt(data, usecase_template), parse_use_cases, "use-cases")
    if isinstance(result, JSONResponse):
        return result
    if result is None:
        return error_response(502, "The AI could not build the use-case diagram. Please try again.")
    return {"success": True, "use_cases": result, "model": model_name}


@app.post("/progress-report")
def progress_report(data: ProgressReportRequest, request: Request):
    """Polish the weekly report into a short summary for the guide (streamable)."""
    model_name = DEFAULT_MODEL
    logger.info("Report request: week=%s/%s completed=%s", data.week_number, data.total_weeks, len(data.completed))
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    prompt = build_report_prompt(data, report_template)
    if wants_stream(request):
        return stream_reply(user_model, prompt, model_name, "progress-report")
    try:
        text = (user_model.generate_content(prompt).text or "").strip()
    except Exception as exc:
        return llm_failure(exc, "progress-report")
    if not text:
        return error_response(502, EMPTY_REPLY)
    return {"success": True, "summary": text, "model": model_name}


@app.post("/career-kit")
def career_kit(data: CareerKitRequest):
    """Resume bullets, a LinkedIn post and interview questions from completed tasks."""
    model_name = DEFAULT_MODEL
    logger.info("Career kit request: completed=%s finished=%s", len(data.completed), data.finished)
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    prompt = career_builder.build_career_prompt(data, career_template)
    kit = generate_json(
        user_model,
        prompt,
        lambda text: career_builder.parse_career_kit(text, data.project_title, data.completed),
        "career-kit",
    )
    if isinstance(kit, JSONResponse):
        return kit
    if kit is None:
        return error_response(502, "The AI could not write this from your completed tasks. Please try again.")

    questions = kit["interview_questions"]
    if len(questions) < career_builder.MIN_QUESTIONS:
        more = generate_json(
            user_model,
            career_builder.build_more_questions_prompt(prompt, questions),
            lambda text: career_builder.parse_more_questions(text, data.project_title, data.completed),
            "career-kit questions",
        )
        if isinstance(more, list):  # if this fails, the student still gets the kit
            kit["interview_questions"] = career_builder.merge_questions(questions, more)
    return {"success": True, "kit": kit, "model": model_name}


@app.post("/novelty-check")
def novelty_check(data: NoveltyRequest):
    """Search real papers and repos for the idea, then judge its novelty against them."""
    model_name = DEFAULT_MODEL
    logger.info("Novelty request: language=%s", data.language)
    if not data.api_key or not data.api_key.strip():
        return error_response(400, "API key is required")

    from scripts.gemini_agent import UnifiedLLMModel

    user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
    queries = generate_json(
        user_model, novelty_builder.build_queries_prompt(data, novelty_queries_template),
        novelty_builder.parse_queries, "novelty-queries",
    )
    if isinstance(queries, JSONResponse):
        return queries
    if not queries:
        queries = [data.idea_title.strip() or data.idea_markdown.strip()[:100]]

    sources, unavailable = novelty_builder.search_sources(queries)
    logger.info("Novelty sources: %s found, unavailable=%s", len(sources), unavailable)
    result = {"success": True, "queries": queries, "sources": sources,
              "sources_unavailable": unavailable, "analysis": None, "model": model_name}
    if not sources:
        return {**result, "message": novelty_builder.NO_RESULTS}

    ids = {s["id"] for s in sources}
    analysis = generate_json(
        user_model, novelty_builder.build_novelty_prompt(data, sources, novelty_template),
        lambda text: novelty_builder.parse_analysis(text, ids), "novelty-analysis",
    )
    if isinstance(analysis, JSONResponse) or analysis is None:
        # the real sources are still useful without the AI's comparison
        return {**result, "message": novelty_builder.ANALYSIS_FAILED}
    return {**result, "analysis": analysis}


# Mount static files (React build) if they exist
static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    print(f"[OK] Serving React frontend from: {static_dir}")
    
    # Serve static files (JS, CSS, images, etc.)
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")
    
    # Serve index.html for all other routes (SPA support)
    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        # Don't serve frontend for API routes
        if full_path.startswith("docs") or full_path.startswith("openapi.json") or full_path.startswith("redoc"):
            return {"error": "Not found"}
        
        # If path is to a file with extension, try to serve it
        file_path = static_dir / full_path
        if file_path.is_file():
            return FileResponse(file_path)
        
        # Otherwise serve index.html for SPA routing
        index_path = static_dir / "index.html"
        if index_path.exists():
            return FileResponse(index_path)
        return {"error": "Frontend not found"}
else:
    print("[INFO] Static directory not found. Running in API-only mode.")
    print(f"   Expected location: {static_dir}")
    
    @app.get("/")
    async def root():
        return {
            "message": "Final Year Project Generator API",
            "status": "running",
            "docs": "/docs",
            "note": "Frontend static files not found. Running in API-only mode."
        }

if __name__ == "__main__":
    uvicorn.run(app, port=port)
