from fastapi import FastAPI, Form
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from typing import Optional, List, Dict, Literal
from pathlib import Path
import os
from dotenv import load_dotenv
from prompt_builder import build_prompt, load_template
from plan_builder import PlanParseError, build_plan_prompt, load_plan_template, parse_plan
from chat_builder import build_chat_messages
# from ui import demo
# import gradio as gr

# Load environment variables
load_dotenv()

# Load prompt template (v1 is kept in prompt/ for reference)
prompt_template = load_template()
plan_template = load_plan_template()

# Model used when the client does not ask for a specific one.
# Change it in .env when a model is retired, instead of editing code.
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "gemini/gemini-3.8-flash")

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
    model_name: Optional[str] = None  # Empty -> DEFAULT_MODEL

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
    model_name: Optional[str] = None
    language: Literal["english", "hindi", "hinglish"] = "english"
    duration_weeks: int = Field(14, ge=2, le=52)
    project_title: str = Field("", max_length=200)
    project_summary: str = Field("", max_length=2000)
    tech_stack: str = Field("", max_length=1000)
    task: str = Field("", max_length=600)
    task_context: str = Field("", max_length=3000)
    messages: List[ChatMessage] = Field(..., min_length=1, max_length=40)


port = int(os.getenv("PORT", "5000"))

# Health check endpoint
@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "Final Year Project Generator"}

# API Routes
# Plain `def` (not async): FastAPI runs it in a worker thread, so a slow
# LLM call does not block every other request.
@app.post("/process-form")
def process_form(data: FormData):
    model_name = (data.model_name or "").strip() or DEFAULT_MODEL
    # Log settings only - never the API key or the student's personal answers
    print(
        f"Request: model={model_name} ideas={data.num_ideas} "
        f"difficulty={data.difficulty} language={data.language} "
        f"extra_fields={len(data.additional_profile)}"
    )
    try:
        # Import here to avoid circular imports
        from scripts.gemini_agent import UnifiedLLMModel

        # Validate API key is provided
        if not data.api_key or data.api_key.strip() == "":
            return {"success": False, "error": "API key is required"}

        # Create LLM model instance with user's API key
        user_model = UnifiedLLMModel(
            model_name=model_name,
            api_key=data.api_key.strip()
        )

        output = user_model.generate_content(build_prompt(data, prompt_template))
        if not output.text:
            return {"success": False, "error": "The model returned an empty response. Please try again."}
        return {"success": True, "data": output.text, "model": model_name}
    except Exception as e:
        print("Error:", str(e))
        return {"success": False, "error": str(e)}


@app.post("/project-plan")
def project_plan(data: PlanRequest):
    """Skill gap + learning tasks, architecture and a week-by-week roadmap
    (sized to duration_weeks) for
    the idea the student chose. Returns structured JSON for the tracker."""
    model_name = (data.model_name or "").strip() or DEFAULT_MODEL
    print(f"Plan request: model={model_name} language={data.language}")
    if not data.api_key or not data.api_key.strip():
        return {"success": False, "error": "API key is required"}
    try:
        from scripts.gemini_agent import UnifiedLLMModel

        user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
        prompt = build_plan_prompt(data, plan_template)

        # LLMs occasionally return broken JSON - retry once with a reminder.
        last_error = None
        for attempt in range(2):
            text = user_model.generate_content(
                prompt if attempt == 0
                else prompt + "\n\nYour previous answer was not valid JSON. Return ONLY the JSON object."
            ).text
            try:
                return {"success": True, "plan": parse_plan(text), "model": model_name}
            except PlanParseError as exc:
                last_error = exc
                print(f"Plan parse failed (attempt {attempt + 1}): {exc}")
        return {
            "success": False,
            "error": f"The AI did not return a usable plan ({last_error}). Please try again.",
        }
    except Exception as e:
        print("Error:", str(e))
        return {"success": False, "error": str(e)}


@app.post("/project-chat")
def project_chat(data: ChatRequest):
    """Mentor chatbot: answers the student's doubts about a project task."""
    model_name = (data.model_name or "").strip() or DEFAULT_MODEL
    print(f"Chat request: model={model_name} turns={len(data.messages)} task={'yes' if data.task else 'no'}")
    if not data.api_key or not data.api_key.strip():
        return {"success": False, "error": "API key is required"}
    try:
        messages = build_chat_messages(data)
    except ValueError as exc:
        return {"success": False, "error": str(exc)}
    try:
        from scripts.gemini_agent import UnifiedLLMModel

        user_model = UnifiedLLMModel(model_name=model_name, api_key=data.api_key.strip())
        reply = (user_model.generate_content(messages).text or "").strip()
        if not reply:
            return {"success": False, "error": "The model returned an empty response. Please try again."}
        return {"success": True, "reply": reply, "model": model_name}
    except Exception as e:
        print("Error:", str(e))
        return {"success": False, "error": str(e)}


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

# Gradio UI (optional - uncomment if needed)
# app = gr.mount_gradio_app(
#     app,
#     demo,
#     path="/gradio",
# )


if __name__ == "__main__":
    uvicorn.run(app, port=port)
