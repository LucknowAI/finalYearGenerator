import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuBriefcase, LuFileText, LuTrash2 } from "react-icons/lu";
import { deleteTeam, setWorkRoles, updateTeam } from "../../services/team";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import InviteLinks from "./InviteLinks";
import PlanEditor from "./PlanEditor";
import { ConfirmButton, inputClass, Outcome, plural, quietBtn, Section, useAction, ymd } from "./shared";

const MAX_ROLES = 12;

const WorkRoles = ({ snapshot, run }) => {
  const { team, members } = snapshot;
  const [name, setName] = useState("");
  const { act, busy, error, done, boxRef } = useAction(run);
  const roles = team.work_roles;
  const full = roles.length >= MAX_ROLES;

  const add = async (e) => {
    e.preventDefault();
    const role = name.trim();
    if (!role) return;
    const result = await act("add", async () => (
      roles.some((r) => r.toLowerCase() === role.toLowerCase())
        ? { ok: false, error: `“${role}” is already in the list.` }
        : setWorkRoles(team.id, [...roles, role], roles)
    ), `Added ${role}.`);
    if (result.ok) setName("");
  };

  return (
    <Section icon={LuBriefcase} title="Work roles" intro="What someone works on. A work role gives no extra access. Deleting one clears it from everyone who has it.">
      <div ref={boxRef} tabIndex={-1} className="outline-none">
        {roles.length > 0 && (
          <ul className="max-w-xl border-t border-border">
            {roles.map((role) => {
              const count = members.filter((m) => m.status !== "removed" && m.work_role === role).length;
              return (
                <li key={role} className="flex items-center gap-3 border-b border-border text-sm">
                  <span className="min-w-0 flex-1 break-words font-medium text-foreground">{role}</span>
                  <span className="text-muted-foreground">{plural(count, "person", "people")}</span>
                  <ConfirmButton
                    label="Delete" confirmLabel="Delete role?" about={role} className={quietBtn}
                    disabled={Boolean(busy) && busy !== `delete:${role}`}
                    onConfirm={() => act(`delete:${role}`, () => setWorkRoles(team.id, roles.filter((r) => r !== role), roles), `Deleted ${role}.`)}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {full ? (
          <p className="mt-3 text-sm text-muted-foreground">A team can have {MAX_ROLES} work roles. Delete one to add another.</p>
        ) : (
          <form onSubmit={add} className="mt-4 flex max-w-xl flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 basis-48 text-sm font-semibold text-foreground">
              <span className="mb-1.5 block">New work role</span>
              <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </label>
            <button type="submit" className={secondaryBtn} disabled={!name.trim() || Boolean(busy)}>Add role</button>
          </form>
        )}
        <Outcome error={error} done={done} />
      </div>
    </Section>
  );
};

const Details = ({ snapshot, run }) => {
  const { team, tasks } = snapshot;
  const [draft, setDraft] = useState({}); // only the fields that were changed
  const { act, busy, error, done, boxRef } = useAction(run);
  const saved = { title: team.title, repoUrl: team.repo_url || "", start: ymd(Date.parse(team.started_at)) };
  const form = { ...saved, ...draft };
  const changed = Object.keys(draft).filter((key) => draft[key].trim() !== saved[key]);
  const set = (part) => setDraft((old) => ({ ...old, ...part }));
  const linked = tasks.filter((t) => t.commit_sha).length;

  const save = async (e) => {
    e.preventDefault();
    const result = await act("save", () => updateTeam(team.id, {
      title: changed.includes("title") ? form.title.trim() : undefined,
      repoUrl: changed.includes("repoUrl") ? form.repoUrl.trim() : undefined,
      startedAt: changed.includes("start") ? new Date(`${form.start}T00:00:00`).toISOString() : undefined,
    }), "Changes saved.");
    if (result.ok) setDraft({});
  };

  return (
    <Section icon={LuFileText} title="Project details">
      <form ref={boxRef} tabIndex={-1} onSubmit={save} className="max-w-xl space-y-4 outline-none">
        <label className="block text-sm font-semibold text-foreground">
          <span className="mb-1.5 block">Title</span>
          <input type="text" required maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-foreground">
          <span className="mb-1.5 block">GitHub repository link <span className="font-normal text-muted-foreground">(optional, must be public)</span></span>
          <input
            type="text" inputMode="url" value={form.repoUrl} onChange={(e) => set({ repoUrl: e.target.value })}
            placeholder="https://github.com/your-name/your-project" aria-describedby={changed.includes("repoUrl") && linked ? "repo-warning" : undefined}
            className={inputClass}
          />
        </label>
        {changed.includes("repoUrl") && linked > 0 && (
          <p id="repo-warning" className="text-sm text-accent">
            Changing the repository removes the commit {linked === 1 ? "link from 1 task" : `links from ${linked} tasks`}. Finished tasks stay finished.
          </p>
        )}
        <label className="block text-sm font-semibold text-foreground">
          <span className="mb-1.5 block">Project start date</span>
          <input
            type="date" required min="2000-01-01" max="2100-12-31" value={form.start}
            onChange={(e) => set({ start: e.target.value })} className={`${inputClass} max-w-[12rem]`}
          />
        </label>
        <button type="submit" className={primaryBtn} disabled={!changed.length || busy === "save"}>
          {busy === "save" ? "Saving…" : "Save changes"}
        </button>
        <Outcome error={error} done={done} />
      </form>
    </Section>
  );
};

// The browser shows several spaces as one, so that is what people type.
const oneSpace = (text) => text.trim().replace(/\s+/g, " ");

const DeleteTeam = ({ team }) => {
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });
  const matches = oneSpace(typed) === oneSpace(team.title);

  const remove = async (e) => {
    e.preventDefault();
    if (!matches || state.busy) return;
    setState({ busy: true, error: "" });
    const result = await deleteTeam(team.id); // no reload: there is nothing left to load
    if (result.ok) navigate("/projects");
    else setState({ busy: false, error: result.error });
  };

  return (
    <Section
      icon={LuTrash2}
      title="Delete team"
      intro="Everyone loses the shared tasks, comments and invite links, and this cannot be undone. Copies in each person's browser stay there."
    >
      <form onSubmit={remove} className="max-w-xl space-y-3">
        <label className="block text-sm font-semibold text-foreground">
          <span className="mb-1.5 block break-words">Type the team title to confirm: <span className="font-normal">{team.title}</span></span>
          <input type="text" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} className={inputClass} />
        </label>
        <button
          type="submit" disabled={!matches || state.busy}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-destructive px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:text-background"
        >
          {state.busy ? "Deleting…" : "Delete team"}
        </button>
        <Outcome error={state.error} />
      </form>
    </Section>
  );
};

/** Everything only an admin can change. */
const TeamSettings = ({ snapshot, project, run }) => (
  <div>
    <InviteLinks snapshot={snapshot} run={run} />
    <WorkRoles snapshot={snapshot} run={run} />
    <PlanEditor snapshot={snapshot} project={project} run={run} />
    <Details snapshot={snapshot} run={run} />
    <DeleteTeam team={snapshot.team} />
  </div>
);

export default TeamSettings;
