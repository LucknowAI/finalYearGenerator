"""Builds the messages for the project mentor chatbot.

The student asks doubts about their project or one roadmap task; the
frontend sends the project context and the recent conversation.
"""
from typing import Any, Dict, List

from prompt_builder import LANGUAGE_TEXT

MAX_HISTORY = 12  # only the most recent messages are sent to the model

SYSTEM_PROMPT = """You are a friendly, practical mentor helping a final year computer science student build their project.

## The project
Title: {title}
Time available: {weeks} weeks
Summary: {summary}
Tech stack: {stack}

{task_block}

## How to answer
1. Answer the student's actual question first, in short steps. Prefer concrete commands, file names and small code snippets over theory.
2. Keep code short (under 40 lines) and focused on this project and its tech stack.
3. If the question is unclear, give your best answer and ask one short follow-up question.
4. If something will not fit in the time available, say so and suggest a simpler alternative.
5. Help them learn: explain why a step matters in one line. Do not write their whole report or project for them.
6. Do not invent URLs or dataset names. Suggest a search phrase instead of a link.
7. Write in {language}. Keep technical terms and code in English. Use Markdown."""


def _block(label: str, value: str) -> str:
    value = (value or "").strip()
    return f"{label}: {value}" if value else ""


def build_system_prompt(data: Any) -> str:
    task = (getattr(data, "task", "") or "").strip()
    if task:
        lines = ["## The task the student is working on", task]
        context = (getattr(data, "task_context", "") or "").strip()
        if context:
            lines.append(context)
        task_block = "\n".join(lines)
    else:
        task_block = "The student is asking a general question about the project."
    language = LANGUAGE_TEXT.get(getattr(data, "language", "english"), LANGUAGE_TEXT["english"])
    return SYSTEM_PROMPT.format(
        title=(getattr(data, "project_title", "") or "(untitled)").strip(),
        weeks=getattr(data, "duration_weeks", 14) or 14,
        summary=(getattr(data, "project_summary", "") or "(not given)").strip(),
        stack=(getattr(data, "tech_stack", "") or "(not given)").strip(),
        task_block=task_block,
        language=language,
    )


def build_chat_messages(data: Any) -> List[Dict[str, str]]:
    """System prompt + the most recent turns. The last turn must be the student's."""
    history = [
        {"role": m.role, "content": m.content.strip()}
        for m in (getattr(data, "messages", None) or [])
        if (m.content or "").strip()
    ][-MAX_HISTORY:]
    # Gemini expects the conversation to start with the user.
    while history and history[0]["role"] != "user":
        history.pop(0)
    if not history or history[-1]["role"] != "user":
        raise ValueError("The last message must be the student's question.")
    return [{"role": "system", "content": build_system_prompt(data)}] + history
