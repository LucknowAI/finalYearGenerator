// Read-only report links with the report inside the URL fragment (#r=...).
// Browsers never send the fragment to a server, so nothing is uploaded.
// The decoder treats the hash as untrusted input: anyone can edit a URL.

export const MAX_DATA = 6000;
const LISTS = ["completed", "inProgress", "nextWeek", "overdue"];
const INFO_KEYS = ["projectTitle", "studentNames", "rollNumbers", "guideName", "college", "department"];
const IDENTITY = ["studentNames", "rollNumbers", "guideName", "college", "department"];
const STATUSES = ["ahead", "on_track", "behind", "far_behind", "overdue"];

const toBase64Url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (data) => {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** Only what the printed report shows. */
const compact = ({ report, info = {}, aiSummary = "" }, includeIdentity) => ({
  v: 1,
  g: new Date().toISOString(),
  p: { f: report.period.from, t: report.period.to, w: report.period.weekNumber, n: report.totalWeeks },
  pr: { l: report.progress.learnPercent, b: report.progress.buildPercent, u: report.progress.pushedPercent,
    s: report.progress.status, y: report.progress.behindBy },
  hd: report.hasDates,
  ...Object.fromEntries(LISTS.map((k) => [k, report[k].map((t) => t.text)])),
  more: {},
  gh: report.github ? report.github.commits : null,
  vi: report.viva ? [report.viva.sessions, report.viva.lastAverage] : null,
  bl: report.blockers || "",
  no: report.notes || "",
  ai: aiSummary || "",
  i: Object.fromEntries(INFO_KEYS.filter((k) => includeIdentity || !IDENTITY.includes(k)).filter((k) => info[k]).map((k) => [k, info[k]])),
});

/** { url, trimmed }: shortens lists (keeping "+N more"), then the AI summary, to fit MAX_DATA. */
export const encodeReport = (payload, { includeIdentity = false, origin = window.location.origin } = {}) => {
  const data = compact(payload, includeIdentity);
  let encoded = toBase64Url(JSON.stringify(data));
  let trimmed = false;
  while (encoded.length > MAX_DATA) {
    trimmed = true;
    const longest = LISTS.filter((k) => data[k].length > 0).sort((a, b) => data[b].length - data[a].length)[0];
    if (longest && data[longest].length > 1) {
      data[longest] = data[longest].slice(0, -1);
      data.more[longest] = (data.more[longest] || 0) + 1;
    } else if (data.ai.length > 0) {
      data.ai = data.ai.slice(0, Math.max(0, Math.floor(data.ai.length * 0.7) - 1));
    } else if (data.no || data.bl) {
      data.no = data.no.slice(0, Math.floor(data.no.length / 2));
      data.bl = data.bl.slice(0, Math.floor(data.bl.length / 2));
    } else {
      break;
    }
    encoded = toBase64Url(JSON.stringify(data));
  }
  return { url: `${origin}/report/view#r=${encoded}`, trimmed };
};

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const date = (v) => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : null);
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 60).map((x) => x.slice(0, 240)) : []);

/** Validate the compact form (from a URL or a saved logbook entry): { ok, data }. */
export const validateCompact = (raw) => {
  if (!isObj(raw) || raw.v !== 1 || !isObj(raw.p) || !isObj(raw.pr)) return { ok: false };
  const from = date(raw.p.f);
  const to = date(raw.p.t);
  if (!from || !to) return { ok: false };
  const more = isObj(raw.more) ? raw.more : {};
  const info = isObj(raw.i) ? raw.i : {};
  return {
    ok: true,
    data: {
      generatedAt: date(raw.g),
      period: { from, to, weekNumber: num(raw.p.w, 1, 52) || 1, totalWeeks: num(raw.p.n, 2, 52) || 14 },
      progress: {
        learnPercent: num(raw.pr.l, 0, 100) ?? 0,
        buildPercent: num(raw.pr.b, 0, 100) ?? 0,
        pushedPercent: num(raw.pr.u, 0, 100) ?? 0,
        status: STATUSES.includes(raw.pr.s) ? raw.pr.s : null,
        behindBy: num(raw.pr.y, 0, 1000) ?? 0,
      },
      hasDates: raw.hd === true,
      ...Object.fromEntries(LISTS.map((k) => [k, list(raw[k])])),
      more: Object.fromEntries(LISTS.map((k) => [k, num(more[k], 0, 1000) || 0])),
      github: num(raw.gh, 0, 100000),
      viva: Array.isArray(raw.vi) && num(raw.vi[0], 1, 100) && num(raw.vi[1], 0, 10) !== null ? { sessions: raw.vi[0], lastAverage: raw.vi[1] } : null,
      blockers: str(raw.bl, 1000),
      notes: str(raw.no, 1000),
      aiSummary: str(raw.ai, 3000),
      info: Object.fromEntries(INFO_KEYS.map((k) => [k, str(info[k], 200)]).filter(([, v]) => v)),
    },
  };
};

/** The compact form of a report, with identity (for the student's own logbook). */
export const compactReport = (payload) => compact(payload, true);

/** { ok: true, data } or { ok: false }. Never throws. */
export const decodeReport = (hash) => {
  try {
    const m = /^#?r=([A-Za-z0-9_-]{1,12000})$/.exec(String(hash || ""));
    if (!m) return { ok: false };
    return validateCompact(JSON.parse(fromBase64Url(m[1])));
  } catch {
    return { ok: false };
  }
};
