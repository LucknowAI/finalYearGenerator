# Final Year Project Generator

A web app that suggests **personalised final-year project ideas** for computer science students.
The student fills in a short multi-step form (skills, interests, career goals, preferences) and an
AI model (Google Gemini Helium, via [LiteLLM](https://github.com/BerriAI/litellm)) returns
project recommendations with a tech stack, a week-by-week roadmap sized to the time they have,
challenges and datasets.

No dataset or model training is involved: the app builds a detailed prompt from the student's
answers and sends it to a pre-trained LLM using the **student's own API key**.

## Features

- 7-step assessment form with validation and auto-saved drafts (the API key is never saved)
- Personalised prompt built from **all** of the student's answers
- Choose **1 detailed plan or 3 options**, **difficulty** (easy / medium / hard) and **language** (English / Hindi / Hinglish)
- **Project duration** (4 to 36 weeks): ideas and roadmaps are sized to the time the student has
- Always uses one model (Gemini Helium), set on the server
- **Start a project**: skill-gap learning tasks, architecture and a week-by-week tracker
- Every roadmap task has a **"How to do it" brief**: steps, possible changes and when it is done
- **AI mentor chatbot** for doubts about the whole project or one task (chats are saved in the browser)
- Mark each task as **pushed to GitHub** and save the project's repository link
- **Final presentation**: once every build task is done, answer a few questions, add screenshots and download an
  editable PowerPoint. It is made in the browser from the saved plan and the answers, without any AI call
- **Team projects** (optional, [needs setup](#team-projects-optional)): invite teammates with a link, log in with
  GitHub, assign tasks with due dates, comment, and see who finished what and which commits belong to it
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
| Team projects (optional) | Supabase: GitHub login and Postgres | `supabase/` |

```
src/
  pages/LandingPage.js      # / : what the app does
  components/book/          # the 3D book behind / and /login (three.js, loaded only there)
  pages/HomeEnhanced.js     # /form : the form
  pages/ResultPage.js       # result + actions
  pages/HistoryPage.js      # saved results
  data/formOptions.js       # form options and labels (single source of truth)
  services/buildPayload.js  # form answers -> API request
  services/generate.js      # calls the backend
  services/storage.js       # draft / history in localStorage
  services/projects.js      # started projects in localStorage
  pages/PresentationPage.js # /project/:id/ppt : questions for the final presentation
  services/presentation.js  # the slides and the .pptx file (pptxgenjs, loaded only on download)
  services/screenshots.js   # screenshots for the presentation, kept in IndexedDB
  pages/TeamPage.js         # shared tracker, team register, settings
  pages/JoinPage.js         # opens an invite link
  pages/LoginPage.js        # GitHub login, or who is logged in
  services/supabase.js      # Supabase connection and GitHub login
  services/team.js          # one function per database function
project/
  main.py                   # FastAPI app: /process-form, /project-plan, /project-chat
  prompt_builder.py         # builds the prompt from the request
  plan_builder.py           # project plan prompt + JSON clean-up
  chat_builder.py           # mentor chatbot messages
  scripts/gemini_agent.py   # LiteLLM wrapper
  tests/                    # pytest tests
supabase/
  migrations/               # team tables and functions; all access rules are here
  tests/                    # database tests, run without a Supabase account
```

## Run it locally

You need **Node.js 22+**, **Python 3.10+** and a free **Gemini API key** from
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
| `DEFAULT_MODEL` | `gemini/gemini-helium` | The only model the app uses; clients cannot choose another. Change this when a provider retires a model. |
| `SHOW_API_DOCS` | `false` | `true` enables `/docs` |
| `PORT` | `5000` | Port when running `python main.py` |

## Team projects (optional)

Students can work on one project as a team. This part needs a [Supabase](https://supabase.com) project. Without it
the app works as before and shows nothing about teams.

### Set it up

1. **Create a Supabase project.** Its address is `https://<project-ref>.supabase.co`.
2. **Create the tables.** Open **SQL Editor** in the Supabase dashboard, paste the whole file
   `supabase/migrations/20261228000000_team_collaboration.sql` and run it once. With the Supabase CLI, run
   `supabase link --project-ref <project-ref>` and then `supabase db push` instead.
3. **Create a GitHub OAuth app.** On GitHub, open Settings > Developer settings > OAuth Apps > New OAuth App.
   - Homepage URL: the address of your site
   - Authorization callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`

   Copy the client ID and create a client secret.
4. **Turn on GitHub login.** In Supabase, open Authentication > Sign In / Providers > GitHub, enable it, and paste the
   client ID and secret. The secret goes only here, never into this repository.
5. **Allow your site's addresses.** In Authentication > URL Configuration, set **Site URL** to your site and add these
   redirect URLs. Add the same five for `http://localhost:3000` if you develop locally.

   ```
   <site>/join
   <site>/team/**
   <site>/projects
   <site>/project/**
   <site>/form
   ```

   If one is missing, people land on the Site URL after logging in instead of where they started.
6. **Give the app the address and the public key.** Both are in the Supabase project settings.

   | Where | Variables |
   |---|---|
   | Local `.env`, read by `npm start` and `npm run build` | `REACT_APP_SUPABASE_URL`, `REACT_APP_SUPABASE_ANON_KEY` |
   | Docker / Cloud Run, read when the container starts | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |

   Use only the **anon** or **publishable** key, because everyone who opens the site can read it. Never use the
   **secret** or **service_role** key: it skips every access rule. The app keeps team projects off if it finds one.

To check it, open `/login` (the header now links to it) and log in, then open a project and choose "Work on this with a
team".

### Who can do what

| Access | Can |
|---|---|
| Admin | Everything: invite, approve and remove people, set roles, assign tasks, edit the plan, delete the team |
| Member | Finish the tasks assigned to them, link commits to those tasks, comment |
| Viewer (a guide or teacher) | Only look |

The work role (Frontend, Backend, ML, Docs or your own) is a label and does not change access.

Commits are read from the default branch of a **public** GitHub repository. A commit counts for a person when GitHub
connects it to their account, so the email used in Git must be added to that account.

### What is stored

In your Supabase project:

- teams: title, plan (with the skill list), number of weeks, start date, repository link and work roles
- people: GitHub ID, username, name and photo link, access, work role and the date they joined
- tasks: assignee, due date, who finished it and when, and the linked commit
- comments and invite links

Supabase Auth also keeps the login itself, including the email address GitHub gives it. The app never shows that email
to the team. An admin can delete a team, which deletes its tasks, comments, people and invite links.

Mentor chats, viva practice, reports, learning progress and API keys are not stored there.

## Tests

```bash
# Frontend
npm test

# Team database: access rules and invites (no Supabase account or Docker needed)
npm run test:db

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
- Drafts, history and started projects live in the browser's `localStorage` and never include the API key.
- Team projects are the only exception: what a student chooses to share is stored in Supabase
  ([what is stored](#what-is-stored)). API keys are never shared; each person uses their own.

## Contributing

1. Fork the repository and create a branch: `git checkout -b feature/my-change`
2. Make your change and run the tests
3. Open a pull request describing what changed and why (screenshots help)
