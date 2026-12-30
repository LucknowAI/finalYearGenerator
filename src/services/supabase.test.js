import { createClient } from "@supabase/supabase-js";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn() }));

const URL_OK = "https://abc.supabase.co";
const jwt = (payload) => `h.${window.btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`;
const configure = (url, key) => { window.RUNTIME_CONFIG = { SUPABASE_URL: url, SUPABASE_ANON_KEY: key }; };

const env = process.env;
let supabase;
let auth;
beforeEach(() => {
  process.env = { ...env };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  auth = {
    signInWithOAuth: jest.fn().mockResolvedValue({ error: null }),
    signOut: jest.fn().mockResolvedValue({ error: null }),
    getSession: jest.fn().mockResolvedValue({ data: { session: { access_token: "t" } } }),
    onAuthStateChange: jest.fn(),
  };
  createClient.mockReturnValue({ auth });
  jest.isolateModules(() => { supabase = require("./supabase"); });
  configure(URL_OK, jwt({ role: "anon" }));
});
afterEach(() => {
  process.env = env;
  delete window.RUNTIME_CONFIG;
});

test.each([
  [URL_OK, "sb_publishable_x", true],
  [URL_OK, jwt({ role: "anon" }), true],
  ["http://localhost:54321", "k", true],
  ["http://127.0.0.1:54321/", "k", true],
  ["http://abc.supabase.co", "k", false],
  ["javascript:alert(1)", "k", false],
  ["nonsense", "k", false],
  ["", "", false],
  [URL_OK, "", false],
  ["", "k", false],
  ["__SUPABASE_URL__", "__SUPABASE_ANON_KEY__", false],
])("isTeamEnabled(%p, %p) is %p", (url, key, expected) => {
  configure(url, key);
  expect(supabase.isTeamEnabled()).toBe(expected);
});

test("build-time values are used when env.js was not filled in", () => {
  configure("__SUPABASE_URL__", "__SUPABASE_ANON_KEY__");
  process.env.REACT_APP_SUPABASE_URL = URL_OK;
  process.env.REACT_APP_SUPABASE_ANON_KEY = "k";
  expect(supabase.isTeamEnabled()).toBe(true);
  delete window.RUNTIME_CONFIG;
  expect(supabase.isTeamEnabled()).toBe(true);
});

test.each([["sb_secret_abc"], [jwt({ role: "service_role" })]])("a secret key is refused, with one console error", async (key) => {
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  configure(URL_OK, key);
  expect(supabase.isTeamEnabled()).toBe(false);
  expect(supabase.isTeamEnabled()).toBe(false);
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0][0]).not.toContain(key);
  await expect(supabase.getClient()).rejects.toThrow();
  expect(createClient).not.toHaveBeenCalled();
  spy.mockRestore();
});

test("the client is created once, with the pkce flow", async () => {
  configure(`${URL_OK}/`, "k");
  const [a, b] = await Promise.all([supabase.getClient(), supabase.getClient()]);
  expect(a).toBe(b);
  expect(createClient).toHaveBeenCalledTimes(1);
  expect(createClient).toHaveBeenCalledWith(URL_OK, "k", { auth: { flowType: "pkce" } });
});

test("a failed start is tried again on the next call", async () => {
  createClient.mockImplementationOnce(() => { throw new Error("offline"); });
  await expect(supabase.getClient()).rejects.toThrow("offline");
  await expect(supabase.getClient()).resolves.toEqual({ auth });
});

test("signIn goes to GitHub and only ever returns to this site", async () => {
  expect(await supabase.signIn("/join")).toEqual({ ok: true });
  expect(auth.signInWithOAuth).toHaveBeenLastCalledWith({ provider: "github", options: { redirectTo: `${window.location.origin}/join` } });
  await supabase.signIn("@evil.com");
  expect(auth.signInWithOAuth.mock.calls[1][0].options.redirectTo).toBe(`${window.location.origin}/`);
  auth.signInWithOAuth.mockResolvedValueOnce({ error: { message: "x" } });
  expect(await supabase.signIn("/")).toMatchObject({ ok: false, error: expect.stringMatching(/GitHub login/) });
});

test("signOut ends only this browser's session", async () => {
  expect(await supabase.signOut()).toEqual({ ok: true });
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  auth.signOut.mockRejectedValueOnce(new Error("x"));
  expect((await supabase.signOut()).ok).toBe(false);
});

test("getSession gives the session, or null on any problem", async () => {
  expect(await supabase.getSession()).toEqual({ access_token: "t" });
  auth.getSession.mockRejectedValueOnce(new Error("x"));
  expect(await supabase.getSession()).toBeNull();
  configure("", "");
  expect(await supabase.getSession()).toBeNull();
});

test("onSession reports changes until it is stopped", async () => {
  const unsubscribe = jest.fn();
  let emit;
  auth.onAuthStateChange.mockImplementation((cb) => { emit = cb; return { data: { subscription: { unsubscribe } } }; });
  const cb = jest.fn();
  const stop = supabase.onSession(cb);
  await supabase.getClient();
  await Promise.resolve();
  emit("SIGNED_IN", { access_token: "t" });
  emit("SIGNED_OUT", null);
  expect(cb.mock.calls).toEqual([[{ access_token: "t" }], [null]]);
  stop();
  emit("SIGNED_IN", { access_token: "t" });
  expect(cb).toHaveBeenCalledTimes(2);
  expect(unsubscribe).toHaveBeenCalled();
});
