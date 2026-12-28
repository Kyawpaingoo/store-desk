import { describe, expect, test } from "vitest";
import { firstDayOfWindow, localDays, salesWindow } from "./sales-window";

const windowAt = (now: string, timeZone: string) => {
  const { from, to, ...days } = salesWindow(new Date(now), timeZone);
  return { from: from.toISOString(), to: to.toISOString(), ...days };
};

describe("the sales window", () => {
  test("covers the 28 complete days before today", () => {
    expect(windowAt("2026-12-28T20:23:00Z", "Asia/Bangkok")).toEqual({
      from: "2026-11-30T17:00:00.000Z",
      to: "2026-12-28T17:00:00.000Z",
      firstDay: "2026-12-01",
      lastDay: "2026-12-28",
    });
  });

  test("changes at midnight in the store, not in UTC", () => {
    expect(windowAt("2026-12-28T16:59:59.999Z", "Asia/Bangkok").lastDay).toBe("2026-12-27");
    expect(windowAt("2026-12-28T17:00:00Z", "Asia/Bangkok").lastDay).toBe("2026-12-28");
  });

  test.each([
    ["the clock goes forward", "2026-03-20T12:00:00Z", "2026-02-20T05:00:00.000Z", "2026-03-20T04:00:00.000Z", 671],
    ["the clock goes back", "2026-11-10T12:00:00Z", "2026-10-13T04:00:00.000Z", "2026-11-10T05:00:00.000Z", 673],
  ])("%s in New York", (_name, now, from, to, hours) => {
    const window = windowAt(now, "America/New_York");
    expect(window).toMatchObject({ from, to });
    expect((Date.parse(to) - Date.parse(from)) / 3_600_000).toBe(hours);
  });

  test("a day without a midnight starts at 01:00", () => {
    // Cairo went from 00:00 to 01:00 on 26 April 2024.
    expect(windowAt("2024-04-26T12:00:00Z", "Africa/Cairo").to).toBe(
      "2024-04-25T22:00:00.000Z",
    );
    expect(localDays("Africa/Cairo")(new Date("2024-04-25T21:59:59.999Z"))).toBe("2024-04-25");
  });

  test.each([
    ["Pacific/Kiritimati", "2026-12-27T10:00:00.000Z"],
    ["Etc/GMT+12", "2026-12-28T12:00:00.000Z"],
    ["Asia/Kathmandu", "2026-12-27T18:15:00.000Z"],
  ])("%s", (timeZone, to) => {
    const now = new Date(Date.parse(to) + 1).toISOString();
    expect(windowAt(now, timeZone)).toMatchObject({ to, lastDay: "2026-12-27" });
  });
});

test("the first day follows from the last one", () => {
  expect(firstDayOfWindow("2026-12-28")).toBe("2026-12-01");
});
