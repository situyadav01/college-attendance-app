import {
  assertAttendanceDateRules,
  computeRecordCounts,
  daysBetweenIso,
} from "../modules/attendance/attendance.service";

describe("Phase 4 — Attendance Integrity Rules", () => {
  it("blocks marking attendance for future dates", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-30",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: false,
        semesterClosed: false,
      })
    ).toThrow(/future dates/i);
  });

  it("blocks marking attendance on college holidays", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-25",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: true,
        semesterClosed: false,
      })
    ).toThrow(/holiday/i);
  });

  it("blocks marking attendance in a closed academic session/semester", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-26",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: false,
        semesterClosed: true,
      })
    ).toThrow(/closed/i);
  });

  it("enforces configurable edit window (default 3 days)", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-23",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: false,
        semesterClosed: false,
      })
    ).not.toThrow();

    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-22",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: false,
        semesterClosed: false,
      })
    ).toThrow(/edit window/i);
  });

  it("allows college_admin override past edit window when explicitly permitted", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-10",
        todayIso: "2026-12-26",
        editWindowDays: 3,
        isHoliday: false,
        semesterClosed: false,
        allowBypassWindow: true,
      })
    ).not.toThrow();
  });

  it("computes days between ISO dates and record counts accurately", () => {
    expect(daysBetweenIso("2026-12-20", "2026-12-26")).toBe(6);
    expect(
      computeRecordCounts([
        { studentId: "1", status: "present" },
        { studentId: "2", status: "present" },
        { studentId: "3", status: "absent" },
        { studentId: "4", status: "leave" },
      ])
    ).toEqual({ present: 2, absent: 1, leave: 1, total: 4 });
  });
});
