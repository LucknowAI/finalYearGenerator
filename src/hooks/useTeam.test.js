import { act, renderHook, waitFor } from "@testing-library/react";
import useTeam from "./useTeam";
import { getTeam } from "../services/team";

jest.mock("../services/team", () => ({ getTeam: jest.fn() }));

const ok = (name) => ({ ok: true, data: { team: { title: name } } });
const bad = (code) => ({ ok: false, code, error: `${code}.` });
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};
const title = (result) => result.current.snapshot && result.current.snapshot.team.title;

test("loads, and reloads when the window gets focus", async () => {
  getTeam.mockResolvedValueOnce(ok("one")).mockResolvedValueOnce(ok("two"));
  const { result, unmount } = renderHook(() => useTeam("t1"));
  expect(result.current).toMatchObject({ loading: true, snapshot: null, error: "", code: "" });
  await waitFor(() => expect(title(result)).toBe("one"));
  expect(result.current.loading).toBe(false);
  act(() => { window.dispatchEvent(new Event("focus")); });
  expect(result.current).toMatchObject({ loading: false }); // no flicker while reloading
  await waitFor(() => expect(title(result)).toBe("two"));
  unmount();
  window.dispatchEvent(new Event("focus"));
  expect(getTeam).toHaveBeenCalledTimes(2);
});

test("nothing is loaded without a team id", () => {
  const { result } = renderHook(() => useTeam(null));
  expect(result.current).toMatchObject({ loading: false, snapshot: null });
  expect(getTeam).not.toHaveBeenCalled();
});

test("a failed reload keeps the snapshot, losing access drops it", async () => {
  getTeam.mockResolvedValueOnce(ok("one")).mockResolvedValueOnce(bad("network")).mockResolvedValueOnce(ok("one")).mockResolvedValueOnce(bad("removed"));
  const { result } = renderHook(() => useTeam("t1"));
  await waitFor(() => expect(title(result)).toBe("one"));
  await act(async () => { await result.current.refresh(); });
  expect(title(result)).toBe("one");
  expect(result.current).toMatchObject({ code: "network", error: "network." });
  await act(async () => { await result.current.refresh(); });
  expect(result.current.code).toBe("");
  await act(async () => { await result.current.refresh(); });
  expect(result.current).toMatchObject({ snapshot: null, code: "removed" });
});

test("retry after a failed first load shows loading again", async () => {
  const second = deferred();
  getTeam.mockResolvedValueOnce(bad("network")).mockReturnValueOnce(second.promise);
  const { result } = renderHook(() => useTeam("t1"));
  await waitFor(() => expect(result.current.code).toBe("network"));
  act(() => { result.current.refresh(); });
  expect(result.current).toMatchObject({ loading: true, error: "" });
  await act(async () => { second.resolve(ok("one")); });
  expect(title(result)).toBe("one");
});

test("run does the action, reloads, and returns the action's result", async () => {
  getTeam.mockResolvedValueOnce(ok("one")).mockResolvedValueOnce(ok("two")).mockResolvedValueOnce(ok("three"));
  const { result } = renderHook(() => useTeam("t1"));
  await waitFor(() => expect(title(result)).toBe("one"));
  let answer;
  await act(async () => { answer = await result.current.run(async () => ({ ok: true, data: 7 })); });
  expect(answer).toEqual({ ok: true, data: 7 });
  expect(title(result)).toBe("two");
  await act(async () => { answer = await result.current.run(async () => bad("stale_plan")); });
  expect(answer.code).toBe("stale_plan");
  expect(title(result)).toBe("three");
});

test("an older answer never replaces a newer one", async () => {
  const slow = deferred();
  getTeam.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(ok("new"));
  const { result } = renderHook(() => useTeam("t1"));
  await act(async () => { await result.current.refresh(); });
  expect(title(result)).toBe("new");
  await act(async () => { slow.resolve(ok("old")); });
  expect(title(result)).toBe("new");
});

test("changing the team drops the old one and ignores its late work", async () => {
  const action = deferred();
  getTeam.mockImplementation(async (id) => ok(id));
  const { result, rerender } = renderHook(({ id }) => useTeam(id), { initialProps: { id: "t1" } });
  await waitFor(() => expect(title(result)).toBe("t1"));
  let running;
  act(() => { running = result.current.run(() => action.promise); });
  rerender({ id: "t2" });
  expect(result.current).toMatchObject({ snapshot: null, loading: true });
  await waitFor(() => expect(title(result)).toBe("t2"));
  await act(async () => { action.resolve({ ok: true }); await running; });
  expect(title(result)).toBe("t2");
  expect(getTeam.mock.calls.map(([id]) => id)).toEqual(["t1", "t2"]);
});
