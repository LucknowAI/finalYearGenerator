/**
 * The cloth the book lies on, as a grid of heights. A push sets off a wave that
 * rolls away and dies out, as when a hand brushes over a tablecloth. Plain
 * numbers, no WebGL, so it can be tested.
 */
export const CELL = 0.1; // distance between two points of the grid
const SPEED = 2.3; // how fast a wave travels
const PULL = 7; // how strongly the cloth goes back to lying flat
const DAMPING = 2.6;
const LONGEST_STEP = 0.02; // seconds; a longer one would make the grid unstable
const FLAT = 1.5e-3; // lower than anyone can see

// Where the lamp is: up and to the left, the same as the key light in bookScene.js.
const LAMP_X = 0.36;
const LAMP_Y = 0.46;

export const createWaves = (width, height) => {
  const cols = Math.round(width / CELL) + 1;
  const rows = Math.round(height / CELL) + 1;
  const heights = new Float32Array(cols * rows);
  const speeds = new Float32Array(cols * rows);
  const spread = (SPEED / CELL) ** 2;
  let awake = false;

  const move = (dt) => {
    const fade = Math.exp(-DAMPING * dt);
    let most = 0;
    // the rim is pinned down, so the loops leave it out
    for (let r = 1; r < rows - 1; r += 1) {
      for (let i = r * cols + 1; i < (r + 1) * cols - 1; i += 1) {
        const bend = heights[i - 1] + heights[i + 1] + heights[i - cols] + heights[i + cols] - 4 * heights[i];
        speeds[i] = (speeds[i] + (spread * bend - PULL * heights[i]) * dt) * fade;
      }
    }
    for (let i = 0; i < heights.length; i += 1) {
      heights[i] += speeds[i] * dt;
      most = Math.max(most, Math.abs(heights[i]), Math.abs(speeds[i]) / 8);
    }
    return most;
  };

  return {
    cols,
    rows,
    heights,

    /** Pushes the cloth around (x, y), measured from its middle. y points up. */
    push: (x, y, force, radius = 0.45) => {
      const [c, r, reach] = [(x + width / 2) / CELL, (height / 2 - y) / CELL, radius / CELL];
      const [left, right] = [Math.max(1, Math.ceil(c - 2.5 * reach)), Math.min(cols - 2, Math.floor(c + 2.5 * reach))];
      const [top, bottom] = [Math.max(1, Math.ceil(r - 2.5 * reach)), Math.min(rows - 2, Math.floor(r + 2.5 * reach))];
      for (let j = top; j <= bottom; j += 1) {
        for (let i = left; i <= right; i += 1) {
          speeds[j * cols + i] += force * Math.exp(-((i - c) ** 2 + (j - r) ** 2) / (reach * reach));
        }
      }
      if (left <= right && top <= bottom) awake = true;
    },

    /** Moves on by `dt` seconds. Returns false while the cloth lies flat. */
    step: (dt) => {
      if (!awake) return false;
      const steps = Math.ceil(dt / LONGEST_STEP);
      let most = Infinity;
      for (let n = 0; n < steps; n += 1) most = move(dt / steps);
      if (most < FLAT) {
        heights.fill(0);
        speeds.fill(0);
        awake = false;
      }
      return true;
    },

    /** Writes height and light for every point. Light is above 0 on a slope that faces the lamp. */
    fold: (out) => {
      for (let r = 1; r < rows - 1; r += 1) {
        for (let i = r * cols + 1; i < (r + 1) * cols - 1; i += 1) {
          const across = (heights[i + 1] - heights[i - 1]) / (2 * CELL);
          const up = (heights[i - cols] - heights[i + cols]) / (2 * CELL);
          const lean = LAMP_X * across - LAMP_Y * up;
          out[2 * i] = heights[i];
          out[2 * i + 1] = lean / (1 + 3 * Math.abs(lean));
        }
      }
      return out;
    },
  };
};
