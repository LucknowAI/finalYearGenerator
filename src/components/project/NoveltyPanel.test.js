import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import NoveltyPanel from "./NoveltyPanel";
import { setSessionKey } from "../../services/session";

const BODY = {
  success: true,
  queries: ["plant disease cnn"],
  sources: [
    { id: "S1", kind: "paper", title: "Plant Disease CNN", year: 2019, url: "https://www.semanticscholar.org/paper/1", venue: "IEEE", citations: 812, stars: null, snippet: "" },
    { id: "G1", kind: "repo", title: "a/plant", year: 2023, url: "https://github.com/a/plant", venue: null, citations: null, stars: 1200, snippet: "" },
  ],
  sources_unavailable: ["arxiv"],
  analysis: {
    novelty_score: 2, verdict: "This is a common project.", closest: [{ ref: "S1", overlap: "Same CNN on PlantVillage" }],
    differentiators: ["Run fully offline on a phone", "Support Hindi voice output"],
    literature_table: [{ ref: "S1", approach: "CNN", gap: "No mobile app" }],
  },
};

beforeEach(() => setSessionKey("k"));
afterEach(() => setSessionKey(""));

test("ideas page flow: meter, safe links, table, mentor hidden without handler", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => BODY });
  const onSaved = jest.fn();
  render(<MemoryRouter><NoveltyPanel title="Crop disease detection" ideaMarkdown="CNN" onSaved={onSaved} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /check novelty/i }));
  expect(screen.getByText(/searching papers and github/i)).toBeInTheDocument();

  expect(await screen.findByText("Novelty: 2 / 5 — Common")).toBeInTheDocument();
  const body = JSON.parse(global.fetch.mock.calls[0][1].body);
  expect(Object.keys(body).sort()).toEqual(["api_key", "idea_markdown", "idea_title", "language"]);
  const links = screen.getAllByRole("link", { name: /plant disease cnn/i });
  links.forEach((a) => expect(a).toHaveAttribute("rel", "noopener noreferrer"));
  expect(screen.getByRole("table")).toHaveTextContent("No mobile app");
  expect(screen.getByText(/unavailable right now: arxiv/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /ask the mentor/i })).not.toBeInTheDocument();
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ checkedAt: expect.any(String) }));
});

test("project page: saved result, ask the mentor, empty results", async () => {
  const onAsk = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({
    success: true, queries: ["x"], sources: [], sources_unavailable: ["semantic_scholar", "arxiv", "github"], analysis: null,
    message: "No similar work found in the searched sources — this does not prove the idea is new." }) });
  const saved = { checkedAt: "2026-01-01T00:00:00Z", queries: [], sources: BODY.sources, sourcesUnavailable: [],
    analysis: BODY.analysis, message: "" };
  render(<MemoryRouter><NoveltyPanel title="Crop" ideaMarkdown="x" saved={saved} onAskMentor={onAsk} /></MemoryRouter>);
  expect(screen.getByText(/checked on/i)).toBeInTheDocument();
  const twist = screen.getByText("Run fully offline on a phone").closest("li");
  fireEvent.click(within(twist).getByRole("button", { name: /ask the mentor/i }));
  expect(onAsk).toHaveBeenCalledWith(expect.stringContaining("Run fully offline on a phone"));

  fireEvent.click(screen.getByRole("button", { name: /check again/i }));
  expect(await screen.findByText(/does not prove the idea is new/)).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});
