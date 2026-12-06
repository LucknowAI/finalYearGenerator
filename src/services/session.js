// In-memory only (lost on page refresh, never written to disk).
// Holds the last request - including the API key - so the result page
// can offer "Regenerate" without storing the key anywhere.

let lastPayload = null;

export const setLastPayload = (payload) => {
  lastPayload = payload;
};

export const getLastPayload = () => lastPayload;
