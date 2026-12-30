/**
 * Turns the plan's plain-text folder tree into nested nodes. The text comes
 * from the AI, so both plain indentation and drawn trees (├── └──) are read.
 */
const PREFIX = /^(?:[\s│├└─┬|`]|-{2,}|- )*/;
const NOTE = /\s+(?:#|\/\/|←|<-|—|-)\s*(.*)$/;

/** [{ id, name, note, isFolder, children }] */
export const parseFolderTree = (text) => {
  const roots = [];
  const parents = []; // open ancestors: { indent, node }

  String(text || "").replace(/\t/g, "    ").split(/\r?\n/).forEach((line, i) => {
    const indent = line.match(PREFIX)[0].length;
    const label = line.slice(indent).trim();
    if (!label) return;

    const note = label.match(NOTE);
    const name = note ? label.slice(0, note.index) : label;
    const node = { id: String(i), name, note: note ? note[1] : "", isFolder: name.endsWith("/"), children: [] };

    while (parents.length && parents[parents.length - 1].indent >= indent) parents.pop();
    const parent = parents.length ? parents[parents.length - 1].node : null;
    if (parent) {
      parent.isFolder = true;
      parent.children.push(node);
    } else {
      roots.push(node);
    }
    parents.push({ indent, node });
  });
  return roots;
};

/** Every node under `nodes`, at any depth. */
export const flattenTree = (nodes) => nodes.flatMap((n) => [n, ...flattenTree(n.children)]);
