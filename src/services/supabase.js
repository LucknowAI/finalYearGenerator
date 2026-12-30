// The Supabase connection, used only by team projects. Without both keys the
// team feature is off, and the library is never downloaded.

// Values are filled into env.js when the container starts; "__NAME__" means it was not.
const runtime = (name) => {
  const value = window.RUNTIME_CONFIG && window.RUNTIME_CONFIG[name];
  return typeof value === "string" && !value.startsWith("__") ? value.trim() : "";
};

const config = () => ({
  url: (runtime("SUPABASE_URL") || process.env.REACT_APP_SUPABASE_URL || "").trim().replace(/\/+$/, ""),
  key: (runtime("SUPABASE_ANON_KEY") || process.env.REACT_APP_SUPABASE_ANON_KEY || "").trim(),
});

const isAllowedUrl = (value) => {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === "https:" || (protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname));
  } catch {
    return false;
  }
};

/** A key that skips every access check. It must never reach a browser. */
const isSecretKey = (key) => {
  if (key.startsWith("sb_secret_")) return true;
  try {
    const payload = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(window.atob(payload)).role === "service_role";
  } catch {
    return false; // not a JWT
  }
};

let warned = false;

export const isTeamEnabled = () => {
  const { url, key } = config();
  if (!key || !isAllowedUrl(url)) return false;
  if (isSecretKey(key)) {
    if (!warned) {
      console.error("Team projects are off: SUPABASE_ANON_KEY holds a secret key. Use the anon (publishable) key, and replace the secret one because it was public.");
      warned = true;
    }
    return false;
  }
  return true;
};

let clientPromise = null;

/** The shared client. Rejects when the feature is off or the library cannot be downloaded. */
export const getClient = () => {
  if (!isTeamEnabled()) return Promise.reject(new Error("Team projects are off"));
  if (!clientPromise) {
    const { url, key } = config();
    clientPromise = import("@supabase/supabase-js")
      .then(({ createClient }) => createClient(url, key, { auth: { flowType: "pkce" } }))
      .catch((error) => {
        clientPromise = null; // e.g. offline: let the next call try again
        throw error;
      });
  }
  return clientPromise;
};

/** Go to GitHub to log in, then come back to returnPath ("/join"). */
export const signIn = async (returnPath = "/") => {
  // without the leading slash the origin could turn into another host
  const path = String(returnPath).startsWith("/") ? returnPath : "/";
  try {
    const client = await getClient();
    const { error } = await client.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: `${window.location.origin}${path}` },
    });
    if (!error) return { ok: true };
  } catch {
    // same message below
  }
  return { ok: false, error: "Could not open the GitHub login. Check your internet connection and try again." };
};

/** Log out in this browser only. */
export const signOut = async () => {
  try {
    const client = await getClient();
    const { error } = await client.auth.signOut({ scope: "local" });
    if (!error) return { ok: true };
  } catch {
    // same message below
  }
  return { ok: false, error: "Could not log out. Try again." };
};

/** The current session, or null. Never throws. */
export const getSession = async () => {
  try {
    const client = await getClient();
    const { data } = await client.auth.getSession();
    return (data && data.session) || null;
  } catch {
    return null;
  }
};

/** Calls cb(session or null) now and on every login or logout. Returns a function that stops it. */
export const onSession = (cb) => {
  let stopped = false;
  let subscription = null;
  getClient()
    .then((client) => {
      if (stopped) return;
      ({ data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
        if (!stopped) cb(session || null);
      }));
    })
    .catch(() => {
      if (!stopped) cb(null);
    });
  return () => {
    stopped = true;
    if (subscription) subscription.unsubscribe();
  };
};
