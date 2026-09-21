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

  // Turn a cell's text into a day-of-month number, or null.
  //
  // The calendar prints the day number and the punch times as one unbroken
  // run of text: day 1 with punches 17:23/17:26 reaches us as "117:2317:26",
  // so reading the leading digits gives 117. Strip the HH:MM tokens first --
  // their colon anchors them unambiguously wherever they sit -- then take the
  // leading 1-2 digit number, and only trust it if it is a real day.
  function toDayNumber(text) {
    if (!text) return null;
    const stripped = text.replace(/\d{1,2}:\d{2}/g, ' ').trim();
    const match = stripped.match(/^(\d{1,2})(?!\d)/);
    if (!match) return null;
    const day = parseInt(match[1], 10);
    return day >= 1 && day <= 31 ? day : null;
  }

  // Helper to extract the day number from a cell
  function extractDayNumber(cell) {
    // The portal puts the day number in its own element:
    //   <div class="Date" id="dvDate7">7</div>
    const dateEl = cell.querySelector('.Date, [id^="dvDate"]');
    if (dateEl) {
      const day = toDayNumber(dateEl.textContent.trim());
      if (day !== null) return day;
    }

    const anchor = cell.querySelector('a');
    if (anchor) {
      const day = toDayNumber(anchor.textContent.trim());
      if (day !== null) return day;
    }

    const span = cell.querySelector('span');
    if (span) {
      const day = toDayNumber(span.textContent.trim());
      if (day !== null) return day;
    }

    for (const node of cell.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const day = toDayNumber(node.textContent.trim());
        if (day !== null) return day;
      }
    }

    return toDayNumber(cell.textContent.trim());
  }

  // Helper to classify colors into green, yellow, red or other
  function classifyColor(colorStr) {
    if (!colorStr) return null;
    const color = colorStr.toLowerCase().trim();
    
    if (color.includes("rgb")) {
      const matches = color.match(/\d+/g);
      if (matches && matches.length >= 3) {
        const r = parseInt(matches[0], 10);
        const g = parseInt(matches[1], 10);
        const b = parseInt(matches[2], 10);
        
        if (g > 100 && g > r * 1.15 && g > b * 1.15) return "green";
        if (r > 150 && g > 120 && b < 100) return "yellow";
        if (r > 120 && r > g * 1.5 && r > b * 1.5) return "red";
      }
    } else if (color.startsWith("#")) {
      let hex = color.slice(1);
      if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
      }
      if (hex.length === 6) {
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        
        if (g > 100 && g > r * 1.15 && g > b * 1.15) return "green";
        if (r > 150 && g > 120 && b < 100) return "yellow";
        if (r > 120 && r > g * 1.5 && r > b * 1.5) return "red";
      }
    }
    
    if (color.includes("green") || color === "#22c55e" || color === "#16a34a" || color === "#86efac") return "green";
    if (color.includes("yellow") || color.includes("orange") || color === "#eab308" || color === "#facc15") return "yellow";
    if (color.includes("red") || color === "#ef4444" || color === "#dc2626" || color === "#fca5a5") return "red";
    
    return null;
  }

  // Find the ASP.NET calendar table inside the scoped container
  function findCalendarTable(calendarRoot) {
    if (!calendarRoot) return null;
    const selectors = [
      "table[id*='Calendar']",
      "table.Calendar",
      "table[id*='cal']",
      ".Calendar table",
      "table"
    ];
    
    for (const selector of selectors) {
      const tables = calendarRoot.querySelectorAll(selector);
      for (const table of tables) {
        const cellCount = table.querySelectorAll("td").length;
        const rowCount = table.querySelectorAll("tr").length;
        if (rowCount >= 3 && cellCount >= 21) {
          return table;
        }
      }
    }
    
    // Fallback if calendarRoot is the table or behaves as table
    const rootCells = calendarRoot.querySelectorAll("td").length;
    const rootRows = calendarRoot.querySelectorAll("tr").length;
    if (rootRows >= 3 && rootCells >= 21) {
      return calendarRoot.querySelector("table") || calendarRoot;
    }
    return null;
  }

  // Extract currently viewed Month and Year from calendarRoot and selects
  function getCalendarMonthAndYear(calendarRoot) {
    let month = null; // 0-11
    let year = null;
    
    const monthSelect = document.querySelector("select[id*='Month'], select[id*='ddlMonth'], select[id*='month']");
    const yearSelect = document.querySelector("select[id*='Year'], select[id*='ddlYear'], select[id*='year']");
    
    if (monthSelect && yearSelect) {
      const mVal = monthSelect.value;
      const yVal = yearSelect.value;
      
      if (mVal && /^\d+$/.test(mVal)) {
        month = parseInt(mVal, 10) - 1;
      } else {
        const selectedText = monthSelect.options[monthSelect.selectedIndex]?.text || "";
        const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
        const index = monthNames.findIndex(name => selectedText.toLowerCase().includes(name));
        if (index !== -1) month = index;
      }
      
      if (yVal && /^\d{4}$/.test(yVal)) {
        year = parseInt(yVal, 10);
      }
    }
    
    if ((month === null || year === null) && calendarRoot) {
      const calendarHeader = calendarRoot.querySelector(".Calendar td[align='center'], table[id*='Calendar'] td[colspan='5'], table[id*='Calendar'] .title, td[align='center']");
      const headerText = calendarHeader ? calendarHeader.textContent.trim() : "";
      const match = headerText.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s*,?\s*-?\s*(\d{4})/i);
      if (match) {
        const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
        month = monthNames.indexOf(match[1].toLowerCase());
        year = parseInt(match[2], 10);
      }
    }
    
    if (month === null || year === null) {
      const now = new Date();
      month = now.getMonth();
      year = now.getFullYear();
    }
    
    return { month, year };
  }

  // Parse the leave summary table
  // Find the Leave Summary table.
  //
  // Detection is on "availed" plus "leave": the earlier test also demanded the
  // literal phrase "leave type", which the portal's own table never contains
  // (its header reads TYPE | Leave | Paternity Leave), so the table was never
  // found and the tile silently reported 0.
  //
  // ASP.NET nests tables, so an outer wrapper matches the text test too.
  // Prefer the innermost candidate: fewest nested tables, then fewest cells.
  function findLeaveSummaryTable() {
    const candidates = [];
    for (const table of document.querySelectorAll("table")) {
      const text = table.textContent.toLowerCase();
      if (text.includes("availed") && text.includes("leave")) {
        candidates.push(table);
      }
    }
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      const nested = a.querySelectorAll("table").length - b.querySelectorAll("table").length;
      if (nested !== 0) return nested;
      return a.querySelectorAll("td, th").length - b.querySelectorAll("td, th").length;
    });
    return candidates[0];
  }

  // "0.50", "1.75", "-" -> a number, with anything non-numeric reading as 0.
  function cellNumber(cell) {
    const value = parseFloat((cell.textContent || "").replace(/[^0-9.\-]/g, ""));
    return isNaN(value) ? 0 : value;
  }

  // Read one field out of the Leave Summary, summed across every leave type.
  // Two layouts are handled, because the portal uses the first and the second
  // is the shape the original code assumed:
  //
  //   A (transposed)  TYPE | Leave | Paternity Leave     <- types are columns
  //                   Balance | 2.25 | 0.00              <- read this row
  //
  //   B (columnar)    Leave Type | Availed | Balance      <- types are rows
  //                   Casual     | 2       | 3            <- read this column
  function readLeaveField(fieldName, table) {
    const leaveTable = table || findLeaveSummaryTable();
    if (!leaveTable) return 0;

    const rows = Array.from(leaveTable.querySelectorAll("tr"));
    if (rows.length === 0) return 0;
    const target = fieldName.toLowerCase();

    // Layout A: a row with this label; sum every cell to its right.
    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll("th, td"));
      if (cells.length < 2) continue;
      if (cells[0].textContent.trim().toLowerCase().startsWith(target)) {
        return cells.slice(1).reduce((total, cell) => total + cellNumber(cell), 0);
      }
    }

    // Layout B: a column with this header; sum it down the rows.
    const headerCells = Array.from(rows[0].querySelectorAll("th, td"));
    let column = -1;
    headerCells.forEach((cell, i) => {
      if (cell.textContent.trim().toLowerCase().includes(target)) column = i;
    });

    if (column !== -1) {
      let total = 0;
      for (let r = 1; r < rows.length; r++) {
        const cells = Array.from(rows[r].querySelectorAll("td"));
        if (cells.length > column) total += cellNumber(cells[column]);
      }
      return total;
    }

    return 0;
  }

  // The whole leave account in one pass over the table.
  function parseLeaveSummary() {
    const table = findLeaveSummaryTable();
    if (!table) return { opening: 0, credit: 0, availed: 0, balance: 0 };
    return {
      opening: readLeaveField("opening", table),
      credit: readLeaveField("credit", table),
      availed: readLeaveField("availed", table),
      balance: readLeaveField("balance", table)
    };
  }

  // Kept for callers that only want the availed figure.
  function parseLeaveCount() {
    return readLeaveField("availed");
  }

  // Parse calendar cells inside calendarRoot and build day models
  function parseCalendarDays(calendarRoot) {
    const calendarTable = findCalendarTable(calendarRoot);
    if (!calendarTable) {
      console.warn("HRMS Analytics: Calendar table not found inside #myCalendar.");
      return [];
    }

    const { month, year } = getCalendarMonthAndYear(calendarRoot);

    const cells = calendarTable.querySelectorAll("td");
    const rawDaysList = [];

    for (const cell of cells) {
      const dayNum = extractDayNumber(cell);
      if (dayNum !== null) {
        rawDaysList.push({ cell, dayNum });
      }
    }

    const activeMonthDays = [];
    let state = "PREV_MONTH";
    let lastDayNum = 0;

    for (const item of rawDaysList) {
      const currentDay = item.dayNum;
      
      if (state === "PREV_MONTH") {
        if (currentDay === 1) {
          state = "CURRENT_MONTH";
          activeMonthDays.push(item);
          lastDayNum = 1;
        }
      } else if (state === "CURRENT_MONTH") {
        if (currentDay < lastDayNum) {
          state = "NEXT_MONTH";
        } else {
          activeMonthDays.push(item);
          lastDayNum = currentDay;
        }
      }
    }

    if (activeMonthDays.length === 0 && rawDaysList.length > 0) {
      state = "CURRENT_MONTH";
      lastDayNum = 0;
      for (const item of rawDaysList) {
        const currentDay = item.dayNum;
        if (currentDay < lastDayNum) {
          break;
        }
        activeMonthDays.push(item);
        lastDayNum = currentDay;
      }
    }

    const dayModels = activeMonthDays.map(item => {
      const cell = item.cell;
      const day = item.dayNum;
      const text = cell.textContent.toLowerCase();

      // Punches live in their own elements:
      //   <div class="firstHalf">10:19</div><div class="secondHalf">19:14</div>
      // Read them from there. Scraping the cell's text cannot work: the day
      // number and both times concatenate into one digit run ("710:1919:14"),
      // which leaves \b with no boundary to anchor to and matches nothing.
      const TIME = /\d{1,2}:\d{2}/;
      const timeIn = (el) => {
        if (!el) return null;
        const m = el.textContent.match(TIME);
        return m ? m[0] : null;
      };

      const firstHalfEl = cell.querySelector('.firstHalf');
      const secondHalfEl = cell.querySelector('.secondHalf');

      let checkIn = null;
      let checkOut = null;
      if (firstHalfEl || secondHalfEl) {
        const punches = [timeIn(firstHalfEl), timeIn(secondHalfEl)].filter(Boolean);
        checkIn = punches[0] || null;
        checkOut = punches[1] || null;
      } else {
        // Fallback for any cell shape without the half divs. No \b here.
        const times = cell.textContent.match(/\d{1,2}:\d{2}/g) || [];
        checkIn = times[0] || null;
        checkOut = times[1] || null;
      }
      
      let durationMinutes = 0;
      if (checkIn && checkOut) {
        const inMins = parseTime(checkIn);
        const outMins = parseTime(checkOut);
        if (outMins >= inMins) {
          durationMinutes = outMins - inMins;
        }
      }

      // The status is stated outright in a title attribute on the inner div
      // ("Present", "Work From Home", "AR Approved", "Weekly Off"), so trust
      // that over inferring it from the cell's pastel background.
      const titledEl = cell.querySelector('[title]');
      const title = titledEl ? (titledEl.getAttribute('title') || '').trim().toLowerCase() : '';
      const says = (needle) => title.includes(needle) || text.includes(needle);

      const isWeeklyOff = says("weekly off") || says("w-off");
      const isHoliday = says("holiday");
      const isLeave = says("leave") || says("lve");
      const isWFH = says("work from home") || says("wfh");
      const isPresent = title === "present";

      let isARApproved = says("ar approved") || title.includes("approved");
      let isApprovalPending = says("approval pending") || says("ar pending") || title.includes("pending");
      let isLossOfPay = says("loss of pay") || says("lop");

      // Colour is now only a backstop for cells that carry no title.
      if (!title) {
        const inlineBg = cell.style.backgroundColor;
        const computedBg = window.getComputedStyle(cell).backgroundColor;
        const colorClassified = classifyColor(inlineBg) || classifyColor(computedBg);

        if (colorClassified === "green") isARApproved = true;
        if (colorClassified === "yellow") isApprovalPending = true;
        if (colorClassified === "red") isLossOfPay = true;
      }

      const cellDate = new Date(year, month, day);
      const now = new Date();
      const istString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      const todayIST = new Date(istString);
      const todayStart = new Date(todayIST.getFullYear(), todayIST.getMonth(), todayIST.getDate());
      const isFuture = cellDate > todayStart;
      const isToday = cellDate.getTime() === todayStart.getTime();

      return {
        day,
        checkIn,
        checkOut,
        durationMinutes,
        isWeeklyOff,
        isHoliday,
        isLeave,
        isWFH,
        isPresent,
        isARApproved,
        isApprovalPending,
        isLossOfPay,
        isFuture,
        isToday,
        cellDate,
        cellElement: cell
      };
    });

    return dayModels;
  }

  // Export parser functions onto namespaces
  window.agAttendance.findCalendarTable = findCalendarTable;
  window.agAttendance.getCalendarMonthAndYear = getCalendarMonthAndYear;
  window.agAttendance.parseCalendarDays = parseCalendarDays;
  window.agAttendance.parseLeaveCount = parseLeaveCount;
  window.agAttendance.parseLeaveSummary = parseLeaveSummary;
  window.agAttendance.findLeaveSummaryTable = findLeaveSummaryTable;
  window.agAttendance.extractDayNumber = extractDayNumber;
  window.agAttendance.toDayNumber = toDayNumber;
})();
