import React, { useState } from "react";
import { LuCheck, LuCopy, LuLink } from "react-icons/lu";
import { createInvite, inviteLink, revokeInvite } from "../../services/team";
import { primaryBtn, secondaryBtn } from "../../pages/ResultPage";
import { ACCESS, ConfirmButton, dateText, inputClass, Outcome, Section, useAction } from "./shared";

const DAYS = [[1, "1 day"], [3, "3 days"], [7, "7 days"], [14, "14 days"], [30, "30 days"]];
const NEW_INVITE = { access: "member", workRole: "", days: 7, maxUses: "5", needsApproval: true };

const inviteState = (invite) => {
  if (invite.revoked_at) return "Cancelled";
  if (Date.parse(invite.expires_at) <= Date.now()) return "Expired";
  return invite.uses >= invite.max_uses ? "Used by the maximum number of people" : "";
};

const describe = (invite) =>
  `${ACCESS[invite.access]}${invite.work_role && `, ${invite.work_role}`}. Used by ${invite.uses} of ${invite.max_uses}.`;

const LinkRow = ({ invite, onCancel }) => {
  const [note, setNote] = useState("");
  const link = inviteLink(invite.token);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Copied");
      setTimeout(() => setNote(""), 2000);
    } catch {
      setNote("Your browser blocked copying. Select the link and copy it.");
    }
  };
  return (
    <li className="index-row py-4 last:border-b-0">
      <span aria-hidden="true" className="in-margin top-6"><LuLink className="h-5 w-5" /></span>
      <div className="flex flex-wrap gap-2">
        <input
          type="text" readOnly value={link} aria-label={`Invite link: ${describe(invite)}`}
          onFocus={(e) => e.target.select()} className={`${inputClass} min-w-0 flex-1 basis-60 font-mono !text-xs`}
        />
        <button type="button" className={secondaryBtn} onClick={copy}>
          {note === "Copied" ? <LuCheck aria-hidden="true" className="h-4 w-4" /> : <LuCopy aria-hidden="true" className="h-4 w-4" />}
          Copy link
        </button>
        <ConfirmButton label="Cancel link" confirmLabel="Cancel this link?" onConfirm={onCancel} />
      </div>
      <p className="mt-2 text-sm text-foreground">
        {describe(invite)} Expires {dateText(invite.expires_at)}.{" "}
        {invite.needs_approval ? "You approve each person." : "People join without approval."}
      </p>
      <p role="status" className={note ? "text-sm text-muted-foreground" : "sr-only"}>{note}</p>
    </li>
  );
};

/** Create, copy and cancel invite links. */
const InviteLinks = ({ snapshot, run }) => {
  const { team, invites } = snapshot;
  const [form, setForm] = useState(NEW_INVITE);
  const { act, busy, error, done, boxRef } = useAction(run);
  const set = (part) => setForm((old) => ({ ...old, ...part }));
  const working = invites.filter((i) => !inviteState(i));
  const old = invites.filter(inviteState);

  const create = async (e) => {
    e.preventDefault();
    const result = await act("create", () => createInvite(team.id, {
      ...form,
      // the role may have been deleted while this form was open
      workRole: team.work_roles.includes(form.workRole) ? form.workRole : "",
      maxUses: Number(form.maxUses),
    }), "Invite link created. Copy it below and send it to your friends.");
    if (result.ok) setForm(NEW_INVITE);
  };

  return (
    <Section icon={LuLink} title="Invite links" intro="Anyone with a link can log in with GitHub and join. Members do tasks and comment. Viewers, like a guide or teacher, only read. You can cancel a link at any time.">
      <div ref={boxRef} tabIndex={-1} className="outline-none">
        <form onSubmit={create} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-foreground">
            <span className="mb-1.5 block">Access</span>
            <select value={form.access} onChange={(e) => set({ access: e.target.value })} className={inputClass}>
              <option value="member">Member</option>
              <option value="viewer">Viewer (read only)</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-foreground">
            <span className="mb-1.5 block">Work role</span>
            <select value={form.workRole} onChange={(e) => set({ workRole: e.target.value })} className={inputClass}>
              <option value="">None</option>
              {team.work_roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-foreground">
            <span className="mb-1.5 block">Expires in</span>
            <select value={form.days} onChange={(e) => set({ days: Number(e.target.value) })} className={inputClass}>
              {DAYS.map(([days, label]) => <option key={days} value={days}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-foreground">
            <span className="mb-1.5 block">How many people can use it</span>
            <input
              type="number" min="1" max="100" step="1" required inputMode="numeric" value={form.maxUses}
              onChange={(e) => set({ maxUses: e.target.value })} className={inputClass}
            />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-foreground sm:col-span-2 lg:col-span-3">
            <input
              type="checkbox" checked={form.needsApproval} onChange={(e) => set({ needsApproval: e.target.checked })}
              className="h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
            />
            Approve each person before they join
          </label>
          <button type="submit" className={primaryBtn} disabled={busy === "create"}>
            {busy === "create" ? "Creating…" : "Create invite link"}
          </button>
        </form>
        <Outcome error={error} done={done} />

        {working.length > 0 ? (
          <ul className="mt-5 border-t border-border">
            {working.map((i) => <LinkRow key={i.id} invite={i} onCancel={() => act(`cancel:${i.id}`, () => revokeInvite(i.id), "Invite link cancelled.")} />)}
          </ul>
        ) : <p className="mt-5 text-sm text-muted-foreground">There are no working invite links.</p>}
        {old.length > 0 && (
          <details className="group mt-3">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
              <span aria-hidden="true" className="transition-transform duration-200 group-open:rotate-90">›</span>
              Links that no longer work ({old.length})
            </summary>
            <ul className="text-sm text-muted-foreground">
              {old.map((i) => <li key={i.id} className="border-t border-border py-2">{inviteState(i)}. {describe(i)} Created {dateText(i.created_at)}.</li>)}
            </ul>
          </details>
        )}
      </div>
    </Section>
  );
};

export default InviteLinks;
