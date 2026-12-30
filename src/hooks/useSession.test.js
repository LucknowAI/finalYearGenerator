import { act, renderHook } from "@testing-library/react";
import useSession from "./useSession";
import { isTeamEnabled, onSession } from "../services/supabase";

jest.mock("../services/supabase", () => ({ isTeamEnabled: jest.fn(), onSession: jest.fn() }));

test("off: nothing is loaded", () => {
  isTeamEnabled.mockReturnValue(false);
  const { result } = renderHook(() => useSession());
  expect(result.current).toEqual({ enabled: false, loading: false, session: null });
  expect(onSession).not.toHaveBeenCalled();
});

test("on: follows logins and logouts, and stops on unmount", () => {
  const stop = jest.fn();
  let emit;
  isTeamEnabled.mockReturnValue(true);
  onSession.mockImplementation((cb) => { emit = cb; return stop; });
  const { result, unmount } = renderHook(() => useSession());
  expect(result.current).toEqual({ enabled: true, loading: true, session: null });

  act(() => emit(null));
  expect(result.current).toEqual({ enabled: true, loading: false, session: null });

  const session = { access_token: "t" };
  act(() => emit(session));
  expect(result.current.session).toBe(session);
  act(() => emit({ access_token: "t" })); // repeated on a tab switch
  expect(result.current.session).toBe(session);

  act(() => emit(null));
  expect(result.current.session).toBeNull();
  unmount();
  expect(stop).toHaveBeenCalled();
});
