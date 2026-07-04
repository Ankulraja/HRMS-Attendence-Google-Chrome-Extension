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

  // Helper to extract the day number from a cell
  function extractDayNumber(cell) {
    const anchor = cell.querySelector('a');
    if (anchor) {
      const text = anchor.textContent.trim();
      if (/^\d+$/.test(text)) {
        return parseInt(text, 10);
      }
    }

    const span = cell.querySelector('span');
    if (span) {
      const text = span.textContent.trim();
      if (/^\d+$/.test(text)) {
        return parseInt(text, 10);
      }
    }

    for (const node of cell.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        if (/^\d+$/.test(text)) {
          return parseInt(text, 10);
        }
      }
    }

    const cellText = cell.textContent.trim();
    const match = cellText.match(/^\d+/);
    if (match) {
      return parseInt(match[0], 10);
    }

    return null;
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
  function findLeaveSummaryTable() {
    const tables = document.querySelectorAll("table");
    for (const table of tables) {
      const text = table.textContent.toLowerCase();
      if (text.includes("leave type") && text.includes("availed")) {
        return table;
      }
    }
    return null;
  }

  function parseLeaveCount() {
    const leaveTable = findLeaveSummaryTable();
    if (!leaveTable) return 0;
    
    const rows = leaveTable.querySelectorAll("tr");
    if (rows.length <= 1) return 0;
    
    const headerCells = rows[0].querySelectorAll("th, td");
    let leaveTypeColIndex = -1;
    let availedColIndex = -1;
    
    for (let i = 0; i < headerCells.length; i++) {
      const cellText = headerCells[i].textContent.trim().toLowerCase();
      if (cellText.includes("leave type") || cellText.includes("leave name") || cellText.includes("category")) {
        leaveTypeColIndex = i;
      }
      if (cellText.includes("availed")) {
        availedColIndex = i;
      }
    }
    
    if (leaveTypeColIndex === -1) leaveTypeColIndex = 0;
    if (availedColIndex === -1) availedColIndex = 2;
    
    let totalLeaves = 0;
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r].querySelectorAll("td");
      if (cells.length > Math.max(leaveTypeColIndex, availedColIndex)) {
        const availedText = cells[availedColIndex].textContent.trim();
        const availedVal = parseFloat(availedText);
        if (!isNaN(availedVal) && availedVal > 0) {
          totalLeaves += availedVal;
        }
      }
    }
    
    return totalLeaves;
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
      
      const times = cell.textContent.match(/\b\d{2}:\d{2}\b/g) || [];
      const checkIn = times.length >= 1 ? times[0] : null;
      const checkOut = times.length >= 2 ? times[1] : null;
      
      let durationMinutes = 0;
      if (checkIn && checkOut) {
        const inMins = parseTime(checkIn);
        const outMins = parseTime(checkOut);
        if (outMins >= inMins) {
          durationMinutes = outMins - inMins;
        }
      }

      const isWeeklyOff = text.includes("weekly off") || text.includes("w-off");
      const isHoliday = text.includes("holiday");
      const isLeave = text.includes("leave") || text.includes("lve");
      
      let isARApproved = text.includes("ar approved");
      let isApprovalPending = text.includes("approval pending") || text.includes("ar pending");
      let isLossOfPay = text.includes("loss of pay") || text.includes("lop");

      const inlineBg = cell.style.backgroundColor;
      const computedBg = window.getComputedStyle(cell).backgroundColor;
      const colorClassified = classifyColor(inlineBg) || classifyColor(computedBg);
      
      if (colorClassified === "green") isARApproved = true;
      if (colorClassified === "yellow") isApprovalPending = true;
      if (colorClassified === "red") isLossOfPay = true;

      const cellDate = new Date(year, month, day);
      const now = new Date();
      const istString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      const todayIST = new Date(istString);
      const todayStart = new Date(todayIST.getFullYear(), todayIST.getMonth(), todayIST.getDate());
      const isFuture = cellDate > todayStart;

      return {
        day,
        checkIn,
        checkOut,
        durationMinutes,
        isWeeklyOff,
        isHoliday,
        isLeave,
        isARApproved,
        isApprovalPending,
        isLossOfPay,
        isFuture,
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
  window.agAttendance.extractDayNumber = extractDayNumber;
})();
