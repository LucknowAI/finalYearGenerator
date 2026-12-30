import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuClipboardList, LuLogOut, LuUser, LuUserCheck, LuUsers } from "react-icons/lu";
import { MAX_COMMITS } from "../../services/github";
import { approveMember, leaveTeam, memberStats, removeMember, setMember } from "../../services/team";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import RefreshCommits from "./RefreshCommits";
import TeamRegister from "./TeamRegister";
import { ACCESS, agoText, ConfirmButton, dateText, Outcome, personName, plural, quietBtn, Section, useAction } from "./shared";

const Photo = ({ member }) => (
  <span aria-hidden="true" className="in-margin top-4">
    {member.avatar_url
      ? <img src={member.avatar_url} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded sm:h-9 sm:w-9" />
      : <LuUser className="h-5 w-5" />}
  </span>
);

const NameLine = ({ member, isMe }) => (
  <p className="break-words font-display text-lg font-semibold leading-7 text-heading">
    {personName(member)}{isMe && <span className="font-sans text-sm font-normal text-muted-foreground"> (you)</span>}
    {member.github_login && (
      <a
        href={`https://github.com/${encodeURIComponent(member.github_login)}`} target="_blank" rel="noopener noreferrer"
        className="ml-2 inline-flex min-h-[44px] items-center font-sans text-sm font-medium text-primary hover:underline dark:text-heading"
      >
        @{member.github_login}<span className="sr-only"> on GitHub (opens in a new tab)</span>
      </a>
    )}
  </p>
);

/** Finished tasks first: a commit count alone says little about the work. */
const contribution = (stat, hasRepo) => {
  const tasks = stat.assigned || stat.done
    ? `${plural(stat.done, "task")} finished, ${stat.assigned} assigned${stat.overdue ? `, ${stat.overdue} overdue` : ""}.`
    : "No tasks yet.";
  if (!hasRepo) return tasks;
  return `${tasks} ${stat.commits ? `${plural(stat.commits, "commit")}, the last one ${agoText(stat.lastCommitAt)}.` : "No commits yet."}`;
};

