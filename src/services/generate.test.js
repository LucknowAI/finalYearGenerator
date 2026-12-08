import { friendlyError, generateProjects } from "./generate";

afterEach(() => {
  delete global.fetch;
});

const mockFetch = (impl) => {
  global.fetch = jest.fn(impl);
};

test("returns markdown on success", async () => {
  mockFetch(async () => ({ ok: true, json: async () => ({ success: true, data: "# Hi", model: "m" }) }));
  await expect(generateProjects({})).resolves.toEqual({ ok: true, markdown: "# Hi", model: "m" });
});

test("returns friendly error when backend reports failure", async () => {
  mockFetch(async () => ({ ok: true, json: async () => ({ success: false, error: "API key not valid" }) }));
  const r = await generateProjects({});
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/rejected/);
});

test("handles HTTP errors and network failures", async () => {
  mockFetch(async () => ({ ok: false, status: 500 }));
  expect((await generateProjects({})).error).toMatch(/HTTP 500/);

  mockFetch(async () => {
    throw new TypeError("Failed to fetch");
  });
  expect((await generateProjects({})).error).toMatch(/Could not reach the server/);
});

test("friendlyError maps common provider errors", () => {
  expect(friendlyError("RESOURCE_EXHAUSTED quota")).toMatch(/usage limit/);
  expect(friendlyError("This model is no longer available")).toMatch(/model is not available/);
  expect(friendlyError("")).toMatch(/Something went wrong/);
  expect(friendlyError("weird")).toBe("weird");
});
