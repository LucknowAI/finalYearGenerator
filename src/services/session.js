// In-memory only (lost on page refresh, never written to disk).
// Holds the last request - including the API key - so the result page
// can offer "Regenerate" without storing the key anywhere.

let lastPayload = null;

export const setLastPayload = (payload) => {
  lastPayload = payload;
};

export const getLastPayload = () => lastPayload;

// A key typed later (e.g. in the chatbot after a refresh). Memory only too.
let sessionKey = "";

export const setSessionKey = (key) => {
  sessionKey = (key || "").trim();
};

/** The API key for this tab, if the student has given one since the page loaded. */
export const getApiKey = () => (lastPayload && lastPayload.api_key) || sessionKey;

/** The model the student chose in the form, if any. */
export const getModelName = () => (lastPayload && lastPayload.model_name) || null;
