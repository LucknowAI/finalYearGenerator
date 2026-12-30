/**
 * The shape of the 3D project book, as plain numbers. No WebGL here, so it can
 * be tested.
 *
 * Looking at the closed book: the spine is on the left at x = 0, the cover
 * faces +z and the back board lies at z = -THICK. A leaf's place in the book is
 * `u`: 0 is the first page, 1 the last. Its `turn` is 0 when it lies on the
 * right and 1 when it lies on the left.
 */
export const PAGE_W = 2.1;
export const PAGE_H = 2.97;
export const THICK = 0.26;
export const COLS = 28;
export const ROWS = 6;
export const POINTS = (COLS + 1) * (ROWS + 1);

/** Loose leaves. The first turns with the cover, the last never turns. */
export const LEAVES = 12;
const LAST_LEAF = LEAVES - 1;
const FIRST_U = 0.22;
const LAST_U = 0.55;
export const leafPlace = (i) => FIRST_U + ((LAST_U - FIRST_U) * i) / LAST_LEAF;

/** What the student sees: 0 the closed book, 1 to 3 open spreads, 4 closed again. */
export const LAST_PAGE = 4;

export const clamp = (n) => Math.min(1, Math.max(0, n));
export const smooth = (n) => n * n * (3 - 2 * n);
export const mix = (a, b, t) => a + (b - a) * t;
const ramp = (n, from, to) => clamp((n - from) / (to - from));

/**
 * How far the cover and each leaf are turned at `page`. Five leaves riffle over
 * between two spreads. To close, they fall back in reverse, ahead of the cover.
 */
export const bookAt = (page) => {
  const open = smooth(ramp(page, 0.03, 0.88)) - smooth(ramp(page, 3.3, 3.97));
  const turns = Array.from({ length: LEAVES }, (_, i) => {
    if (i === 0) return open;
    if (i === LAST_LEAF) return 0;
    const start = i <= 5 ? 1 + (i - 1) * 0.08 : 2 + (i - 6) * 0.08;
    const back = 3 + (LAST_LEAF - 1 - i) * 0.02;
    return ramp(page, start, start + 0.64) - ramp(page, back, back + 0.42);
  });
  return { open, turns };
};

/**
 * The top leaf on the left and on the right. The ones below them are hidden in
 * the stacks, so nobody has to bend or draw them. `landed` leaves out loose sheets.
 */
export const topLeaves = (turns, landed = () => true) => {
  const right = turns.findIndex((turn, i) => i > 0 && turn === 0 && landed(i));
  const left = turns.reduce((top, turn, i) => (turn === 1 && landed(i) ? i : top), 0);
  return { left, right };
};

/** The spine is a strip hinged on the back board. It lies down as the book opens. */
export const coverHinge = (open) => {
  const spine = (open * Math.PI) / 2;
  return { x: -THICK * Math.sin(spine), z: -THICK + THICK * Math.cos(spine), angle: open * Math.PI };
};

// A page leaves the spine at this angle, then bends flat over the pages below it.
const GUTTER = 1.25;
const GUTTER_RISE = 1.1464; // the integral of sin(v) / v from 0 to GUTTER
// The outer edge of a turning page runs ahead of the spine, so the page bows.
const LEAD = 0.6;

// Columns sit closer together near the spine, where the page bends most.
const ACROSS = Array.from({ length: COLS + 1 }, (_, i) => PAGE_W * (i / COLS) ** 1.5);

/**
 * The cross-section of one leaf, written to `out` as x, z pairs. It walks along
 * the paper and adds up small straight pieces, so a page never stretches.
 */
export const leafProfile = (out, { u, turn, open, withCover = false }) => {
  const spine = (open * Math.PI) / 2;
  const climb = (1 - Math.cos(spine)) / GUTTER_RISE;
  const right = withCover ? 0 : THICK * (1 - u) * climb;
  const left = THICK * u * climb;
  const lead = withCover ? -0.05 : LEAD;
  let x = -(1 - u) * THICK * Math.sin(spine);
  let z = -THICK + (1 - u) * THICK * Math.cos(spine);
  out[0] = x;
  out[1] = z;
  for (let i = 1; i <= COLS; i += 1) {
    const step = ACROSS[i] - ACROSS[i - 1];
    const s = (ACROSS[i] + ACROSS[i - 1]) / 2;
    const k = s / PAGE_W;
    const behind = lead > 0 ? lead * (1 - k) : -lead * k;
    const eased = withCover
      ? turn - behind * Math.sin(Math.PI * turn)
      : smooth(clamp(turn * (1 + lead) - behind));
    const lying = right > 1e-4 ? GUTTER * Math.exp(-s / right) : 0;
    const turned = Math.PI - (left > 1e-4 ? GUTTER * Math.exp(-s / left) * (withCover ? turn : 1) : 0);
    const angle = mix(lying, turned, eased);
    x += Math.cos(angle) * step;
    z += Math.sin(angle) * step;
    out[2 * i] = x;
    out[2 * i + 1] = z;
  }
  return out;
};

const row = new Float32Array(2 * (COLS + 1));

