import { bookAt, COLS, createSpring, advance, LAST_PAGE, leafProfile, LEAVES, PAGE_W, topLeaves } from "./bookShape";
import { createWaves } from "./clothWaves";

const lengthOf = (line) => {
  let sum = 0;
  for (let c = 1; c <= COLS; c += 1) sum += Math.hypot(line[2 * c] - line[2 * c - 2], line[2 * c + 1] - line[2 * c - 1]);
  return sum;
};

test("the book is closed at both ends of the story and open in between", () => {
  expect(bookAt(0).open).toBe(0);
  expect(bookAt(LAST_PAGE).open).toBeCloseTo(0);
  [1, 2, 3].forEach((page) => {
    const { open, turns } = bookAt(page);
    expect(open).toBeCloseTo(1);
    expect(turns).toHaveLength(LEAVES);
    // no page is left standing in the air
    turns.slice(1).forEach((turn) => expect([0, 1]).toContain(turn));
  });
});

test("paper bends but never stretches", () => {
  [0, 0.3, 0.5, 0.8, 1].forEach((turn) => {
    const line = leafProfile(new Float32Array(2 * (COLS + 1)), { u: 0.4, turn, open: 1 });
    expect(Array.from(line).every(Number.isFinite)).toBe(true);
    expect(lengthOf(line)).toBeCloseTo(PAGE_W, 1);
  });
});

test("finds the top page on each side", () => {
  expect(topLeaves([1, 1, 1, 0.4, 0, 0])).toEqual({ left: 2, right: 4 });
});

test("a spring settles on its target", () => {
  const spring = createSpring(0, 5);
  spring.to = 1;
  for (let i = 0; i < 300; i += 1) advance(spring, 1 / 60);
  expect(spring.x).toBeCloseTo(1, 3);
  expect(advance(spring, 1 / 60)).toBe(false);
});

test("a push on the cloth dies out, even with slow frames", () => {
  const waves = createWaves(6, 4);
  waves.push(0, 0, -1, 0.5);
  expect(waves.step(0.1)).toBe(true);
  let moving = true;
  for (let i = 0; i < 100 && moving; i += 1) moving = waves.step(0.1);
  expect(moving).toBe(false);
});
