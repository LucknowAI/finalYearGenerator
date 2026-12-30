import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadRepoActivity } from "../../services/github";
import { dismissMatch, getTeamCopy, saveTeamCopy } from "../../services/projects";
import { linkCommits, newTagLinks, toProject } from "../../services/team";

// commits cached by an older version do not say who wrote them
const needsAuthors = (cache) => cache.commits.length > 0 && cache.commits.every((c) => c.authorId === undefined);

/**
 * The team snapshot as a project, kept in step with this browser's copy, plus
 * the commits of its repo. Without room for a copy, the commits stay in memory.
 */
const useTeamProject = (teamId, snapshot, run) => {
  const [local, setLocal] = useState(() => getTeamCopy(teamId) || {});
  const [hasRoom, setHasRoom] = useState(true);
  const [loading, setLoading] = useState({ busy: false, error: "", note: "" });
  const triedRepo = useRef("");
  const latest = useRef({});
  latest.current = { snapshot, local };

  const keep = useCallback((base, snap) => {
    const copy = saveTeamCopy(teamId, toProject(snap, base));
    setHasRoom(Boolean(copy));
    setLocal(copy || base);
  }, [teamId]);

  useEffect(() => {
    if (!snapshot || !snapshot.team.plan) return;
    const memory = latest.current.local;
    const stored = getTeamCopy(teamId) || memory;
    keep({ ...stored, githubCache: memory.githubCache || stored.githubCache }, snapshot);
  }, [snapshot, teamId, keep]);

  const project = useMemo(() => (snapshot ? toProject(snapshot, local) : null), [snapshot, local]);
  const cache = project && project.githubCache;
  const repoUrl = project ? project.repoUrl : "";

  const loadCommits = useCallback(async () => {
    const before = toProject(latest.current.snapshot, latest.current.local);
    setLoading({ busy: true, error: "", note: "" });
    const stale = !before.githubCache || needsAuthors(before.githubCache);
    const result = await loadRepoActivity(before, { force: stale });
    const { snapshot: snap, local: base } = latest.current;
    if (!result.ok || !snap || !snap.team.plan) {
      setLoading({ busy: false, error: result.error || "", note: "" });
      return;
    }
    const next = { ...base, githubCache: { repo: result.repo, fetchedAt: result.fetchedAt, commits: result.commits } };
    if (!toProject(snap, next).githubCache) { // the repo link changed meanwhile
      setLoading({ busy: false, error: "", note: "" });
      return;
    }
    keep(next, snap);
    const links = snap.me.access === "viewer" ? [] : newTagLinks(result.commits, snap);
    const linked = links.length ? await run(() => linkCommits(teamId, links, snap.team.repo_url)) : { ok: true, data: 0 };
    setLoading({
      busy: false,
      error: linked.ok ? "" : linked.error,
      note: linked.ok && linked.data ? `Linked ${linked.data} ${linked.data === 1 ? "task" : "tasks"} to commits by their tags.` : "",
    });
  }, [teamId, keep, run]);

  // The first visit needs commits for the register. After that, only the button loads them.
  const missing = Boolean(repoUrl) && (!cache || needsAuthors(cache));
  useEffect(() => {
    if (!missing || loading.busy || triedRepo.current === repoUrl) return;
    triedRepo.current = repoUrl;
    loadCommits();
  }, [missing, repoUrl, loading.busy, loadCommits]);

  const dismiss = (taskId, sha) => {
    const old = local.dismissedMatches || {};
    setLocal((local.id && dismissMatch(local.id, taskId, sha))
      || { ...local, dismissedMatches: { ...old, [taskId]: [...(old[taskId] || []), sha] } });
  };

  return {
    project,
    copy: local.id ? local : null, // chats and viva need a saved copy
    setCopy: setLocal,
    hasRoom,
    commits: { list: (cache && cache.commits) || [], fetchedAt: cache ? cache.fetchedAt : null, load: loadCommits, ...loading },
    dismiss,
  };
};

export default useTeamProject;
