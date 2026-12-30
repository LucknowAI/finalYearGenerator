import { useCallback, useEffect, useRef, useState } from "react";
import { getTeam } from "../services/team";

const EMPTY = { snapshot: null, loading: false, error: "", code: "" };
// answers, not failures: the old snapshot is no longer ours to show
const NO_ACCESS = ["not_found", "removed"];

/**
 * One team's snapshot. `teamId` can be null (e.g. before login): nothing is
 * loaded then. run(action) awaits the action, reloads, and returns its result.
 */
const useTeam = (teamId) => {
  const [state, setState] = useState({ ...EMPTY, teamId: null });
  const latest = useRef({ teamId: null, request: 0 });

  const refresh = useCallback(async () => {
    if (!teamId || latest.current.teamId !== teamId) return null; // the page moved on
    latest.current.request += 1;
    const { request } = latest.current;
    setState((old) => (old.snapshot ? old : { ...EMPTY, loading: true, teamId }));
    const result = await getTeam(teamId);
    if (latest.current.request !== request) return result; // a newer request will answer
    setState((old) => {
      if (result.ok) return { ...EMPTY, snapshot: result.data, teamId };
      const snapshot = NO_ACCESS.includes(result.code) ? null : old.snapshot;
      return { snapshot, loading: false, error: result.error, code: result.code, teamId };
    });
    return result;
  }, [teamId]);

  const run = useCallback(async (action) => {
    const result = await action();
    // also after a refused action: it usually means our snapshot is old
    await refresh();
    return result;
  }, [refresh]);

  useEffect(() => {
    const current = latest.current;
    current.teamId = teamId || null;
    setState({ ...EMPTY, loading: Boolean(teamId), teamId: teamId || null });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      current.teamId = null;
      current.request += 1;
    };
  }, [teamId, refresh]);

  // the first render after teamId changed still holds the old team
  const view = state.teamId === (teamId || null) ? state : { ...EMPTY, loading: true };
  return { snapshot: view.snapshot, loading: view.loading, error: view.error, code: view.code, refresh, run };
};

export default useTeam;
