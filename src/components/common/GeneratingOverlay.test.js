import { act, render, screen, within } from "@testing-library/react";
import GeneratingOverlay from "./GeneratingOverlay";

afterEach(() => jest.useRealTimers());

test("shows nothing until opened", () => {
  render(<GeneratingOverlay open={false} preview="## Option 1: A" />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("moves through the stages and stops on the last while no text is streamed", () => {
  jest.useFakeTimers();
  render(<GeneratingOverlay open title="Planning" stages={["First", "Second"]} />);
  expect(screen.getByRole("dialog", { name: "Planning" })).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("First");
  act(() => { jest.advanceTimersByTime(121000); });
  expect(screen.getByRole("status")).toHaveTextContent("Second");
  expect(screen.getByText("2:01")).toBeInTheDocument();
});

test("renders streamed markdown safely and lists only finished section titles", () => {
  render(<GeneratingOverlay open preview={"## Option 1: Bill reader\n**Strong** fit <script>x</script>\n## Option 2: Cr"} />);
  const page = screen.getByRole("region", { name: /ideas being written/i });
  expect(within(page).getByText("Strong").tagName).toBe("STRONG");
  expect(page.querySelector("script")).toBeNull();
  const items = within(screen.getByRole("list", { name: /sections written/i })).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual(["Option 1: Bill reader"]);
});
