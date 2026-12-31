import { dueDateChoices, startOfDay } from "./time";

/** Each choice as the local calendar day it lands on, at local midnight. */
const days = (now: Date) =>
  Object.fromEntries(
    dueDateChoices(now.getTime()).map(({ title, time }) => {
      const date = new Date(time);
      expect(time).toBe(startOfDay(time));
      return [title, `${date.getMonth() + 1}/${date.getDate()}`];
    }),
  );

test("Today, Tomorrow and In a week count from today's local midnight", () => {
  // Wednesday 18 Nov 2026, late in the day.
  expect(days(new Date(2026, 10, 18, 23, 59))).toEqual({ Today: "11/18", Tomorrow: "11/19", "Next Monday": "11/23", "In a week": "11/25" });
  // Across a month and a year end.
  expect(days(new Date(2026, 11, 31, 9))).toMatchObject({ Today: "12/31", Tomorrow: "1/1", "In a week": "1/7" });
});

test("Next Monday is the first Monday strictly after today", () => {
  expect(days(new Date(2026, 10, 15, 10))["Next Monday"]).toBe("11/16"); // Sunday: tomorrow
  expect(days(new Date(2026, 10, 16, 10))["Next Monday"]).toBe("11/23"); // Monday: a week ahead, not today
  expect(days(new Date(2026, 10, 21, 10))["Next Monday"]).toBe("11/23"); // Saturday: in two days
});

test("startOfDay is the day's local midnight", () => {
  const midnight = new Date(2026, 10, 18).getTime();
  expect(startOfDay(new Date(2026, 10, 18, 17, 45, 12).getTime())).toBe(midnight);
  expect(startOfDay(midnight)).toBe(midnight);
});
