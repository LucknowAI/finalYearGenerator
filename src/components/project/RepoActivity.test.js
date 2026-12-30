import { fireEvent, render, screen, within } from "@testing-library/react";
import RepoActivity, { Heatmap } from "./RepoActivity";
import { dailyActivity } from "../../services/github";
import { createProject, getProject, updateProject } from "../../services/projects";

const PLAN = {
  summary: "", skill_gap: [], architecture: {},
  roadmap: [{ weeks: "1-3", title: "Build", goal: "", deliverable: "", tasks: [{ text: "Build login API endpoint", how: [], changes: [], done_when: "" }] }],
};

test("heatmap has one column per week, labelled cells and a screen-reader summary", () => {
  const project = { startedAt: "2026-01-05T00:00:00", durationWeeks: 3 };
  const activity = dailyActivity([{ sha: "a", date: "2026-01-13T10:00:00" }, { sha: "b", date: "2026-01-13T11:00:00" }], project, { now: new Date(2026, 0, 14).getTime() });
  const { container } = render(<Heatmap activity={activity} now={new Date(2026, 0, 14).getTime()} />);
  const cells = container.querySelectorAll("[data-level]");
  expect(cells).toHaveLength(21);
  const busy = container.querySelector('[aria-label*="week 2: 2 commits"]');
  expect(busy).toHaveAttribute("data-level", "4");
  expect(container.querySelector(".sr-only")).toHaveTextContent("Week 1: 0 commits");
  expect(container.querySelector(".sr-only")).toHaveTextContent("Week 2: 2 commits");
});

test("Link and Not this update the project", () => {
  window.localStorage.clear();
  const p = createProject({ title: "X", plan: PLAN });
  updateProject(p.id, {
    repoUrl: "https://github.com/a/b",
    githubCache: { repo: "a/b", fetchedAt: new Date().toISOString(), commits: [
      { sha: "1111111", message: "add login api endpoint", date: new Date().toISOString(), url: "https://github.com/a/b/commit/1" },
      { sha: "2222222", message: "login api endpoint fixes", date: new Date().toISOString(), url: "https://github.com/a/b/commit/2" },
    ] },
  });
  let project = getProject(p.id);
  const onProjectChange = (u) => { project = u; rerender(<RepoActivity project={project} onProjectChange={onProjectChange} />); };
  const { rerender } = render(<RepoActivity project={project} onProjectChange={onProjectChange} />);

  expect(screen.getByText(/2 commits since start/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /refreshed/i })).toBeDisabled(); // cooldown
  const panel = screen.getByRole("region", { name: /match your tasks/i });
  const firstSha = within(panel).getByRole("button", { name: /link commit/i }).textContent.match(/[0-9]{7}/)[0];
  fireEvent.click(within(panel).getByRole("button", { name: /not this/i }));
  expect(getProject(p.id).dismissedMatches["r-0-0"]).toEqual([firstSha]);

  fireEvent.click(within(screen.getByRole("region", { name: /match your tasks/i })).getByRole("button", { name: /link commit/i }));
  expect(getProject(p.id).pushEvidence["r-0-0"].source).toBe("confirmed");
  expect(getProject(p.id).pushed["r-0-0"]).toBe(true);
  expect(screen.queryByRole("region", { name: /match your tasks/i })).not.toBeInTheDocument();
});
