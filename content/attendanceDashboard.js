// Namespaced global object to share functionality
window.agAttendance = window.agAttendance || {};

(function() {
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  // ---------------------------------------------------------------------
  // Theme sampling
  //
  // Read the portal's own colours off the live page instead of hardcoding
  // them, so the dashboard sits inside the HRMS look rather than on top of
  // it -- and keeps matching if the portal is ever restyled. Every value
  // falls back to a sane light default if its source element is missing.
  // ---------------------------------------------------------------------

  const TRANSPARENT = /^(transparent$|rgba\(0,\s*0,\s*0,\s*0\))/;

  // Walk up until a real (non-transparent) background is found.
  function effectiveBg(el) {
    let node = el;
    while (node && node.nodeType === 1) {
      const bg = window.getComputedStyle(node).backgroundColor;
      if (bg && !TRANSPARENT.test(bg.replace(/\s+/g, ''))) return bg;
      node = node.parentElement;
    }
    return null;
  }

  function toRgb(color) {
    if (!color) return null;
    const m = color.match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return null;
    return { r: +m[0], g: +m[1], b: +m[2] };
  }

  // Perceived brightness, so text placed on a sampled colour stays readable.
  function isDark(color) {
    const c = toRgb(color);
    if (!c) return false;
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) < 145;
  }

  function mix(color, withWhite) {
    const c = toRgb(color);
    if (!c) return null;
    const t = withWhite;
    return `rgb(${Math.round(c.r + (255 - c.r) * t)}, ${Math.round(c.g + (255 - c.g) * t)}, ${Math.round(c.b + (255 - c.b) * t)})`;
  }

  // The month navigation strip ("<< Previous Month ... Next Month >>") carries
  // the portal's accent colour. Pick the tightest element that spans both
  // labels, so we sample the bar itself and not the page wrapper around it.
  function findAccent() {
    const candidates = [];
    for (const el of document.querySelectorAll('td, tr, div, table')) {
      const t = (el.textContent || '').toLowerCase();
      if (t.includes('previous month') && t.includes('next month')) {
        candidates.push(el);
      }
    }
    candidates.sort((a, b) => a.getElementsByTagName('*').length - b.getElementsByTagName('*').length);
    for (const el of candidates) {
      const bg = effectiveBg(el);
      if (bg && isDark(bg)) return bg;
    }
    return null;
  }

  // Reuse the calendar's own status colours so the tiles read as the same
  // legend the grid below them uses.
  function statusColor(titleText) {
    const el = document.querySelector(`#myCalendar [title="${titleText}"]`);
    return el ? effectiveBg(el) : null;
  }

  function alpha(color, a) {
    const c = toRgb(color);
    return c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${a})` : null;
  }

  function applyPortalTheme(container) {
    const accent = findAccent() || '#6b3fa0';
    const surface = effectiveBg(document.body) || '#ffffff';

    const set = (name, value) => {
      if (value) container.style.setProperty(name, value);
    };

    set('--ag-accent', accent);
    set('--ag-accent-soft', mix(accent, 0.92));
    set('--ag-accent-text', isDark(accent) ? '#ffffff' : '#1f2937');
    set('--ag-surface', surface);
    set('--ag-present', statusColor('Present') || statusColor('Work From Home'));
    set('--ag-approved', statusColor('AR Approved'));
    set('--ag-off', statusColor('Weekly Off'));

    // The calendar highlight lives outside this container, so those two
    // values also go on <html> where a page-level rule can reach them.
    document.documentElement.style.setProperty('--ag-accent', accent);
    const tint = alpha(accent, 0.18);
    if (tint) document.documentElement.style.setProperty('--ag-accent-tint', tint);
  }

  // ---------------------------------------------------------------------
  // Click-to-highlight
  //
  // Clicking the "Half Hours Left" tile rings the calendar days that spent
  // one, so the number can be checked against the grid. Toggles off on a
  // second click. Only a class is added to the cells -- the parent observer
  // watches childList, not attributes, so this cannot retrigger a re-render.
  // ---------------------------------------------------------------------

  const HIGHLIGHT_CLASS = 'ag-day-highlight';

  function clearHighlight() {
    document.querySelectorAll('.' + HIGHLIGHT_CLASS)
      .forEach(el => el.classList.remove(HIGHLIGHT_CLASS));
  }

  function setupCardHighlight(container, cardClass, cells, days, label) {
    const card = container.querySelector('.' + cardClass);
    if (!card) return;

    const live = (cells || []).filter(el => el && el.isConnected);
    if (live.length === 0) return;  // nothing to show, leave it inert

    const list = days || [];
    card.classList.add('ag-clickable');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('title',
      'Click to highlight the ' + (list.length === 1 ? 'day' : list.length + ' days') +
      ' ' + label + (list.length ? ' (' + list.join(', ') + ')' : ''));

    const toggle = () => {
      const on = !card.classList.contains('ag-active');
      clearHighlight();
      // Only one tile highlights at a time, so the rings always mean one thing.
      container.querySelectorAll('.ag-stat-card.ag-active')
        .forEach(c => c.classList.remove('ag-active'));
      if (on) {
        card.classList.add('ag-active');
        live.forEach(el => el.classList.add(HIGHLIGHT_CLASS));
      }
    };

    card.addEventListener('click', toggle);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  }

  function setupHighlights(container, stats) {
    setupCardHighlight(container, 'ag-half-hours', stats.halfHourCells, stats.halfHourDays,
      'that used a half hour');

    setupCardHighlight(container, 'ag-wfh-ar', stats.wfhArCells, stats.wfhArDays,
      'taken as a WFH AR');

    let sevenLabel = 'counted against the 7 Hr AR';
    const notes = [];
    if ((stats.sevenHourArIncomplete || []).length) {
      notes.push('under 7h: ' + stats.sevenHourArIncomplete.join(', '));
    }
    if ((stats.sevenHourArOverflow || []).length) {
      notes.push('spilled from WFH AR: ' + stats.sevenHourArOverflow.join(', '));
    }
    if (notes.length) sevenLabel += ' [' + notes.join('; ') + ']';

    setupCardHighlight(container, 'ag-seven-ar', stats.sevenHourArCells, stats.sevenHourArDays,
      sevenLabel);

    setupCardHighlight(container, 'ag-office-left', stats.officeDaysLeftCells, stats.officeDaysLeftDays,
      'you still need to be in office');
  }

  // ---------------------------------------------------------------------
  // Placement
  //
  // The portal centres its content, leaving an empty gutter down the left of
  // the viewport. When that gutter is wide enough the dashboard mounts there
  // as a fixed vertical rail; when it is not (narrow window, zoomed in) it
  // falls back to its original spot above the calendar, so the panel can
  // never end up overlapping the page.
  // ---------------------------------------------------------------------

  const RAIL_MIN_WIDTH = 190;  // below this the gutter is not worth using
  const RAIL_MAX_WIDTH = 260;
  const RAIL_GAP = 12;

  let mounted = null;  // { container, calendarTable }

  function railGeometry(calendarTable) {
    const left = calendarTable.getBoundingClientRect().left;
    const available = left - RAIL_GAP * 2;
    if (available < RAIL_MIN_WIDTH) return null;
    const width = Math.min(available, RAIL_MAX_WIDTH);
    return { width, left: Math.max(RAIL_GAP, left - RAIL_GAP - width) };
  }

  function mountDashboard(container, calendarTable) {
    const geo = railGeometry(calendarTable);

    if (geo) {
      container.classList.add('ag-rail');
      container.style.setProperty('position', 'fixed', 'important');
      container.style.setProperty('top', RAIL_GAP + 'px', 'important');
      container.style.setProperty('left', geo.left + 'px', 'important');
      container.style.setProperty('width', geo.width + 'px', 'important');
      if (container.parentNode !== document.body) {
        document.body.appendChild(container);
      }
    } else {
      container.classList.remove('ag-rail');
      ['position', 'top', 'left', 'width'].forEach(prop => container.style.removeProperty(prop));
      if (container.nextElementSibling !== calendarTable) {
        calendarTable.parentNode.insertBefore(container, calendarTable);
      }
    }

    mounted = { container, calendarTable };
  }

  // Re-evaluate on resize/scroll: the gutter width changes with the window,
  // and a fixed rail must track horizontal scrolling. Coalesced into one
  // frame so a drag-resize does not thrash layout.
  let reflowQueued = false;
  function queueReflow() {
    if (reflowQueued || !mounted) return;
    reflowQueued = true;
    window.requestAnimationFrame(() => {
      reflowQueued = false;
      if (!mounted || !document.body.contains(mounted.calendarTable)) return;
      mountDashboard(mounted.container, mounted.calendarTable);
    });
  }

  window.addEventListener('resize', queueReflow);
  window.addEventListener('scroll', queueReflow, { passive: true });

  // ---------------------------------------------------------------------
  // Status colours
  //
  // Each graded tile reads green, yellow or red. Allowances grade on what is
  // left; the average and attendance grade on thresholds. A tile with nothing
  // to grade yet (no office days, no past days) stays neutral.
  // ---------------------------------------------------------------------

  const FULL_DAY_WITH_GRACE = 535;   // 8h 55m
  const SHORT_DAY_WITH_GRACE = 505;  // 8h 25m

  function levelClass(level) {
    return level ? ' ag-level-' + level : '';
  }

  // 3 or 2 left -> green, 1 -> yellow, 0 -> red.
  function allowanceLevel(remaining) {
    if (remaining >= 2) return 'good';
    if (remaining === 1) return 'warn';
    return 'bad';
  }

  function avgHoursLevel(stats) {
    if (!stats.avgWorkingDays) return null;
    if (stats.avgWorkingMinutes >= FULL_DAY_WITH_GRACE) return 'good';
    if (stats.avgWorkingMinutes >= SHORT_DAY_WITH_GRACE) return 'warn';
    return 'bad';
  }

  function attendanceLevel(stats) {
    if (!stats.expectedDays) return null;
    if (stats.attendancePercent >= 90) return 'good';
    if (stats.attendancePercent >= 75) return 'warn';
    return 'bad';
  }

  // Render the dashboard above the calendar
  function renderAttendanceDashboard(stats, monthIdx, year, calendarRoot) {
    // 1. Remove existing container if any, and any rings it left behind
    clearHighlight();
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
    applyPortalTheme(container);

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
        <!-- 0. Half-hour relaxations remaining -->
        <div class="ag-stat-card ag-half-hours${levelClass(allowanceLevel(stats.halfHoursRemaining))}">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">⏳</span>
            <span class="ag-stat-title">Half Hours Left</span>
          </div>
          <div class="ag-stat-value">${stats.halfHoursRemaining}</div>
          <div class="ag-stat-subtext">${stats.halfHoursUsed} of ${stats.halfHoursAllowance} used &middot; 8h25m&ndash;8h54m</div>
        </div>

        <!-- 1. WFH AR allowance -->
        <div class="ag-stat-card ag-wfh-ar${levelClass(allowanceLevel(stats.wfhArRemaining))}">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">\u{1f3e0}</span>
            <span class="ag-stat-title">WFH AR Left</span>
          </div>
          <div class="ag-stat-value">${stats.wfhArRemaining}</div>
          <div class="ag-stat-subtext">${stats.wfhArUsed} of ${stats.wfhArAllowance} used &middot; AR, no punch</div>
        </div>

        <!-- 2. 7 Hr AR allowance -->
        <div class="ag-stat-card ag-seven-ar${levelClass(allowanceLevel(stats.sevenHourArRemaining))}">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">\u{1f557}</span>
            <span class="ag-stat-title">7 Hr AR Left</span>
          </div>
          <div class="ag-stat-value">${stats.sevenHourArRemaining}</div>
          <div class="ag-stat-subtext">${stats.sevenHourArUsed} of ${stats.sevenHourArAllowance} used &middot; incl. overflow</div>
        </div>

        <!-- 3. Office days still to come -->
        <div class="ag-stat-card ag-office-left">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">\u{1f3e2}</span>
            <span class="ag-stat-title">Office Days Left</span>
          </div>
          <div class="ag-stat-value">${stats.officeDaysLeft}</div>
          <div class="ag-stat-subtext">Tomorrow &rarr; month end &middot; excl. WFH</div>
        </div>

        <!-- 4. Avg Working Hours -->
        <div class="ag-stat-card ag-avg-hours${levelClass(avgHoursLevel(stats))}">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">⏱</span>
            <span class="ag-stat-title">Avg Work Hours</span>
          </div>
          <div class="ag-stat-value">${stats.avgWorkingHours}</div>
          <div class="ag-stat-subtext">Avg of ${stats.avgWorkingDays} office day${stats.avgWorkingDays === 1 ? '' : 's'}</div>
        </div>

        <!-- 5. Attendance % -->
        <div class="ag-stat-card ag-attendance${levelClass(attendanceLevel(stats))}">
          <div class="ag-stat-header">
            <span class="ag-stat-icon">🎯</span>
            <span class="ag-stat-title">Attendance %</span>
          </div>
          <div class="ag-stat-value">${stats.attendancePercent}%</div>
          <div class="ag-stat-subtext">${stats.presentDays} of ${stats.expectedDays} days present</div>
        </div>
      </div>
    `;

    // 4. Mount it: left gutter if there is room, above the calendar if not
    mountDashboard(container, calendarTable);

    // 5. Make the allowance tiles clickable
    setupHighlights(container, stats);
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
      padding: 14px 16px !important;
      background: #fdf3f2 !important;
      border: 1px solid #e2b3ad !important;
      border-left: 3px solid #c4574b !important;
      border-radius: 3px !important;
      color: #8a3a31 !important;
      font-family: 'Outfit', 'Segoe UI', Arial, sans-serif !important;
      text-align: left !important;
      margin-top: 12px !important;
      margin-bottom: 14px !important;
    `;
    container.innerHTML = `
      <h3 style="margin: 0 0 4px 0 !important; font-weight: 700 !important; font-size: 14px !important; color: #8a3a31 !important;">Attendance Insights could not read this calendar</h3>
      <p style="margin: 0 !important; font-size: 12px !important; color: #6f6f6f !important;">The parser did not find any day cells. Open the browser console for the raw DOM dump and per-cell reasons.</p>
    `;

    calendarTable.parentNode.insertBefore(container, calendarTable);
  }

  // Export render functions
  window.agAttendance.renderAttendanceDashboard = renderAttendanceDashboard;
  window.agAttendance.renderParserError = renderParserError;
})();
