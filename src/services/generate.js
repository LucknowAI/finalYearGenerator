import { API_ENDPOINTS } from "./api";

/**
 * Ask the backend for project ideas.
 * Always resolves (never throws) to { ok: true, markdown, model } or
 * { ok: false, error } so callers only need one code path.
 */
export const generateProjects = async (payload) => {
  try {
    const response = await fetch(API_ENDPOINTS.PROCESS_FORM, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `The server returned an error (HTTP ${response.status}). Please try again.`,
      };
    }

    const body = await response.json();
    if (body && body.success && typeof body.data === "string" && body.data.trim()) {
      return { ok: true, markdown: body.data, model: body.model };
    }
    return { ok: false, error: friendlyError(body && body.error) };
  } catch (err) {
    return {
      ok: false,
      error:
        "Could not reach the server. Check that the backend is running and try again.",
    };
  }
};

/**
 * Ask the backend for a learn-and-build plan for one chosen idea.
 * Resolves to { ok: true, plan, model } or { ok: false, error }.
 */
export const requestProjectPlan = async (payload) => {
  try {
    const response = await fetch(API_ENDPOINTS.PROJECT_PLAN, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return {
        ok: false,
        error: `The server returned an error (HTTP ${response.status}). Please try again.`,
      };
    }
    const body = await response.json();
    if (body && body.success && body.plan && Array.isArray(body.plan.skill_gap)) {
      return { ok: true, plan: body.plan, model: body.model };
    }
    return { ok: false, error: friendlyError(body && body.error) };
  } catch (err) {
    return {
      ok: false,
      error: "Could not reach the server. Check that the backend is running and try again.",
    };
  }
};

/**
 * Ask the project mentor chatbot a question.
 * Resolves to { ok: true, reply } or { ok: false, error }.
 */
export const requestProjectChat = async (payload) => {
  try {
    const response = await fetch(API_ENDPOINTS.PROJECT_CHAT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return {
        ok: false,
        error: `The server returned an error (HTTP ${response.status}). Please try again.`,
      };
    }
    const body = await response.json();
    if (body && body.success && typeof body.reply === "string" && body.reply.trim()) {
      return { ok: true, reply: body.reply };
    }
    return { ok: false, error: friendlyError(body && body.error) };
  } catch (err) {
    return {
      ok: false,
      error: "Could not reach the server. Check that the backend is running and try again.",
    };
  }
};

/** Turn raw provider errors into something a student can act on. */
export const friendlyError = (raw) => {
  const message = raw ? String(raw) : "";
  const lower = message.toLowerCase();

  if (!message) return "Something went wrong while generating ideas. Please try again.";
  if (lower.includes("api key is required")) return "Please enter your API key on the first page of the form.";
  if (lower.includes("api key not valid") || lower.includes("invalid api key") || lower.includes("api_key_invalid") || lower.includes("authentication")) {
    return "Your API key was rejected. Please check it and try again.";
  }
  if (lower.includes("quota") || lower.includes("rate limit") || lower.includes("429")) {
    return "Your API key has hit its usage limit. Wait a little or use another key.";
  }
  if (lower.includes("no longer available") || lower.includes("notfounderror") || lower.includes("not found")) {
    return `The AI model is not available. Try another model name in the form. (Details: ${message})`;
  }
  return message;
};
