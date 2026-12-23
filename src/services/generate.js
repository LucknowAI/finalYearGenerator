import { API_ENDPOINTS } from "./api";

const NETWORK_ERROR = "Could not reach the server. Check that the backend is running and try again.";

/** Parse server-sent events from a fetch body, calling onEvent(name, data) for each. */
const readEvents = async (body, onEvent) => {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const blocks = buffer.split("\n\n");
    buffer = done ? "" : blocks.pop();
    for (const block of blocks) {
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) onEvent(event, JSON.parse(data));
    }
    if (done) return;
  }
};

/**
 * POST to the backend. Always resolves (never throws) to { ok: true, body }
 * or { ok: false, error } so callers only need one code path.
 *
 * With onDelta, asks for a streamed (SSE) answer: onDelta(textSoFar) runs as
 * chunks arrive and the result is { ok: true, streamed: true, body: { text, model } }.
 * Errors the server catches before streaming - or a server that does not
 * stream at all - still come back as plain JSON (streamed: false).
 */
const post = async (url, payload, onDelta) => {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(onDelta ? { Accept: "text/event-stream" } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }

  const type = (response.headers && response.headers.get("content-type")) || "";
  if (onDelta && response.ok && type.includes("text/event-stream") && response.body) {
    let text = "";
    let model;
    let error;
    try {
      await readEvents(response.body, (event, data) => {
        if (event === "delta") {
          text += data.text;
          onDelta(text);
        } else if (event === "done") model = data.model;
        else if (event === "error") error = data.error;
      });
    } catch {
      return { ok: false, error: "The connection dropped before the answer finished. Please try again." };
    }
    if (error || model === undefined) return { ok: false, error: friendlyError(error || "") };
    return { ok: true, streamed: true, body: { text, model } };
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    // not JSON (e.g. a proxy error page) - handled below
  }
  if (!response.ok || !body || !body.success) {
    if (body && body.error) return { ok: false, error: friendlyError(body.error) };
    return { ok: false, error: `The server returned an error (HTTP ${response.status}). Please try again.` };
  }
  return { ok: true, streamed: false, body };
};

const isText = (s) => typeof s === "string" && s.trim() !== "";

/**
 * Ask the backend for project ideas: { ok: true, markdown, model } or { ok: false, error }.
 * Pass onDelta(markdownSoFar) to stream the ideas as they are written.
 */
export const generateProjects = async (payload, { onDelta } = {}) => {
  const r = await post(API_ENDPOINTS.PROCESS_FORM, payload, onDelta);
  if (!r.ok) return r;
  const markdown = r.streamed ? r.body.text : r.body.data;
  return isText(markdown) ? { ok: true, markdown, model: r.body.model } : { ok: false, error: friendlyError("") };
};

/** Ask for the skill gap + roadmap of the chosen idea: { ok, plan, model } or { ok: false, error }. */
export const requestProjectPlan = async (payload) => {
  const r = await post(API_ENDPOINTS.PROJECT_PLAN, payload);
  if (!r.ok) return r;
  const { plan, model } = r.body;
  return plan && Array.isArray(plan.skill_gap) ? { ok: true, plan, model } : { ok: false, error: friendlyError("") };
};

/**
 * Ask the mentor chatbot: { ok: true, reply } or { ok: false, error }.
 * Pass onDelta(replySoFar) to stream the reply as it is written.
 */
export const requestProjectChat = async (payload, { onDelta } = {}) => {
  const r = await post(API_ENDPOINTS.PROJECT_CHAT, payload, onDelta);
  if (!r.ok) return r;
  const reply = ((r.streamed ? r.body.text : r.body.reply) || "").trim();
  return reply ? { ok: true, reply } : { ok: false, error: friendlyError("") };
};

/** POST and return body[field] when check(value) passes: { ok: true, [field], model } or { ok: false, error }. */
const requestField = async (url, payload, field, check) => {
  const r = await post(url, payload);
  if (!r.ok) return r;
  const value = r.body[field];
  return check(value) ? { ok: true, [field]: value, model: r.body.model } : { ok: false, error: friendlyError("") };
};

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Re-plan the unfinished roadmap: { ok, replan: { summary, phases, dropped } } or { ok: false, error }. */
export const requestReplan = (payload) =>
  requestField(API_ENDPOINTS.PROJECT_REPLAN, payload, "replan", (v) => isObj(v) && Array.isArray(v.phases) && v.phases.length > 0);

/** One examiner turn: { ok, turn: { evaluation, next, summary } } or { ok: false, error }. */
export const requestVivaTurn = async (payload) => {
  const r = await post(API_ENDPOINTS.PROJECT_VIVA, payload);
  if (!r.ok) return r;
  const { evaluation = null, next = null, summary = null } = r.body;
  if (!next && !summary) return { ok: false, error: friendlyError("") };
  return { ok: true, turn: { evaluation, next, summary } };
};

/** Actors and use cases for the use-case diagram: { ok, use_cases } or { ok: false, error }. */
export const requestUseCases = (payload) =>
  requestField(API_ENDPOINTS.USE_CASES, payload, "use_cases", (v) => isObj(v) && Array.isArray(v.actors) && Array.isArray(v.use_cases));

/** Resume bullets, LinkedIn post and interview questions: { ok, kit } or { ok: false, error }. */
export const requestCareerKit = (payload) =>
  requestField(API_ENDPOINTS.CAREER_KIT, payload, "kit", (v) =>
    isObj(v) && Array.isArray(v.resume_bullets) && isText(v.linkedin_post) && Array.isArray(v.interview_questions));

/** AI polish for the weekly report; streams with onDelta. { ok, summary } or { ok: false, error }. */
export const requestProgressReport = async (payload, { onDelta } = {}) => {
  const r = await post(API_ENDPOINTS.PROGRESS_REPORT, payload, onDelta);
  if (!r.ok) return r;
  const summary = ((r.streamed ? r.body.text : r.body.summary) || "").trim();
  return summary ? { ok: true, summary } : { ok: false, error: friendlyError("") };
};

/** Novelty check: { ok, result: { queries, sources, sourcesUnavailable, analysis, message } } or { ok: false, error }. */
export const requestNoveltyCheck = async (payload) => {
  const r = await post(API_ENDPOINTS.NOVELTY_CHECK, payload);
  if (!r.ok) return r;
  const b = r.body;
  if (!Array.isArray(b.sources)) return { ok: false, error: friendlyError("") };
  return {
    ok: true,
    result: { queries: b.queries || [], sources: b.sources, sourcesUnavailable: b.sources_unavailable || [], analysis: b.analysis || null, message: b.message || "" },
  };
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