const MemberRow = ({ member, stat, isMe, isAdmin, team, act, busy, resultOf }) => {
  const accessRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const access = (draft || member).access;
  const workRole = draft ? draft.workRole : member.work_role;
  const changed = access !== member.access || workRole !== member.work_role;
  const change = (part) => setDraft({ access, workRole, ...part });
  const name = personName(member);
  const saved = resultOf(`save:${member.user_id}`);
  const field = "h-11 rounded-lg border border-input bg-card px-2 text-sm text-foreground";

  // Saved with a button: arrow keys in a select would otherwise make someone a viewer on the way.
  const save = async () => {
    const result = await act(`save:${member.user_id}`, () => setMember(team.id, member.user_id, {
      // only what was changed: the other field on this page may be old
      access: access === member.access ? undefined : access,
      workRole: workRole === member.work_role ? undefined : workRole,
    }), `Saved ${name}.`);
    if (result.ok) setDraft(null);
  };
  const cancel = () => {
    setDraft(null);
    accessRef.current.focus(); // the Cancel button disappears
  };

  return (
    <li className="index-row py-3 last:border-b-0">
      <Photo member={member} />
      <NameLine member={member} isMe={isMe} />
      {!isAdmin && <p className="text-sm text-foreground">{ACCESS[member.access]}{member.work_role && `, ${member.work_role}`}</p>}
      {(member.access !== "viewer" || stat.done > 0 || stat.commits > 0) && (
        <p className="text-sm text-muted-foreground">{contribution(stat, Boolean(team.repo_url))}</p>
      )}
      {isAdmin && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <label className="flex items-center gap-2">
            <span>Access<span className="sr-only"> of {name}</span></span>
            <select ref={accessRef} value={access} onChange={(e) => change({ access: e.target.value })} className={field}>
              {Object.entries(ACCESS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 items-center gap-2">
            <span>Work role<span className="sr-only"> of {name}</span></span>
            <select value={workRole} onChange={(e) => change({ workRole: e.target.value })} className={`${field} min-w-0 max-w-[12rem]`}>
              <option value="">None</option>
              {team.work_roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          {changed ? (
            <span className="flex gap-2">
              <button type="button" className={primaryBtn} onClick={save} disabled={busy === `save:${member.user_id}`}>
                Save changes<span className="sr-only"> to {name}</span>
              </button>
              <button type="button" className={secondaryBtn} onClick={cancel}>Cancel</button>
            </span>
          ) : !isMe && (
            <ConfirmButton
              label="Remove" confirmLabel="Remove from team?" about={name} className={quietBtn}
              onConfirm={() => act(`moved:${member.user_id}`, () => removeMember(team.id, member.user_id), `Removed ${name}.`)}
            />
          )}
        </div>
      )}
      {isAdmin && <Outcome error={saved.error || resultOf(`moved:${member.user_id}`).error} done={saved.done} className="mt-2" />}
    </li>
  );
};

/** Requests, the register, the members, and leaving. */
const TeamMembers = ({ snapshot, commits, run }) => {
  const navigate = useNavigate();
  const { act, busy, resultOf, boxRef } = useAction(run);
  const [leaveError, setLeaveError] = useState("");
  const { team, me, members } = snapshot;
  const isAdmin = me.access === "admin";
  const stats = memberStats(snapshot, commits.list);
  const statOf = (id) => stats.members.find((s) => s.user_id === id);
  const active = members.filter((m) => m.status === "active");
  const pending = members.filter((m) => m.status === "pending");
  const removed = members.filter((m) => m.status === "removed");
  // Someone keeps the credit, and then needs an admin to come back.
  const credited = snapshot.tasks.some((t) => t.done_at && [t.assignee, t.done_by].includes(me.user_id));
  const oldest = commits.list.length >= MAX_COMMITS ? commits.list[commits.list.length - 1] : null;
  const strangers = stats.outsiders.reduce((n, o) => n + o.commits, 0);
  const lastAdmin = isAdmin && active.filter((m) => m.access === "admin").length === 1;

  const leave = async () => {
    setLeaveError("");
    const result = await leaveTeam(team.id);
    if (result.ok) navigate("/projects");
    else setLeaveError(result.error);
  };

  return (
    <div ref={boxRef} tabIndex={-1} className="outline-none">
      {/* Outside the section: it disappears with the last request. */}
      <Outcome done={resultOf("request:").done} className="mb-4" />
      <div>
        {isAdmin && pending.length > 0 && (
          <Section icon={LuUserCheck} title="Waiting for your approval">
            <ul className="border-t border-border">
              {pending.map((m) => (
                <li key={m.user_id} className="index-row last:border-b-0 flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <Photo member={m} />
                  <div className="min-w-0 flex-1 basis-60">
                    <NameLine member={m} />
                    <p className="text-sm text-muted-foreground">Asks to join as {ACCESS[m.access].toLowerCase()}{m.work_role && `, ${m.work_role}`}</p>
                  </div>
                  <span className="flex gap-2">
                    <button type="button" className={primaryBtn} onClick={() => act(`request:${m.user_id}`, () => approveMember(team.id, m.user_id), `Approved ${personName(m)}.`)}>
                      Approve<span className="sr-only"> {personName(m)}</span>
                    </button>
                    <ConfirmButton
                      label="Decline" confirmLabel="Decline request?" about={personName(m)}
                      onConfirm={() => act(`request:${m.user_id}`, () => removeMember(team.id, m.user_id), `Declined ${personName(m)}.`)}
                    />
                  </span>
                  <Outcome error={resultOf(`request:${m.user_id}`).error} className="basis-full" />
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section
          icon={LuClipboardList}
          title="Team register"
          intro="A tick means the person finished a task that week. The number under it is their commits."
        >
          <TeamRegister members={members} stats={stats} />
          {team.repo_url ? (
            <div className="mt-5">
              <RefreshCommits commits={commits}>
                <p>Only commits on the repository's default branch count.</p>
              </RefreshCommits>
              {oldest && (
                <p className="mt-3 max-w-[72ch] text-sm text-foreground">
                  Only the newest {MAX_COMMITS} commits are counted. The oldest of them is from {dateText(oldest.date)}, so weeks
                  before that can show fewer commits than were made.
                </p>
              )}
              {strangers > 0 && (
                <p className="mt-3 max-w-[72ch] text-sm text-foreground">
                  {strangers} {strangers === 1 ? "commit is" : "commits are"} from GitHub accounts that are not in this
                  team: {stats.outsiders.slice(0, 5).map((o) => o.name).join(", ")}
                  {stats.outsiders.length > 5 && ` and ${stats.outsiders.length - 5} more`}. Only commits by people in the team
                  are counted.
                </p>
              )}
              {stats.unmatched > 0 && (
                <p className="mt-3 max-w-[72ch] rounded-2xl border border-accent/30 bg-accent/10 p-3 text-sm text-foreground">
                  <span className="font-semibold">{stats.unmatched} {stats.unmatched === 1 ? "commit is" : "commits are"} not connected to any GitHub account.</span>{" "}
                  The author should run <code>git config user.email</code> on their computer and add that email to their GitHub
                  account, under Settings, Emails. Then refresh commits here.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              Commits are not counted because no GitHub repository is linked. {isAdmin ? "Add the link in Settings." : "Ask an admin to add the link."}
            </p>
          )}
        </Section>

        <Section
          icon={LuUsers}
          title="Members"
          intro={isAdmin ? "A viewer cannot hold tasks: making someone a viewer unassigns their unfinished tasks, and so does removing them." : ""}
        >
          <ul className="border-t border-border">
            {active.map((m) => (
              <MemberRow
                key={m.user_id} member={m} stat={statOf(m.user_id)} isMe={m.user_id === me.user_id}
                isAdmin={isAdmin} team={team} act={act} busy={busy} resultOf={resultOf}
              />
            ))}
          </ul>
          <Outcome done={resultOf("moved:").done} />
          {isAdmin && removed.length > 0 && (
            <details className="group mt-4">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
                <span aria-hidden="true" className="transition-transform duration-200 group-open:rotate-90">›</span>
                Left, removed or declined ({removed.length})
              </summary>
              <p className="mb-2 text-sm text-muted-foreground">They cannot join again with an invite link until you restore them.</p>
              <ul className="border-t border-border">
                {removed.map((m) => (
                  <li key={m.user_id} className="index-row last:border-b-0 flex flex-wrap items-center gap-2 py-3">
                    <Photo member={m} />
                    <div className="min-w-0 flex-1 basis-60"><NameLine member={m} /></div>
                    <button type="button" className={secondaryBtn} onClick={() => act(`moved:${m.user_id}`, () => approveMember(team.id, m.user_id), `Restored ${personName(m)}.`)}>
                      Restore<span className="sr-only"> {personName(m)}</span>
                    </button>
                    <Outcome error={resultOf(`moved:${m.user_id}`).error} className="basis-full" />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>

        <Section icon={LuLogOut} title="Leave team">
          {lastAdmin ? (
            <p className="max-w-[72ch] text-sm text-muted-foreground">
              You are the only admin. Make someone else an admin before you leave, or delete the team in Settings.
            </p>
          ) : (
            <>
              <p className="mb-3 max-w-[72ch] text-sm text-muted-foreground">
                {me.access !== "viewer" && "Your unfinished tasks become unassigned. "}
                {credited
                  ? "Your name stays on the tasks you finished, and an admin has to restore you before you can come back."
                  : "You need a working invite link to come back."}
                {!credited && me.access === "viewer" && " If an admin changed your access to viewer, an admin has to restore you instead."}
              </p>
              <ConfirmButton label="Leave team" confirmLabel="Yes, leave this team" onConfirm={leave} />
            </>
          )}
          <Outcome error={leaveError} />
        </Section>
      </div>
    </div>
  );
};

export default TeamMembers;
