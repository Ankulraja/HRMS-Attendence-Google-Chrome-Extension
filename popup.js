// HRMS Auto Login Popup Handler
//
// Settings save themselves: the toggle and day pills write immediately.

document.addEventListener('DOMContentLoaded', async () => {
  const autoMarkPresentInput = document.getElementById('autoMarkPresent');
  const wfhDaysCheckboxes = Array.from(document.querySelectorAll('.day-checkbox'));
  const bar = document.getElementById('autosaveBar');
  const statusMsg = document.getElementById('statusMsg');

  const IDLE_TEXT = 'Changes save automatically';
  const NO_DAYS_TEXT = 'Saved — but no WFH days selected, so reminders stay off';
  const SAVED_BADGE_MS = 1500;

  let idleTimer = null;

  function setStatus(state, text) {
    clearTimeout(idleTimer);
    bar.className = 'autosave-bar' + (state ? ' ' + state : '');
    statusMsg.textContent = text;
  }

  function hasAnyDay() {
    return wfhDaysCheckboxes.some(cb => cb.checked);
  }

  // Where the indicator comes to rest once a save has finished. An empty day
  // selection is a valid state -- it just turns the reminders off -- so it is
  // a standing warning rather than a refusal to save.
  function settle() {
    idleTimer = setTimeout(() => {
      if (hasAnyDay()) {
        setStatus('', IDLE_TEXT);
      } else {
        setStatus('warn', NO_DAYS_TEXT);
      }
    }, SAVED_BADGE_MS);
  }

  function readForm() {
    return {
      autoMarkPresent: autoMarkPresentInput.checked,
      wfhDays: wfhDaysCheckboxes.filter(cb => cb.checked).map(cb => parseInt(cb.value, 10))
    };
  }

  // Saves are chained rather than fired in parallel: clicking several day
  // pills quickly must not let an earlier write land after a later one.
  let queue = Promise.resolve();

  function save() {
    setStatus('saving', 'Saving…');
    queue = queue.then(async () => {
      try {
        await chrome.storage.local.set(readForm());
        setStatus('saved', 'Saved');
      } catch (err) {
        console.error('HRMS Auto Login: Error saving settings:', err);
        setStatus('error', 'Could not save — see console');
      }
      settle();
    });
    return queue;
  }

  // Load saved settings before any listener is attached, so populating the
  // form cannot trigger a save of its own.
  try {
    const data = await chrome.storage.local.get(['autoMarkPresent', 'wfhDays']);

    autoMarkPresentInput.checked = data.autoMarkPresent === true;

    // Default to Monday-Friday if not defined
    const wfhDays = data.wfhDays || [1, 2, 3, 4, 5];
    wfhDaysCheckboxes.forEach(cb => {
      cb.checked = wfhDays.includes(parseInt(cb.value, 10));
    });
  } catch (err) {
    console.error('HRMS Auto Login: Error retrieving stored settings:', err);
    setStatus('error', 'Could not load saved settings');
    return;
  }

  setStatus(hasAnyDay() ? '' : 'warn', hasAnyDay() ? IDLE_TEXT : NO_DAYS_TEXT);

  [autoMarkPresentInput].concat(wfhDaysCheckboxes).forEach(el => el.addEventListener('change', save));
});
