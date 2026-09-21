// Namespaced global object to share functionality
window.agAttendance = window.agAttendance || {};

(function() {
  let parentObserver = null;
  let calendarObserver = null;
  let running = false;

  // Helper to find the Leave Summary container
  function findLeaveContainer() {
    const el = document.querySelector("table[id*='Leave'], div[id*='Leave'], table[id*='gvLeave'], table[id*='GridLeave']");
    if (el) return el;
    
    // Fallback search
    const tablesAndDivs = document.querySelectorAll("div, table");
    for (const item of tablesAndDivs) {
      const text = item.textContent.toLowerCase();
      if (text.includes("leave summary") || (text.includes("leave type") && text.includes("availed"))) {
        return item;
      }
    }
    return null;
  }

  // Wait for Leave Summary to finish loading (Step 7)
  //
  // Only wait when there is something to wait for. findLeaveContainer() is
  // deliberately loose -- it matches any element with "Leave" in its id, which
  // on the calendar page hits a nav item that never loads a table. The thing
  // parseLeaveCount() actually reads is the strict "leave type"+"availed"
  // table, so key the decision off that and off a visible loading state.
  function waitForLeaveSummary(callback) {
    if (window.agAttendance.findLeaveSummaryTable()) {
      // Already rendered, nothing to wait for.
      callback();
      return;
    }

    const target = findLeaveContainer();
    const isLoading = target && target.textContent.includes("Loading...");

    if (!isLoading) {
      // No leave summary on this page. Normal on the calendar screen, so this
      // is a log, not a warning -- it used to badge the extensions page.
      console.log("HRMS Attendance Analytics: No leave summary on this page. Leaves will count as 0.");
      callback();
      return;
    }

    let settled = false;
    const finish = (reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      leaveObserver.disconnect();
      if (reason) console.log("HRMS Attendance Analytics: " + reason);
      callback();
    };

    // Safety timeout of 3 seconds to avoid blocking main dashboard render
    const timeoutId = setTimeout(() => {
      finish("Leave summary still loading after 3s. Proceeding without it.");
    }, 3000);

    const leaveObserver = new MutationObserver(() => {
      if (window.agAttendance.findLeaveSummaryTable()) {
        finish(null);
      }
    });

    leaveObserver.observe(target, { childList: true, subtree: true });
  }

  // Main lifecycle logic
  async function startAnalyticsWorkflow() {
    const pathname = window.location.pathname.toLowerCase();
    const isCalendarPage = pathname.includes("attendancecalendarim.aspx");
    
    if (!isCalendarPage) {
      return;
    }

    if (running) return;
    running = true;

    // STEP 1 - Wait for render (5000ms delay)
    console.log("HRMS Attendance Analytics: Calendar page detected. Waiting 5000ms for stability...");
    await new Promise(resolve => setTimeout(resolve, 5000));

    const calendarRoot = document.querySelector("#myCalendar");
    if (!calendarRoot) {
      console.warn("HRMS Attendance Analytics: #myCalendar container not found after delay. Stopping.");
      running = false;
      return;
    }

    // STEP 2 - Verify calendar actually contains attendance
    console.log("Calendar HTML", calendarRoot.innerHTML);
    console.log("Calendar Text", calendarRoot.innerText);

    const hasTimes = /\d{2}:\d{2}/.test(calendarRoot.innerText);
    if (!hasTimes) {
      console.error("HRMS Attendance Analytics: Calendar text does not contain any HH:mm timings. Stopping parser.");
      window.agAttendance.renderParserError(calendarRoot);
      running = false;
      return;
    }

    // STEP 7 - Wait for Leave Summary to finish loading
    waitForLeaveSummary(() => {
      try {
        console.log("HRMS Attendance Analytics: Initializing parsing...");

        // Parse calendar days
        const dayModels = window.agAttendance.parseCalendarDays(calendarRoot);

        // STEP 3 - Verify parser
        console.log("Parsed Days:", dayModels);

        if (!dayModels || dayModels.length === 0) {
          // Render the error UI immediately on dashboard (Step 3 / 6)
          window.agAttendance.renderParserError(calendarRoot);

          const tds = calendarRoot.querySelectorAll("td");
          console.error("--- ATTENDANCE PARSER DEBUG REPORT ---");
          console.error("Total TD elements in #myCalendar:", tds.length);
          console.error("Total day cells detected: 0");

          // STEP 4 - Debug every attendance cell
          tds.forEach((td, idx) => {
            const innerText = td.innerText ? td.innerText.trim() : "";
            const innerHTML = td.innerHTML ? td.innerHTML.trim() : "";
            const className = td.className || "";
            const inlineBg = td.style.backgroundColor || "";
            const computedBg = window.getComputedStyle(td).backgroundColor || "";
            const bgStr = inlineBg ? `inline: ${inlineBg}` : `computed: ${computedBg}`;
            
            const timeMatches = innerText.match(/\b\d{2}:\d{2}\b/g) || [];
            const dayNum = window.agAttendance.extractDayNumber ? window.agAttendance.extractDayNumber(td) : null;
            
            let skipReason = "Cell selector mismatch (no day number found)";
            if (dayNum !== null) {
              skipReason = "Rollover exclusion (was not part of the active month days list)";
            }

            console.error(`Cell [${idx}]:
- Day Number: ${dayNum}
- Classes: ${className}
- BG Color: ${bgStr}
- Regex Matches (Times): ${JSON.stringify(timeMatches)}
- Inner Text: "${innerText}"
- Inner HTML: "${innerHTML}"
- Skip Reason: ${skipReason}
---------------------------------------------`);
          });

          // STEP 5 - Fail Fast (throw error)
          throw new Error("Attendance parser failed. Do not calculate statistics.");
        }

        // STEP 6 - Only after parser succeeds, run calculations & render stats
        const { month, year } = window.agAttendance.getCalendarMonthAndYear(calendarRoot);
        const leaves = window.agAttendance.parseLeaveSummary();

        // After the extension is reloaded, content scripts already injected
        // into open tabs keep running but lose their chrome.* bridge, so any
        // storage call throws "Extension context invalidated". That is a stale
        // page, not a parser failure -- say so instead of painting the error.
        if (!chrome.runtime || !chrome.runtime.id) {
          console.log("HRMS Attendance Analytics: Extension context is gone (the extension was reloaded). Reload this page to run the dashboard.");
          running = false;
          return;
        }

        chrome.storage.local.get(['wfhDays'], (data) => {
          const wfhDays = data.wfhDays || [];
          
          // Calculate stats
          const stats = window.agAttendance.calculateStats(dayModels, wfhDays, leaves);
          
          // Render dashboard
          window.agAttendance.renderAttendanceDashboard(stats, month, year, calendarRoot);

          // Setup parent observer to listen for month navigation/dropdown updates
          setupParentObserver();
          running = false;
        });

      } catch (err) {
        console.error("HRMS Attendance Analytics: Parser Error:", err);
        window.agAttendance.renderParserError(calendarRoot);
        running = false;
      }
    });
  }

  // Step 8: Observe the parent container of #myCalendar for substitutions (AJAX Month navigation / dropdowns)
  function setupParentObserver() {
    const calendarRoot = document.querySelector("#myCalendar");
    if (!calendarRoot) return;

    const parent = calendarRoot.parentNode;
    if (!parent) return;

    if (parentObserver) {
      parentObserver.disconnect();
    }

    parentObserver = new MutationObserver((mutations) => {
      const dashboard = document.getElementById("ag-attendance-dashboard-container");
      const currentCalendar = document.querySelector("#myCalendar");

      const loadingDetected = currentCalendar && currentCalendar.innerText.includes("Loading...");
      // The dashboard may be mounted in the left gutter (on document.body)
      // rather than beside the table, so "still present" means present in the
      // document -- not present in this parent. Checking the parent would make
      // every mutation look like a table swap and re-run the workflow forever.
      const tableReplaced = !dashboard || !document.body.contains(dashboard);

      // Re-run if calendar is replaced, is loading, or dashboard was removed
      if (loadingDetected || tableReplaced || currentCalendar !== calendarRoot) {
        console.log("HRMS Attendance Analytics: Month selection or reload detected. Resetting workflow...");
        
        if (parentObserver) {
          parentObserver.disconnect();
          parentObserver = null;
        }

        startAnalyticsWorkflow();
      }
    });

    parentObserver.observe(parent, { childList: true, subtree: true });
  }

  // Load entry point
  if (document.readyState === "complete" || document.readyState === "interactive") {
    startAnalyticsWorkflow();
  } else {
    document.addEventListener("DOMContentLoaded", startAnalyticsWorkflow);
  }
})();
