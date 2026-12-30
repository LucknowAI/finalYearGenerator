import React, { useMemo, useState } from "react";
import { FaJava } from "react-icons/fa";
import {
  LuBraces, LuCheck, LuChevronRight, LuCopy, LuDatabase, LuFile, LuFileText, LuFolder, LuFolderOpen, LuImage,
} from "react-icons/lu";
import {
  SiArduino, SiC, SiCplusplus, SiCss3, SiDart, SiDocker, SiGit, SiGnubash, SiGo, SiHtml5, SiJavascript, SiJson, SiJupyter,
  SiKotlin, SiMarkdown, SiNpm, SiPhp, SiPython, SiReact, SiRuby, SiRust, SiSass, SiSharp, SiSvelte, SiSwift, SiTypescript,
  SiVuedotjs, SiYaml,
} from "react-icons/si";
import { flattenTree, parseFolderTree } from "../../services/folderTree";

/*
 * The logo shown before each file name; the first match wins. Brand colours are
 * toned to show on both light and dark paper. No colour means the text colour.
 */
const FILE_ICONS = [
  [/^(package(-lock)?\.json|\.npmrc)$/i, SiNpm, "#cb3837"],
  [/^(requirements.*\.txt|pyproject\.toml|pipfile)$|\.py$/i, SiPython, "#3f80b8"],
  [/^(dockerfile.*|\.dockerignore|docker-compose.*\.ya?ml)$/i, SiDocker, "#2496ed"],
  [/^\.git(ignore|attributes|keep)$/i, SiGit, "#f05032"],
  [/\.ipynb$/i, SiJupyter, "#e8711c"],
  [/\.html?$/i, SiHtml5, "#e34f26"],
  [/\.css$/i, SiCss3, "#2f7fd0"],
  [/\.s[ac]ss$/i, SiSass, "#cc6699"],
  [/\.[jt]sx$/i, SiReact, "#149eca"],
  [/\.[cm]?js$/i, SiJavascript, "#c79a00"],
  [/\.[cm]?ts$/i, SiTypescript, "#3b82cf"],
  [/\.vue$/i, SiVuedotjs, "#3aa876"],
  [/\.svelte$/i, SiSvelte, "#ff3e00"],
  [/\.(java|jar)$/i, FaJava, "#e0761a"],
  [/\.kts?$/i, SiKotlin, "#8f63ff"],
  [/\.dart$/i, SiDart, "#1f8fd0"],
  [/\.swift$/i, SiSwift, "#f05138"],
  [/\.go$/i, SiGo, "#00a0c6"],
  [/\.rs$/i, SiRust, "#c0653a"],
  [/\.rb$/i, SiRuby, "#cc342d"],
  [/\.php$/i, SiPhp, "#777bb4"],
  [/\.cs$/i, SiSharp, "#8a5cc7"],
  [/\.(cpp|cc|cxx|hpp)$/i, SiCplusplus, "#3a7fc1"],
  [/\.[ch]$/i, SiC, "#6d8fc4"],
  [/\.ino$/i, SiArduino, "#00979d"],
  [/\.(sh|bash)$/i, SiGnubash, "#4ea125"],
  [/\.json$/i, SiJson],
  [/\.ya?ml$/i, SiYaml, "#d0393b"],
  [/\.(md|mdx)$/i, SiMarkdown],
  [/\.(sql|db|sqlite3?|csv)$/i, LuDatabase],
  [/\.(png|jpe?g|gif|svg|webp|ico)$/i, LuImage],
  [/^\.env|\.(toml|ini|cfg|conf|lock)$/i, LuBraces],
  [/\.(txt|rst|pdf|docx?)$/i, LuFileText],
];

