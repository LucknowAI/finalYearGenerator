import { fireEvent, render, screen } from "@testing-library/react";
import FolderTree from "./FolderTree";

const TREE = "crop/\n  backend/\n    api/\n      auth.py\n  README.md";

test("shows the tree, and folders open and close", () => {
  render(<FolderTree tree={TREE} />);
  expect(screen.getByText("crop/")).toBeInTheDocument();
  expect(screen.getByText("3 folders, 2 files")).toBeInTheDocument();

  const api = screen.getByRole("button", { name: "api/" });
  expect(api).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(api);
  expect(screen.queryByText("auth.py")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
  expect(screen.queryByText("api/")).not.toBeInTheDocument();
  expect(screen.getByText("README.md")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
  expect(screen.getByText("auth.py")).toBeInTheDocument();
});

test("copies the original text", async () => {
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
  render(<FolderTree tree={TREE} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(TREE);
  expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
});
