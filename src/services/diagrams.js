// Mermaid source for report diagrams, built from the plan. Pure: no mermaid
// import here (see diagramRenderer.js). Every label comes from LLM text, so
// it is escaped and node ids are generated, never taken from the text.
import { phaseWeekRanges } from "./schedule";

/** Make untrusted text safe as a Mermaid label. */
export const escapeLabel = (text, max = 60, { gantt = false } = {}) => {
  let s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  if (s.length > max) s = `${s.slice(0, max - 1).trimEnd()}…`;
  s = s.replace(/[<>`{}|;#]/g, " ");
  if (gantt) s = s.replace(/:/g, " ");
  return s.replace(/"/g, "#quot;").replace(/\s+/g, " ").trim();
};

/** Wrap at ~width chars on word boundaries; lines joined with a Mermaid line break. */
const wrap = (text, width = 40, max = 160) => {
  const words = escapeLabel(text, max).split(" ");
  const lines = [];
  let line = "";
  words.forEach((w) => {
    if (line && (line + " " + w).length > width) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  });
  if (line) lines.push(line);
  return lines.join("<br/>");
};

const LAYERS = [
  ["frontend", "Frontend"],
  ["backend", "Backend"],
  ["ai_ml", "AI / ML"],
  ["database", "Database"],
];
const GENERIC = /\b(module|service|layer|component|system|engine)\b/gi;

/** Where a component is named in a data-flow step (-1 if not): full name, or the name without words like "module". */
const mentionAt = (step, name) => {
  const lower = String(step).toLowerCase();
  const full = String(name).toLowerCase().trim();
  if (full && lower.includes(full)) return lower.indexOf(full);
  const core = full.replace(GENERIC, "").replace(/\s+/g, " ").trim();
  return core.length >= 3 ? lower.indexOf(core) : -1;
};

const layerOf = (component, stack) => {
  const tech = (component.tech || []).map((t) => t.toLowerCase());
  const hit = LAYERS.find(([key]) => (stack[key] || []).some((s) => tech.includes(String(s).toLowerCase())));
  if (hit) return hit[0];
  const name = `${component.name} ${component.responsibility || ""}`.toLowerCase();
  if (/\b(ui|frontend|web|app|dashboard|client)\b/.test(name)) return "frontend";
  if (/\b(model|ml|ai|predict|train|classif|nlp|cnn)\b/.test(name)) return "ai_ml";
  if (/\b(db|database|storage|store)\b/.test(name)) return "database";
  return "backend";
};

/** Edges from data_flow: consecutive component mentions within a step, then steps in order. */
export const inferEdges = (components, dataFlow) => {
  const edges = [];
  const add = (a, b) => {
    if (a !== b && !edges.some(([x, y]) => x === a && y === b)) edges.push([a, b]);
  };
  let prevLast = null;
  (dataFlow || []).forEach((step) => {
    const hits = components
      .map((c, i) => ({ i, at: mentionAt(step, c.name) }))
      .filter((h) => h.at >= 0)
      .sort((a, b) => a.at - b.at)
      .map((h) => h.i);
    if (!hits.length) return;
    if (prevLast !== null) add(prevLast, hits[0]);
    for (let k = 1; k < hits.length; k += 1) add(hits[k - 1], hits[k]);
    prevLast = hits[hits.length - 1];
  });
  return edges;
};

const compLabel = (c) => {
  const tech = (c.tech || []).slice(0, 2).map((t) => escapeLabel(t, 25)).filter(Boolean);
  return `${escapeLabel(c.name, 40)}${tech.length ? `<br/>${tech.join(", ")}` : ""}`;
};

/** Architecture diagram (flowchart LR) and a plain-text description of it. */
export const architectureModel = (plan) => {
  const arch = (plan && plan.architecture) || {};
  const components = (arch.components || []).filter((c) => c && c.name).slice(0, 12);
  const stack = arch.tech_stack || {};
  const datasets = (arch.datasets || []).slice(0, 3);
  let edges = inferEdges(components, arch.data_flow);
  const usedLayers = components.length > 1 && edges.length < components.length - 1;
  const groups = {};
  if (usedLayers) {
    components.forEach((c, i) => {
      const l = layerOf(c, stack);
      (groups[l] = groups[l] || []).push(i);
    });
    edges = [];
    const order = LAYERS.map(([k]) => k).filter((k) => groups[k]);
    for (let k = 1; k < order.length; k += 1) {
      groups[order[k - 1]].forEach((a) => groups[order[k]].forEach((b) => edges.push([a, b])));
    }
  }
  const firstIdx = usedLayers
    ? groups[LAYERS.map(([k]) => k).find((k) => groups[k])] || [0]
    : [edges.length ? edges[0][0] : 0];
  const dataTarget = (() => {
    const ai = components.findIndex((c) => layerOf(c, stack) === "ai_ml");
    if (ai >= 0) return ai;
    const be = components.findIndex((c) => layerOf(c, stack) === "backend");
    return be >= 0 ? be : 0;
  })();
  return { components, edges, datasets, usedLayers, groups, firstIdx, dataTarget };
};

export const architectureDiagram = (plan) => {
  const m = architectureModel(plan);
  if (!m.components.length) return "";
  const lines = ["flowchart LR", '  user(["User"])'];
  const node = (c, i) => `c${i}["${compLabel(c)}"]`;
  if (m.usedLayers) {
    LAYERS.forEach(([key, label]) => {
      if (!m.groups[key]) return;
      lines.push(`  subgraph L_${key}["${label}"]`);
      m.groups[key].forEach((i) => lines.push(`    ${node(m.components[i], i)}`));
      lines.push("  end");
    });
  } else {
    m.components.forEach((c, i) => lines.push(`  ${node(c, i)}`));
  }
  m.firstIdx.forEach((i) => lines.push(`  user --> c${i}`));
  m.edges.forEach(([a, b]) => lines.push(`  c${a} --> c${b}`));
  m.datasets.forEach((d, k) => {
    lines.push(`  d${k}[("${escapeLabel(d, 40)}")]`);
    lines.push(`  d${k} --> c${m.dataTarget}`);
  });
  return lines.join("\n");
};

/** DFD-style chain of the data flow steps (flowchart TD). */
export const dataFlowDiagram = (plan) => {
  const arch = (plan && plan.architecture) || {};
  const steps = (arch.data_flow || []).filter(Boolean).slice(0, 12);
  if (!steps.length) return "";
  const lines = ["flowchart TD", '  user(["User"])'];
  steps.forEach((s, i) => lines.push(`  s${i}["${i + 1}. ${wrap(s)}"]`));
  lines.push("  user --> s0");
  for (let i = 1; i < steps.length; i += 1) lines.push(`  s${i - 1} --> s${i}`);
  (arch.datasets || []).slice(0, 3).forEach((d, k) => {
    lines.push(`  d${k}[("${escapeLabel(d, 40)}")]`);
    lines.push(`  d${k} -.-> s0`);
  });
  return lines.join("\n");
};

const DAY = 24 * 60 * 60 * 1000;
const ymd = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Gantt chart: one section per phase, task bars spread over its weeks. */
export const ganttChart = (project, ranges = phaseWeekRanges(project), now = Date.now()) => {
  const roadmap = (project.plan && project.plan.roadmap) || [];
  if (!roadmap.length) return "";
  const startIso = project.startedAt || project.createdAt;
  const s = new Date(startIso);
  const start = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
  const week = Math.floor((now - start) / (7 * DAY)) + 1;
  const done = project.done || {};
  const lines = ["gantt", "  dateFormat YYYY-MM-DD", "  axisFormat %d %b"];
  let n = 0;
  roadmap.forEach((phase, p) => {
    const r = ranges[p] || { from: 1, to: 1 };
    const phaseStart = start + (r.from - 1) * 7 * DAY;
    const phaseDays = (r.to - r.from + 1) * 7;
    const tasks = phase.tasks || [];
    const active = week >= r.from && week <= r.to;
    lines.push(`  section ${escapeLabel(phase.title || `Phase ${p + 1}`, 40, { gantt: true }) || `Phase ${p + 1}`}`);
    tasks.forEach((t, k) => {
      const from = phaseStart + Math.floor((phaseDays * k) / tasks.length) * DAY;
      const days = Math.max(1, Math.floor((phaseDays * (k + 1)) / tasks.length) - Math.floor((phaseDays * k) / tasks.length));
      const tags = [done[t.id] ? "done" : active ? "active" : ""].filter(Boolean);
      n += 1;
      const label = escapeLabel(t.text, 50, { gantt: true }) || `Task ${n}`;
      lines.push(`    ${label} :${[...tags, `t${n}`].join(", ")}, ${ymd(from)}, ${days}d`);
    });
  });
  return lines.join("\n");
};

/** Use-case diagram drawn with a flowchart: actors outside a system boundary subgraph. */
export const buildUseCaseDiagram = (useCases, projectTitle) => {
  if (!useCases || !(useCases.actors || []).length || !(useCases.use_cases || []).length) return "";
  const actorIdx = new Map(useCases.actors.map((a, i) => [a.id, i]));
  const ucIdx = new Map(useCases.use_cases.map((u, i) => [u.id, i]));
  const lines = ["flowchart LR"];
  useCases.actors.filter((a) => a.kind !== "secondary").forEach((a) => lines.push(`  a${actorIdx.get(a.id)}["👤 ${escapeLabel(a.name, 40)}"]`));
  lines.push(`  subgraph sys["${escapeLabel(projectTitle || "System", 60)}"]`);
  useCases.use_cases.forEach((u, i) => lines.push(`    u${i}(["${escapeLabel(u.name, 50)}"])`));
  lines.push("  end");
  useCases.actors.filter((a) => a.kind === "secondary").forEach((a) => lines.push(`  a${actorIdx.get(a.id)}["👤 ${escapeLabel(a.name, 40)}"]`));
  (useCases.links || []).forEach((l) => {
    if (!actorIdx.has(l.actor) || !ucIdx.has(l.use_case)) return;
    const actor = useCases.actors[actorIdx.get(l.actor)];
    const a = `a${actorIdx.get(l.actor)}`;
    const u = `u${ucIdx.get(l.use_case)}`;
    lines.push(actor.kind === "secondary" ? `  ${u} --- ${a}` : `  ${a} --- ${u}`);
  });
  return lines.join("\n");
};

/** Plain-text versions for screen readers ("Show as text"). */
export const diagramText = (key, project) => {
  const plan = project.plan || {};
  if (key === "architecture") {
    const m = architectureModel(plan);
    return [
      ...m.components.map((c) => `Component: ${c.name}${(c.tech || []).length ? ` (${c.tech.slice(0, 2).join(", ")})` : ""}`),
      ...m.edges.map(([a, b]) => `${m.components[a].name} → ${m.components[b].name}`),
      ...m.datasets.map((d) => `Dataset: ${d} → ${m.components[m.dataTarget].name}`),
    ];
  }
  if (key === "dataflow") return ((plan.architecture || {}).data_flow || []).map((s, i) => `${i + 1}. ${s}`);
  if (key === "usecase") {
    const uc = project.useCases || { actors: [], use_cases: [], links: [] };
    const name = (list, id) => (list.find((x) => x.id === id) || {}).name;
    return uc.links.map((l) => `${name(uc.actors, l.actor)} — ${name(uc.use_cases, l.use_case)}`);
  }
  const ranges = phaseWeekRanges(project);
  return (plan.roadmap || []).map((ph, p) => `Weeks ${ranges[p].from}-${ranges[p].to}: ${ph.title} (${(ph.tasks || []).length} tasks)`);
};

/** The diagrams this project has data for. */
export const diagramsFor = (project) => {
  const plan = project.plan || {};
  const comps = ((plan.architecture || {}).components || []).length;
  const steps = ((plan.architecture || {}).data_flow || []).length;
  const out = [];
  if (comps) out.push({ key: "architecture", title: "Architecture", code: architectureDiagram(plan), label: `Architecture diagram with ${comps} components` });
  if (steps) out.push({ key: "dataflow", title: "Data flow", code: dataFlowDiagram(plan), label: `Data flow diagram with ${steps} steps` });
  if (project.useCases) {
    out.push({ key: "usecase", title: "Use case", code: buildUseCaseDiagram(project.useCases, project.title),
      label: `Use-case diagram with ${project.useCases.actors.length} actors and ${project.useCases.use_cases.length} use cases` });
  }
  if ((plan.roadmap || []).length) out.push({ key: "gantt", title: "Timeline (Gantt)", code: ganttChart(project), label: `Gantt chart of ${plan.roadmap.length} phases` });
  return out;
};
