import { end, frameAt, hold, type Landing, markWidth } from "./splash-timeline";

const landing: Landing = { sun: { x: 364, y: 80, r: 22 }, mark: { x: 42, y: 80, width: 23 }, edge: 256, keepsClouds: false };
const phone = { width: 402, height: 874, landing };

test.each([true, false])("starts as the phone's own splash and ends on the page (dark: %s)", (isDark) => {
  const first = frameAt(0, 0, { ...phone, isDark });
  // The native splash: a flat colour with the cloud in the middle.
  expect(first.field).toBe(1);
  expect(first.opacity).toBe(1);
  expect(first.mark).toEqual({ x: 201, y: 437, scale: markWidth / 141 });
  expect(first.hops).toEqual([1, 1, 1]);
  expect(first.edge).toBeGreaterThan(phone.height);

  const last = frameAt(end, end, { ...phone, isDark });
  expect(last.sun.x).toBeCloseTo(364);
  expect(last.sun.y).toBeCloseTo(80);
  expect(last.sun.r).toBeCloseTo(22);
  expect(last.mark.x).toBeCloseTo(42);
  expect(last.edge).toBeCloseTo(256);
  expect(last.opacity).toBe(0);
});

test("by day the field is the sun: it covers the page until it starts to shrink", () => {
  const { sun, field } = frameAt(0.56, 0.56, { ...phone, isDark: false });
  expect(field).toBe(0);
  expect(sun.r).toBeGreaterThan(Math.hypot(201, 437));
});

test("while it waits only the clouds move", () => {
  const at = (clock: number) => frameAt(hold, clock, { ...phone, isDark: false });
  const { front: a, back: b, ...rest } = at(hold);
  const { front: c, back: d, ...later } = at(9);
  expect(later).toEqual(rest);
  expect(c.x).toBeGreaterThan(a.x);
  expect(d.x).toBeLessThan(b.x);
});
