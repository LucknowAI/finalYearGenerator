import React, { useLayoutEffect, useRef } from "react";
import { personName, plural } from "./shared";

/** A ballpoint tick, as in an attendance register. */
const PenTick = () => (
  <svg aria-hidden="true" viewBox="0 0 24 20" className="mx-auto h-5 w-6 fill-none stroke-primary dark:stroke-heading" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 11.5c2 1.3 3.6 3.4 4.8 6C11 11.5 15.4 5.8 21 2" />
  </svg>
);

const weekText = ({ tasksDone, commits }) =>
  [tasksDone && `${plural(tasksDone, "task")} finished`, commits && plural(commits, "commit")].filter(Boolean).join(", ");

/** Viewers do no tasks, so a guide's empty row would only look like an absent student. */
export const registerMembers = (members, statOf) => members.filter((m) => {
  const stat = statOf(m.user_id);
  const worked = stat.done > 0 || stat.commits > 0;
  return m.status === "active" ? m.access !== "viewer" || worked : m.status === "removed" && worked;
});

/** One row per member, one column per project week. */
const TeamRegister = ({ members, stats }) => {
  const scrollRef = useRef(null);
  const statOf = (id) => stats.members.find((s) => s.user_id === id);
  const people = registerMembers(members, statOf);
  const weeks = stats.members[0] ? stats.members[0].weeks.map((w) => w.week) : [];
  const now = stats.currentWeek;

  // Late in the project the current week would start off screen.
  useLayoutEffect(() => {
    const box = scrollRef.current;
    const cell = box && box.querySelector("[data-now]");
    if (cell) box.scrollLeft = cell.offsetLeft + cell.offsetWidth * 2 - box.clientWidth;
  }, [now]);

  return (
    <div ref={scrollRef} role="region" aria-label="Team register" tabIndex={0} className="team-register">
      <table>
        <caption className="sr-only">Tasks finished and commits, by member and project week</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="team-register__no">No.</th>
            <th scope="col" rowSpan={2} className="team-register__name">Name</th>
            <th scope="colgroup" colSpan={weeks.length} className="team-register__weeks"><span>Week</span></th>
          </tr>
          <tr>
            {weeks.map((week) => (
              <th key={week} scope="col" data-now={week === now || undefined} className="team-register__week">
                <span className="sr-only">Week </span>{week}{week === now && <span className="sr-only">, this week</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((m, i) => (
            <tr key={m.user_id}>
              <td className="team-register__no">{i + 1}</td>
              <th scope="row" className="team-register__name">
                <span className="block font-semibold text-foreground">{personName(m)}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {m.status === "removed" ? "No longer in the team" : m.work_role || "No work role"}
                </span>
              </th>
              {statOf(m.user_id).weeks.map((w) => (
                <td key={w.week} data-now={w.week === now || undefined} title={weekText(w) || undefined} className="team-register__week">
                  {weekText(w) && (
                    <>
                      <span aria-hidden="true" className="block h-5">{w.tasksDone > 0 && <PenTick />}</span>
                      <span aria-hidden="true" className="block h-4 text-xs leading-4 text-muted-foreground">{w.commits || ""}</span>
                      <span className="sr-only">{weekText(w)}</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default TeamRegister;
