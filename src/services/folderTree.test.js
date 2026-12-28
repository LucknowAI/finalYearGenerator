import { flattenTree, parseFolderTree } from "./folderTree";

const shape = (nodes) => nodes.map((n) => (n.children.length ? [n.name, shape(n.children)] : n.name));
const EXPECTED = [["app/", [["api/", ["auth.py"]], "data/", "main.py"]], "README.md"];

test("reads an indented tree", () => {
  const roots = parseFolderTree("app/\n  api/\n    auth.py\n  data/\n  main.py\nREADME.md\n");
  expect(shape(roots)).toEqual(EXPECTED);
  expect(flattenTree(roots).filter((n) => n.isFolder).map((n) => n.name)).toEqual(["app/", "api/", "data/"]);
});

test("reads drawn trees and tabs the same way", () => {
  expect(shape(parseFolderTree("app/\n├── api/\n│   └── auth.py\n├── data/\n└── main.py\nREADME.md"))).toEqual(EXPECTED);
  expect(shape(parseFolderTree("app/\n|-- api/\n|   `-- auth.py\n|-- data/\n`-- main.py\nREADME.md"))).toEqual(EXPECTED);
  expect(shape(parseFolderTree("app/\n\tapi/\n\t\tauth.py\n\tdata/\n\tmain.py\nREADME.md"))).toEqual(EXPECTED);
});

test("splits notes from names, and keeps unusual names", () => {
  const roots = parseFolderTree("src\n  main.py  # entry point\n  my-file.js\n  __tests__/\n  +page.svelte");
  expect(roots[0].isFolder).toBe(true); // has children, even without the slash
  expect(roots[0].children.map((n) => [n.name, n.note])).toEqual([
    ["main.py", "entry point"], ["my-file.js", ""], ["__tests__/", ""], ["+page.svelte", ""],
  ]);
});

test("empty input gives no nodes", () => {
  expect(parseFolderTree("")).toEqual([]);
  expect(parseFolderTree(undefined)).toEqual([]);
});
