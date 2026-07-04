// Namespaced global object to share functionality
window.agAttendance = window.agAttendance || {};

(function() {
  // Helper: parse "HH:MM" into total minutes
  function parseTime(timeStr) {
    if (!timeStr) return 0;
    const parts = timeStr.split(':');
    if (parts.length < 2) return 0;
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    if (isNaN(hours) || isNaN(minutes)) return 0;
    return hours * 60 + minutes;
  }

  // Helper: calculate duration between check-in and check-out in minutes
  function calculateDuration(checkInStr, checkOutStr) {
    if (!checkInStr || !checkOutStr) return 0;
    const inMins = parseTime(checkInStr);
    const outMins = parseTime(checkOutStr);
    if (outMins >= inMins) {
      return outMins - inMins;
    }
    return 0; // Assume no overnight shifts
  }

  // Aggregate stats based on parsed models and settings
  function calculateStats(dayModels, wfhDays, totalLeaves) {
    let workingDaysCount = 0;
    let officeDaysCount = 0;
    let wfhDaysCount = 0;
    let totalWorkingMinutes = 0;
    let arApprovedCount = 0;
    let approvalPendingCount = 0;
    let lossOfPayCount = 0;

    const wfhDaysActive = Array.isArray(wfhDays) && wfhDays.length > 0;

    for (const day of dayModels) {
      const duration = calculateDuration(day.checkIn, day.checkOut);
      const hasPunches = day.checkIn && day.checkOut;
      const isValidWorkingDay = hasPunches && duration >= 510; // 8h 30m = 510 mins

      // 1. Working Days (duration >= 8h30m)
      if (isValidWorkingDay) {
        workingDaysCount++;
        totalWorkingMinutes += duration;
      }

      // 2. Office vs WFH breakdown (requires punches)
      if (hasPunches) {
        const weekday = day.cellDate.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
        if (wfhDaysActive) {
          if (wfhDays.includes(weekday)) {
            wfhDaysCount++;
          } else {
            officeDaysCount++;
          }
        } else {
          // If no WFH days configured, treat all punch days as office days
          officeDaysCount++;
        }
      }

      // 3. Status counters
      if (day.isARApproved) arApprovedCount++;
      if (day.isApprovalPending) approvalPendingCount++;
      if (day.isLossOfPay) lossOfPayCount++;
    }

    // Average working hours (only among valid working days)
    let avgHoursStr = "0h 0m";
    if (workingDaysCount > 0) {
      const avgMinutes = Math.round(totalWorkingMinutes / workingDaysCount);
      const h = Math.floor(avgMinutes / 60);
      const m = avgMinutes % 60;
      avgHoursStr = `${h}h ${m}m`;
    }

    // Attendance %: Working Days / Possible Office Days * 100
    // Possible Office Days = Days in active month, excluding Weekly Offs, Holidays, Leaves, and Future Empty Cells
    const possibleOfficeDays = dayModels.filter(day => {
      // Exclude weekly off, holiday, leave
      if (day.isWeeklyOff || day.isHoliday || day.isLeave) {
        return false;
      }
      // Exclude future empty cells (future dates with no punch activity)
      if (day.isFuture && !day.checkIn && !day.checkOut) {
        return false;
      }
      return true;
    });

    const possibleOfficeDaysCount = possibleOfficeDays.length;
    let attendancePercentage = 0;
    if (possibleOfficeDaysCount > 0) {
      attendancePercentage = Math.round((workingDaysCount / possibleOfficeDaysCount) * 100);
    } else if (workingDaysCount > 0) {
      attendancePercentage = 100; // fallback if somehow 0 possible office days but has working days
    }

    return {
      workingDays: workingDaysCount,
      officeDays: officeDaysCount,
      wfhDays: wfhDaysActive ? wfhDaysCount : "--",
      avgWorkingHours: avgHoursStr,
      leaves: totalLeaves,
      arApproved: arApprovedCount,
      arPending: approvalPendingCount,
      lossOfPay: lossOfPayCount,
      attendancePercent: attendancePercentage
    };
  }

  // Export functions to namespace
  window.agAttendance.parseTime = parseTime;
  window.agAttendance.calculateDuration = calculateDuration;
  window.agAttendance.calculateStats = calculateStats;
})();