const FileIcon = ({ name }) => {
  const [, Icon, color] = FILE_ICONS.find(([pattern]) => pattern.test(name)) || [null, LuFile];
  return <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" style={color ? { color } : undefined} />;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const toolBtn =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 dark:text-heading";
const row = "flex min-h-[32px] w-full items-center gap-2 rounded-lg px-2 py-1 text-left";

const Note = ({ children }) =>
  children ? <span className="min-w-0 font-sans text-xs text-muted-foreground">{children}</span> : null;

const TreeNode = ({ node, closed, onToggle }) => {
  if (!node.children.length) {
    return (
      <li className={row}>
        {/* Keeps names in line with folders that have an arrow. */}
        <span aria-hidden="true" className="w-4 shrink-0" />
        {node.isFolder
          ? <LuFolder aria-hidden="true" className="h-4 w-4 shrink-0 text-primary dark:text-heading" />
          : <FileIcon name={node.name} />}
        <span className={`min-w-0 break-all ${node.isFolder ? "font-semibold" : ""}`}>{node.name}</span>
        <Note>{node.note}</Note>
      </li>
    );
  }

  const open = !closed.has(node.id);
  const Icon = open ? LuFolderOpen : LuFolder;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => onToggle(node.id)} className={`${row} max-sm:min-h-[44px] hover:bg-muted`}>
        <LuChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-primary dark:text-heading" />
        <span className="min-w-0 break-all font-semibold">{node.name}</span>
        <Note>{node.note}</Note>
        {!open && (
          <span className="ml-auto shrink-0 font-sans text-xs text-muted-foreground">{plural(node.children.length, "item")}</span>
        )}
      </button>
      {open && (
        <ul className="ml-4 border-l border-border pl-2">
          {node.children.map((child) => <TreeNode key={child.id} node={child} closed={closed} onToggle={onToggle} />)}
        </ul>
      )}
    </li>
  );
};

/** Splits the top-level items into two columns of similar height, keeping their order. */
const splitColumns = (nodes) => {
  const sizes = nodes.map((n) => flattenTree([n]).length);
  const total = sizes.reduce((a, b) => a + b, 0);
  let best = nodes.length;
  let bestHeight = total;
  let left = 0;
  sizes.forEach((size, i) => {
    left += size;
    const height = Math.max(left, total - left);
    if (height < bestHeight) {
      bestHeight = height;
      best = i + 1;
    }
  });
  return [nodes.slice(0, best), nodes.slice(best)].filter((column) => column.length);
};

/** The project's folders as a tree that opens and closes. `tree` is the plan's plain text. */
const FolderTree = ({ tree }) => {
  const [closed, setClosed] = useState(() => new Set());
  const [copied, setCopied] = useState(false);
  const { root, columns, folders, fileCount, folderCount } = useMemo(() => {
    const roots = parseFolderTree(tree);
    const all = flattenTree(roots);
    // A single project folder becomes the header, and its contents fill the panel.
    const top = roots.length === 1 ? roots[0] : null;
    return {
      root: top,
      columns: splitColumns(top ? top.children : roots),
      folders: all.filter((n) => n.children.length && n !== top).map((n) => n.id),
      fileCount: all.filter((n) => !n.isFolder).length,
      folderCount: all.filter((n) => n.isFolder).length,
    };
  }, [tree]);

  const toggle = (id) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tree);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the label stays "Copy".
    }
  };

  const allClosed = folders.length > 0 && folders.every((id) => closed.has(id));

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border bg-muted/60 py-2 pl-4 pr-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          {root && <span className="break-all font-mono font-semibold">{root.name}</span>}
          <span className="text-sm text-muted-foreground">
            {plural(folderCount, "folder")}, {plural(fileCount, "file")}
          </span>
        </div>
        <div className="flex flex-wrap">
          {folders.length > 0 && (
            <button type="button" className={toolBtn} onClick={() => setClosed(new Set(allClosed ? [] : folders))}>
              {allClosed ? "Expand all" : "Collapse all"}
            </button>
          )}
          <button type="button" className={toolBtn} onClick={copy}>
            {copied ? <LuCheck aria-hidden="true" className="h-4 w-4" /> : <LuCopy aria-hidden="true" className="h-4 w-4" />}
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      {columns.length > 0 && (
        <div className={`grid items-start gap-x-6 p-3 font-mono text-sm ${columns.length > 1 ? "md:grid-cols-2" : ""}`}>
          {columns.map((nodes) => (
            <ul key={nodes[0].id} className="min-w-0">
              {nodes.map((node) => <TreeNode key={node.id} node={node} closed={closed} onToggle={toggle} />)}
            </ul>
          ))}
        </div>
      )}
    </div>
  );
};

export default FolderTree;
