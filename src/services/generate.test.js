import { friendlyError, generateProjects, requestProjectChat } from "./generate";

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

test("uses the server's message for non-2xx JSON errors", async () => {
  mockFetch(async () => ({ ok: false, status: 429, json: async () => ({ success: false, error: "Your API key has hit its usage limit." }) }));
  expect((await generateProjects({})).error).toMatch(/usage limit/);
});

// A fetch response whose body streams the given SSE text in small pieces.
const sseResponse = (text) => {
  const bytes = new TextEncoder().encode(text);
  let pos = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: () => "text/event-stream" },
    body: {
      getReader: () => ({
        read: async () => {
          if (pos >= bytes.length) return { done: true };
          const chunk = bytes.slice(pos, pos + 7); // split mid-event on purpose
          pos += 7;
          return { done: false, value: chunk };
        },
      }),
    },
  };
};

const ev = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

test("streams ideas and reports progress", async () => {
  mockFetch(async () => sseResponse(ev("delta", { text: "# Hi" }) + ev("delta", { text: " there" }) + ev("done", { model: "m" })));
  const seen = [];
  const r = await generateProjects({}, { onDelta: (t) => seen.push(t) });
  expect(r).toEqual({ ok: true, markdown: "# Hi there", model: "m" });
  expect(seen).toEqual(["# Hi", "# Hi there"]);
  expect(global.fetch.mock.calls[0][1].headers.Accept).toBe("text/event-stream");
});

test("streamed chat surfaces error events and cut-off streams", async () => {
  mockFetch(async () => sseResponse(ev("delta", { text: "par" }) + ev("error", { error: "The AI service failed to answer." })));
  expect(await requestProjectChat({}, { onDelta: () => {} })).toEqual({ ok: false, error: "The AI service failed to answer." });

  mockFetch(async () => sseResponse(ev("delta", { text: "par" })));
  expect((await requestProjectChat({}, { onDelta: () => {} })).ok).toBe(false);

  mockFetch(async () => sseResponse(ev("delta", { text: " ok " }) + ev("done", { model: "m" })));
  expect(await requestProjectChat({}, { onDelta: () => {} })).toEqual({ ok: true, reply: "ok" });
});