/** Fills `positions` with one leaf. Its lower corner turns first, as if lifted by a finger. */
export const leafGrid = (positions, leaf) => {
  const lift = leaf.withCover ? 0 : 0.07 * Math.sin(Math.PI * leaf.turn);
  for (let r = 0; r <= ROWS; r += 1) {
    if (r === 0 || lift > 0) leafProfile(row, { ...leaf, turn: clamp(leaf.turn + lift * (1 - (2 * r) / ROWS)) });
    for (let c = 0; c <= COLS; c += 1) {
      const at = 3 * (r * (COLS + 1) + c);
      positions[at] = row[2 * c];
      positions[at + 1] = (r / ROWS - 0.5) * PAGE_H;
      positions[at + 2] = row[2 * c + 1];
    }
  }
  return positions;
};

/**
 * The opening: loose sheets drift in, rippling, and settle into the book.
 * Moves a leaf that lies at rest in `positions` to where it is at `progress`.
 */
export const driftLeaf = (positions, i, progress) => {
  if (progress >= 1) return positions;
  const settle = smooth(ramp(progress, 0.35, 1));
  const away = 1 - progress;
  // They swing down from above and in from the right, away from the text beside and below the book.
  const swirl = -0.6 + i * 0.115 + away * 1.35;
  const far = 5.6 * away ** 1.25;
  const cx = PAGE_W / 2 + far * Math.cos(swirl);
  const cy = far * 0.8 * Math.sin(swirl);
  const cz = 0.35 + 1.7 * Math.sin(Math.PI * Math.min(1, progress * 1.05));
  const roll = away * (1.7 + 0.25 * Math.sin(i * 2.1));
  const pitch = -0.9 * away * Math.cos(i * 1.3);
  const yaw = 1.25 * away * Math.sin(i * 1.7 + 0.6);
  const [sr, cr, sp, cp, sy, cy2] = [
    Math.sin(roll), Math.cos(roll), Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw),
  ];

  // The rippled cross-section of the sheet, around its own middle.
  let x = 0;
  let z = 0;
  let midX = 0;
  let midZ = 0;
  for (let c = 0; c <= COLS; c += 1) {
    if (c > 0) {
      const step = ACROSS[c] - ACROSS[c - 1];
      const angle = 0.85 * Math.sin((2.4 * ACROSS[c]) / PAGE_W - 9 * progress + i * 0.9);
      x += Math.cos(angle) * step;
      z += Math.sin(angle) * step;
    }
    row[2 * c] = x;
    row[2 * c + 1] = z;
    midX += x / (COLS + 1);
    midZ += z / (COLS + 1);
  }

  for (let p = 0; p < POINTS; p += 1) {
    const c = p % (COLS + 1);
    const lx = row[2 * c] - midX;
    const ly = positions[3 * p + 1];
    const lz = row[2 * c + 1] - midZ;
    // yaw, then pitch, then roll
    const ax = lx * cy2 + lz * sy;
    const az = -lx * sy + lz * cy2;
    const by = ly * cp - az * sp;
    const bz = ly * sp + az * cp;
    positions[3 * p] = mix(cx + ax * cr - by * sr, positions[3 * p], settle);
    positions[3 * p + 1] = mix(cy + ax * sr + by * cr, ly, settle);
    positions[3 * p + 2] = mix(cz + bz, positions[3 * p + 2], settle);
  }
  return positions;
};

/** Smooth normals for a leaf, from its neighbouring points. */
export const leafNormals = (normals, positions) => {
  const line = 3 * (COLS + 1);
  for (let r = 0; r <= ROWS; r += 1) {
    for (let c = 0; c <= COLS; c += 1) {
      const o = r * line + 3 * c;
      const e = c < COLS ? o + 3 : o;
      const w = c > 0 ? o - 3 : o;
      const n = r < ROWS ? o + line : o;
      const s = r > 0 ? o - line : o;
      const ux = positions[e] - positions[w];
      const uy = positions[e + 1] - positions[w + 1];
      const uz = positions[e + 2] - positions[w + 2];
      const vx = positions[n] - positions[s];
      const vy = positions[n + 1] - positions[s + 1];
      const vz = positions[n + 2] - positions[s + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[o] = nx / length;
      normals[o + 1] = ny / length;
      normals[o + 2] = nz / length;
    }
  }
  return normals;
};

/** A spring that always lands softly, whatever the frame rate. bounce 0 = no overshoot. */
export const createSpring = (value, speed, bounce = 0) => ({ x: value, v: 0, to: value, speed, bounce });

/** Moves the spring on by `dt` seconds. Returns false once it has come to rest. */
export const advance = (spring, dt) => {
  const { speed, bounce, to } = spring;
  const d = spring.x - to;
  if (Math.abs(d) < 4e-4 && Math.abs(spring.v) < 4e-3) {
    const rested = d === 0 && spring.v === 0;
    spring.x = to;
    spring.v = 0;
    return !rested;
  }
  if (bounce > 0) {
    const damping = 1 - bounce;
    const wave = speed * Math.sqrt(1 - damping * damping);
    const fade = Math.exp(-damping * speed * dt);
    const b = (spring.v + damping * speed * d) / wave;
    const [cos, sin] = [Math.cos(wave * dt), Math.sin(wave * dt)];
    spring.x = to + fade * (d * cos + b * sin);
    spring.v = fade * ((b * wave - damping * speed * d) * cos - (d * wave + damping * speed * b) * sin);
    return true;
  }
  const fade = Math.exp(-speed * dt);
  const push = (spring.v + speed * d) * dt;
  spring.x = to + (d + push) * fade;
  spring.v = (spring.v - speed * push) * fade;
  return true;
};
