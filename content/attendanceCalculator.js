// Namespaced global object to share functionality
window.agAttendance = window.agAttendance || {};

(function() {
  // A full day is 9h00m, but the organisation allows a 5 minute grace, so
  // anything from 8h55m counts as full. A day that lands in the band
  // [8h25m, 8h54m] instead spends one of a monthly allowance of 3 "half
  // hour" relaxations. The grace stacks on top of the half hour, so the
  // band's floor is 8h30m less 5m: in at 11:05, out at 19:30 is 8h25m and
  // still a valid day, having used both. WFH, Leave and AR days are exempt
  // and never spend one.
  const FULL_DAY_MINUTES = 540;        // 9h 00m
  const GRACE_MINUTES = 5;             // organisation's 5 minute relaxation
  const FULL_DAY_WITH_GRACE = FULL_DAY_MINUTES - GRACE_MINUTES;  // 535 = 8h 55m
  const SHORT_DAY_MINUTES = 510;       // 8h 30m
  const SHORT_DAY_WITH_GRACE = SHORT_DAY_MINUTES - GRACE_MINUTES;  // 505 = 8h 25m
  const RELAXATION_ALLOWANCE = 3;

  // Attendance Regularisation comes in two flavours, but the portal labels
  // both just "AR Approved" -- there is no sub-type in the calendar. So the
  // split is inferred: a no-punch AR is a WFH AR until that allowance is
  // spent, after which further no-punch ARs spill into the 7 Hr bucket.
  // A punched AR day always belongs to the 7 Hr bucket, whether or not the
  // 7 hours were actually completed.
  const WFH_AR_ALLOWANCE = 2;
  const SEVEN_HOUR_AR_ALLOWANCE = 2;
  const SEVEN_HOUR_MINUTES = 420;  // 7h 00m, strict -- no grace applies here

  // The office day ends at 19:30, so time after it is never credited: not to
  // the average, not to whether the day is valid, and not to the half-hour
  // check. In at 11:04, out at 20:30 is 8h26m and spends a half hour.
  const DAY_END_MINUTES = 19 * 60 + 30;  // 19:30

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

  // Credited duration: check-out capped at 19:30.
  function calculateCreditedDuration(checkInStr, checkOutStr) {
    if (!checkInStr || !checkOutStr) return 0;
    const inMins = parseTime(checkInStr);
    const outMins = Math.min(parseTime(checkOutStr), DAY_END_MINUTES);
    return Math.max(0, outMins - inMins);
  }

  // Aggregate stats based on parsed models and settings
  function calculateStats(dayModels, wfhDays, totalLeaves) {
    let workingDaysCount = 0;
    let officeDaysCount = 0;
    let wfhDaysCount = 0;
    let totalWorkingMinutes = 0;
    // The average runs over actually-worked office days only: AR, WFH, leave,
    // holidays and weekly offs are excluded, so a regularised or work-from-home
    // day cannot move the figure. Tracked separately from workingDaysCount,
    // which still feeds the attendance percentage.
    let avgMinutesTotal = 0;
    let avgDaysCount = 0;
    let arApprovedCount = 0;
    let approvalPendingCount = 0;
    let lossOfPayCount = 0;
    let relaxationsUsed = 0;
    let presentDays = 0;   // days present for 7h+, office or WFH alike
    let expectedDays = 0;  // working days so far this month
    let officeDaysLeft = 0;
    const officeDaysLeftCells = [];
    const officeDaysLeftList = [];
    const halfHourDays = [];   // day numbers, for display
    const halfHourCells = [];  // the <td>s, so the UI can highlight them
    const arDays = [];         // AR days in date order, for the two buckets

    // totalLeaves is the whole leave summary object, but tolerate a bare
    // number so an older caller still works.
    const leaveInfo = (totalLeaves && typeof totalLeaves === 'object')
      ? totalLeaves
      : { availed: totalLeaves || 0, balance: 0 };

    const wfhDaysActive = Array.isArray(wfhDays) && wfhDays.length > 0;

    // Which weekdays are WFH, for projecting the rest of the month. Future
    // cells carry no WFH label -- the portal only knows once the day is
    // marked -- so the pattern comes from the popup's configured days, or,
    // failing that, from the weekdays already labelled WFH this month.
    const wfhWeekdays = new Set(
      wfhDaysActive
        ? wfhDays
        : dayModels.filter(d => d.isWFH && d.cellDate).map(d => d.cellDate.getDay())
    );
    // True when the calendar labelled the days for us, so the WFH tile can
    // show a real count even if the popup has no WFH days configured.
    const hasLabels = dayModels.some(d => d.isWFH || d.isPresent);

    for (const day of dayModels) {
      const duration = calculateDuration(day.checkIn, day.checkOut);
      const creditedDuration = calculateCreditedDuration(day.checkIn, day.checkOut);
      const hasPunches = day.checkIn && day.checkOut;
      const isValidWorkingDay = hasPunches && creditedDuration >= SHORT_DAY_WITH_GRACE;

      // 1. Working Days (credited duration >= 8h25m, i.e. half hour + grace)
      if (isValidWorkingDay) {
        workingDaysCount++;
        totalWorkingMinutes += creditedDuration;
      }

      // 1a. The subset the average is built from.
      const countsTowardAverage = isValidWorkingDay &&
        !day.isWFH && !day.isARApproved && !day.isLeave &&
        !day.isHoliday && !day.isWeeklyOff;
      if (countsTowardAverage) {
        avgDaysCount++;
        avgMinutesTotal += creditedDuration;
      }

      // 1b. Half-hour relaxations. Only a day inside [8h25m, 8h54m] spends
      // one: at 8h55m the 5 minute grace makes it a full day, and below
      // 8h25m even half hour plus grace cannot cover the shortfall. Exempt days
      // (WFH, Leave, AR) never spend one whatever their duration.
      const isExempt = day.isWFH || day.isLeave || day.isARApproved;
      if (isValidWorkingDay && creditedDuration < FULL_DAY_WITH_GRACE && !isExempt) {
        relaxationsUsed++;
        halfHourDays.push(day.day);
        if (day.cellElement) halfHourCells.push(day.cellElement);
      }

      // 2. Office vs WFH breakdown (requires punches)
      // The portal labels each day itself ("Present" / "Work From Home"), so
      // prefer that over guessing from the weekday. The configured wfhDays
      // list is only a fallback for calendars that carry no label.
      if (hasPunches) {
        if (day.isWFH) {
          wfhDaysCount++;
        } else if (day.isPresent) {
          officeDaysCount++;
        } else {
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
      }

      // 2b. Collect AR days for the two allowances. Regular WFH days, leave,
      // weekly offs and holidays are never AR, whatever else they carry.
      const arEligible = !day.isWFH && !day.isLeave && !day.isWeeklyOff && !day.isHoliday;
      if (day.isARApproved && arEligible) {
        arDays.push({
          day: day.day,
          cellElement: day.cellElement,
          hasPunches: !!hasPunches,
          duration: duration,
          completedSevenHours: !!hasPunches && duration >= SEVEN_HOUR_MINUTES
        });
      }

      // 2c. Office days still to come. isFuture is "after today", i.e. from
      // tomorrow, which is the window asked for. Saturdays and Sundays are
      // dropped outright; the calendar's own weekly-off and holiday marks are
      // honoured on top, since those are known in advance.
      if (day.isFuture && day.cellDate) {
        const weekday = day.cellDate.getDay();  // 0 = Sun, 6 = Sat
        const isWeekend = weekday === 0 || weekday === 6;
        if (!isWeekend && !day.isWeeklyOff && !day.isHoliday && !wfhWeekdays.has(weekday)) {
          officeDaysLeft++;
          officeDaysLeftList.push(day.day);
          if (day.cellElement) officeDaysLeftCells.push(day.cellElement);
        }
      }

      // 2d. Attendance %  =  total present / total days
      //
      // Purely a count of days marked with the Present colour -- hours do not
      // enter into it. A WFH day renders in that same colour and counts as
      // present.
      //
      // An AR day counts in the total but never as present: it was a day you
      // were due in, just one that got regularised. Weekly offs, holidays and
      // leave are on neither side -- you were not due in at all.
      //
      // Today is excluded: it is still in progress.
      const isPast = !day.isFuture && !day.isToday;
      const isCountedDay = !day.isWeeklyOff && !day.isHoliday && !day.isLeave;
      const isPresentDay = (day.isPresent || day.isWFH) && !day.isARApproved;

      if (isPast && isCountedDay) {
        expectedDays++;
        // Guarded by isCountedDay so the numerator can never exceed the
        // denominator, whatever odd combination of labels a cell carries.
        if (isPresentDay) presentDays++;
      }

      // 3. Status counters
      if (day.isARApproved) arApprovedCount++;
      if (day.isApprovalPending) approvalPendingCount++;
      if (day.isLossOfPay) lossOfPayCount++;
    }

    // Split the AR days between the two allowances. dayModels are already in
    // date order, so "first two" is chronological.
    const noPunchAr = arDays.filter(a => !a.hasPunches);
    const punchedAr = arDays.filter(a => a.hasPunches);

    const wfhArList = noPunchAr.slice(0, WFH_AR_ALLOWANCE);
    const overflowAr = noPunchAr.slice(WFH_AR_ALLOWANCE);
    const sevenHourList = punchedAr.concat(overflowAr).sort((a, b) => a.day - b.day);

    // Average working hours, over office working days only
    let avgHoursStr = "0h 0m";
    let avgMinutes = 0;
    if (avgDaysCount > 0) {
      avgMinutes = Math.round(avgMinutesTotal / avgDaysCount);
      const h = Math.floor(avgMinutes / 60);
      const m = avgMinutes % 60;
      avgHoursStr = `${h}h ${m}m`;
    }

    let attendancePercentage = 0;
    if (expectedDays > 0) {
      attendancePercentage = Math.round((presentDays / expectedDays) * 100);
    } else if (presentDays > 0) {
      attendancePercentage = 100;  // present days but nothing expected
    }

    return {
      halfHoursRemaining: Math.max(0, RELAXATION_ALLOWANCE - relaxationsUsed),
      halfHoursUsed: relaxationsUsed,
      halfHoursAllowance: RELAXATION_ALLOWANCE,
      halfHourDays,
      halfHourCells,

      presentDays,
      expectedDays,
      officeDaysLeft,
      officeDaysLeftDays: officeDaysLeftList,
      officeDaysLeftCells,

      wfhArUsed: wfhArList.length,
      wfhArRemaining: Math.max(0, WFH_AR_ALLOWANCE - wfhArList.length),
      wfhArAllowance: WFH_AR_ALLOWANCE,
      wfhArDays: wfhArList.map(a => a.day),
      wfhArCells: wfhArList.map(a => a.cellElement).filter(Boolean),

      sevenHourArUsed: sevenHourList.length,
      sevenHourArRemaining: Math.max(0, SEVEN_HOUR_AR_ALLOWANCE - sevenHourList.length),
      sevenHourArAllowance: SEVEN_HOUR_AR_ALLOWANCE,
      sevenHourArDays: sevenHourList.map(a => a.day),
      sevenHourArCells: sevenHourList.map(a => a.cellElement).filter(Boolean),
      // Punched AR days that did not reach a strict 7h. Does not affect the
      // count -- surfaced so the tooltip can say so.
      sevenHourArIncomplete: sevenHourList.filter(a => a.hasPunches && !a.completedSevenHours).map(a => a.day),
      // No-punch ARs that spilled over from the WFH bucket.
      sevenHourArOverflow: overflowAr.map(a => a.day),
      workingDays: workingDaysCount,
      officeDays: officeDaysCount,
      wfhDays: (wfhDaysActive || hasLabels) ? wfhDaysCount : "--",
      avgWorkingHours: avgHoursStr,
      avgWorkingMinutes: avgMinutes,
      avgWorkingDays: avgDaysCount,
      leaveBalance: leaveInfo.balance || 0,
      leaveAvailed: leaveInfo.availed || 0,
      leaves: leaveInfo.availed || 0,
      arApproved: arApprovedCount,
      arPending: approvalPendingCount,
      lossOfPay: lossOfPayCount,
      attendancePercent: attendancePercentage
    };
  }

  // Export functions to namespace
  window.agAttendance.parseTime = parseTime;
  window.agAttendance.calculateDuration = calculateDuration;
  window.agAttendance.calculateCreditedDuration = calculateCreditedDuration;
  window.agAttendance.calculateStats = calculateStats;
})();
