# Final Year Project Generator

A web app that suggests **personalised final-year project ideas** for computer science students.
The student fills in a short multi-step form (skills, interests, career goals, preferences) and an
AI model (Google Gemini by default, via [LiteLLM](https://github.com/BerriAI/litellm)) returns
project recommendations with a tech stack, a week-by-week roadmap sized to the time they have,
challenges and datasets.

No dataset or model training is involved: the app builds a detailed prompt from the student's
answers and sends it to a pre-trained LLM using the **student's own API key**.

## Features

- 7-step assessment form with validation and auto-saved drafts (the API key is never saved)
- Personalised prompt built from **all** of the student's answers
- Choose **1 detailed plan or 3 options**, **difficulty** (easy / medium / hard) and **language** (English / Hindi / Hinglish)
- **Project duration** (4 to 36 weeks): ideas and roadmaps are sized to the time the student has
- Optional custom model name (any LiteLLM model)
- **Start a project**: skill-gap learning tasks, architecture and a week-by-week tracker
- Every roadmap task has a **"How to do it" brief**: steps, possible changes and when it is done
- **AI mentor chatbot** for doubts about the whole project or one task (chats are saved in the browser)
- Mark each task as **pushed to GitHub** and save the project's repository link
- Result page: **Download as Markdown**, **Copy**, **Print / Save as PDF**, **Regenerate**
- **History** of previous results (stored in your browser only)
- Light / dark mode on the result and history pages
- Clear error messages (invalid key, quota exceeded, retired model, server down)

## Tech stack

| Part | Tech | Folder |
|---|---|---|
| Frontend | React 18, MUI, Tailwind CSS | `src/` |
| Backend | Python, FastAPI, LiteLLM | `project/` |
| Prompt | Plain-text template | `project/prompt/base_prompt_v2.txt` |

```
src/
  pages/HomeEnhanced.js     # the form
  pages/ResultPage.js       # result + actions
  pages/HistoryPage.js      # saved results
  data/formOptions.js       # form options and labels (single source of truth)
  services/buildPayload.js  # form answers -> API request
  services/generate.js      # calls the backend
  services/storage.js       # draft / history in localStorage
project/
  main.py                   # FastAPI app: /process-form, /project-plan, /project-chat
  prompt_builder.py         # builds the prompt from the request
  plan_builder.py           # project plan prompt + JSON clean-up
  chat_builder.py           # mentor chatbot messages
  scripts/gemini_agent.py   # LiteLLM wrapper
  tests/                    # pytest tests
```

## Run it locally

You need **Node.js 18+**, **Python 3.10+** and a free **Gemini API key** from
<https://aistudio.google.com>.

### 1. Backend (terminal 1)

```bash
cd project
cp .env.example .env          # Windows: copy .env.example .env
# in .env set: ALLOWED_ORIGINS=http://localhost:3000
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --port 5000 --reload
```

Check it: <http://localhost:5000/health> should return `{"status":"healthy",...}`.

### 2. Frontend (terminal 2, from the repository root)

```bash
cp .env.example .env          # Windows: copy .env.example .env
npm install
npm start
```

Open <http://localhost:3000>, fill in the form and paste your API key on the first page.

By default the frontend talks to `http://localhost:5000`. To use another backend, set
`REACT_APP_BACKEND_URL` in `.env` (local) or replace `__BACKEND_URL__` in `public/env.js`
(Docker / Cloud Run).

## Configuration (backend `.env`)

| Variable | Default | Purpose |
|---|---|---|
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated CORS origins |
| `DEFAULT_MODEL` | `gemini/gemini-3.8-flash` | Model used when the form leaves "AI Model" empty. Change this when a provider retires a model. |
| `SHOW_API_DOCS` | `false` | `true` enables `/docs` |
| `PORT` | `5000` | Port when running `python main.py` |

## Tests

```bash
# Frontend
npm test

# Backend (no API key or network needed - the LLM is mocked)
cd project
pip install -r requirements-dev.txt
pytest
```

## API

`POST /process-form` - main fields:

```json
{
  "api_key": "your-key",
  "model_name": null,
  "num_ideas": 3,
  "difficulty": "medium",
  "language": "english",
  "university": "...",
  "programming_skills": ["Python: Intermediate"],
  "ai_ml_domains": ["Computer Vision"],
  "additional_profile": { "Hobbies / skills outside CS": "Photography" }
}
```

Response: `{"success": true, "data": "<markdown>", "model": "..."}` or
`{"success": false, "error": "..."}`. Older clients that send only the original fields still work.

## Privacy

- The API key is sent to the backend only to make the AI request. It is not logged or stored, and it
  is passed to LiteLLM per request (never written to the server's environment).
- The backend logs only request settings, not the student's answers.
- Drafts and history live in the browser's `localStorage` and never include the API key.

## Contributing

1. Fork the repository and create a branch: `git checkout -b feature/my-change`
2. Make your change and run the tests
3. Open a pull request describing what changed and why (screenshots help)
