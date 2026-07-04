// Namespaced global object to share functionality
window.agAttendance = window.agAttendance || {};

(function() {
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  // Render the dashboard above the calendar
  function renderAttendanceDashboard(stats, monthIdx, year, calendarRoot) {
    // 1. Remove existing container if any
    const existing = document.getElementById("ag-attendance-dashboard-container");
    if (existing) {
      existing.remove();
    }

    // 2. Find calendar table inside calendarRoot
    const calendarTable = window.agAttendance.findCalendarTable(calendarRoot);
    if (!calendarTable) {
      console.error("HRMS Analytics: Calendar table not found inside calendarRoot, cannot inject dashboard.");
      return;
    }

    // 3. Create dashboard container
    const container = document.createElement("div");
    container.id = "ag-attendance-dashboard-container";

    const monthName = MONTH_NAMES[monthIdx] || "Attendance";

    container.innerHTML = `
      <div class="ag-dashboard-header">
        <div class="ag-dashboard-title-wrapper">
          <div class="ag-dashboard-logo">📈</div>
          <h2 class="ag-dashboard-title">Attendance Insights</h2>
        </div>
        <span class="ag-dashboard-month-badge">${monthName} ${year}</span>
      </div>
      
      <div class="ag-dashboard-grid">
        <!-- 1. Working Days -->
        <div class="ag-stat-card ag-working-days">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">✅</span>
            <span class="ag-stat-title">Working Days</span>
          </div>
          <div class="ag-stat-value">${stats.workingDays}</div>
          <div class="ag-stat-subtext">Duration &ge; 8h 30m</div>
        </div>

        <!-- 2. Office Days -->
        <div class="ag-stat-card ag-office-days">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🏢</span>
            <span class="ag-stat-title">Office Days</span>
          </div>
          <div class="ag-stat-value">${stats.officeDays}</div>
          <div class="ag-stat-subtext">Punch days (not WFH)</div>
        </div>

        <!-- 3. WFH Days -->
        <div class="ag-stat-card ag-wfh-days">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🏠</span>
            <span class="ag-stat-title">WFH Days</span>
          </div>
          <div class="ag-stat-value">${stats.wfhDays}</div>
          <div class="ag-stat-subtext">Punch days on WFH week</div>
        </div>

        <!-- 4. Avg Working Hours -->
        <div class="ag-stat-card ag-avg-hours">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">⏱</span>
            <span class="ag-stat-title">Avg Work Hours</span>
          </div>
          <div class="ag-stat-value">${stats.avgWorkingHours}</div>
          <div class="ag-stat-subtext">Valid working days</div>
        </div>

        <!-- 5. Leaves -->
        <div class="ag-stat-card ag-leaves">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">📅</span>
            <span class="ag-stat-title">Leaves</span>
          </div>
          <div class="ag-stat-value">${stats.leaves}</div>
          <div class="ag-stat-subtext">From leave summary</div>
        </div>

        <!-- 6. AR Approved -->
        <div class="ag-stat-card ag-ar-approved">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🟢</span>
            <span class="ag-stat-title">AR Approved</span>
          </div>
          <div class="ag-stat-value">${stats.arApproved}</div>
          <div class="ag-stat-subtext">Approved regularization</div>
        </div>

        <!-- 7. AR Pending -->
        <div class="ag-stat-card ag-ar-pending">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🟡</span>
            <span class="ag-stat-title">AR Pending</span>
          </div>
          <div class="ag-stat-value">${stats.arPending}</div>
          <div class="ag-stat-subtext">Pending approval</div>
        </div>

        <!-- 8. Loss of Pay -->
        <div class="ag-stat-card ag-lop">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🔴</span>
            <span class="ag-stat-title">Loss of Pay</span>
          </div>
          <div class="ag-stat-value">${stats.lossOfPay}</div>
          <div class="ag-stat-subtext">LOP days</div>
        </div>

        <!-- 9. Attendance % -->
        <div class="ag-stat-card ag-attendance">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🎯</span>
            <span class="ag-stat-title">Attendance %</span>
          </div>
          <div class="ag-stat-value">${stats.attendancePercent}%</div>
          <div class="ag-stat-subtext">Of possible office days</div>
        </div>
      </div>
    `;

    // 4. Inject as a sibling directly above the calendar table
    calendarTable.parentNode.insertBefore(container, calendarTable);
  }

  function renderParserError(calendarRoot) {
    const existing = document.getElementById("ag-attendance-dashboard-container");
    if (existing) {
      existing.remove();
    }

    const calendarTable = window.agAttendance.findCalendarTable(calendarRoot);
    if (!calendarTable) return;

    const container = document.createElement("div");
    container.id = "ag-attendance-dashboard-container";
    container.style.cssText = `
      padding: 16px !important;
      background: rgba(239, 68, 68, 0.1) !important;
      border: 1px solid #ef4444 !important;
      border-radius: 12px !important;
      color: #f87171 !important;
      font-family: 'Outfit', sans-serif !important;
      text-align: center !important;
      margin-top: 15px !important;
      margin-bottom: 25px !important;
    `;
    container.innerHTML = `
      <h3 style="margin: 0 0 8px 0 !important; font-weight: 700 !important; color: #fca5a5 !important;">⚠️ Parser failed - see console</h3>
      <p style="margin: 0 !important; font-size: 13px !important; color: #cbd5e1 !important;">The attendance parser could not find or process the day cells. Inspect your browser console to see raw DOM logs and debugging details.</p>
    `;

    calendarTable.parentNode.insertBefore(container, calendarTable);
  }

  // Export render functions
  window.agAttendance.renderAttendanceDashboard = renderAttendanceDashboard;
  window.agAttendance.renderParserError = renderParserError;
})();
