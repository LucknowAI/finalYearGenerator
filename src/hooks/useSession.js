import { useEffect, useState } from "react";
import { isTeamEnabled, onSession } from "../services/supabase";

const sameLogin = (a, b) => Boolean(a && b) && a.access_token === b.access_token;

/** { enabled, loading, session }: who is logged in for team projects. */
const useSession = () => {
  const [enabled] = useState(isTeamEnabled);
  const [state, setState] = useState({ loading: enabled, session: null });

  useEffect(() => {
    if (!enabled) return undefined;
    // Supabase repeats the event on every tab switch: keep the same object then
    return onSession((session) =>
      setState((old) => (!old.loading && (sameLogin(old.session, session) || old.session === session) ? old : { loading: false, session })));
  }, [enabled]);

  return { enabled, ...state };
};

export default useSession;
