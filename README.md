# HRMS Auto Login Chrome Extension

A Manifest V3 Google Chrome Extension designed to automate the authentication and check-in procedures for the Savvy HRMS portal.

---

## 🎥 Video Demonstration

[![Watch the extension in action](https://placehold.co/800x400/2563eb/white?text=Click+to+Play+Video+Demonstration&font=roboto)](https://drive.google.com/file/d/1Mb7WUleHGH5CBph7HuzaohUfooFNvpg4/view?usp=sharing)

*(Click the image above to watch the full video demonstration on Google Drive)*

---

## 🛠️ Step-by-Step Installation

```mermaid
graph TD
    A["1. Download ZIP from GitHub"] --> B["2. Extract ZIP to a folder"]
    B --> C["3. Open chrome://extensions/ in Chrome"]
    C --> D["4. Turn ON 'Developer mode' (top-right)"]
    D --> E["5. Click 'Load unpacked' & select folder"]
    E --> F["6. Pin the extension & Save credentials!"]

    style A fill:#6366f1,stroke:#4f46e5,stroke-width:2px,color:#fff
    style D fill:#6366f1,stroke:#4f46e5,stroke-width:2px,color:#fff
    style E fill:#3b82f6,stroke:#2563eb,stroke-width:2px,color:#fff
    style F fill:#10b981,stroke:#059669,stroke-width:2px,color:#fff
```

---

## 🔄 How the Automation Works

The extension works automatically while securely managing your sign-in process. Here is the step-by-step flow:

1. **Smart Startup Check**: When Chrome opens, the extension checks your configured Work From Home (WFH) days. If today is a WFH day, it proceeds to open the Savvy HRMS login page. If not, it stays silent.
2. **Auto Login Attempt**: Once the HRMS portal loads, the extension attempts to click the "Login with Google" button.
3. **Secure Handshake Protocol**: A 30-second secure handshake flag is set before redirecting to `accounts.google.com`. This ensures it only auto-selects your work email if the login was initiated by the extension.
4. **Google Account Selection**: If the handshake is valid (within 30 seconds) and you are presented with the account chooser, it automatically selects your work email account.
5. **Fallback Mechanism**: If the Google login fails or times out, the extension will fall back to using your configured Username and Password (if provided in the settings).
6. **Automatic Check-in**: After successfully landing on the HRMS Dashboard, the extension automatically finds and clicks the "Mark Present" button.

---

## 📈 Attendance Insights Dashboard

On the Attendance Calendar page the extension adds an **Attendance Insights** panel with these tiles:

| Tile | What it shows |
|---|---|
| ⏳ Half Hours Left | Half-hour relaxations left this month (3 per month) |
| 🏠 WFH AR Left | AR days with no punches, counted against the WFH AR allowance (2) |
| 🕗 7 Hr AR Left | AR days with punches, plus any WFH AR over its limit (2) |
| 🏢 Office Days Left | Weekdays from tomorrow to month end that are not WFH, weekly off or holiday |
| ⏱ Avg Work Hours | Average hours over actual office days (WFH, AR and leave are excluded), with check-out capped at 7:30 PM |
| 🎯 Attendance % | Present or WFH days ÷ past working days (today is not counted) |

Click a tile to highlight the matching days on the calendar.

### 🚦 Colour Coding

Tiles turn **green**, **yellow** or **red** to show how you are doing:

| Tile | 🟢 Green | 🟡 Yellow | 🔴 Red |
|---|---|---|---|
| ⏳ Half Hours Left | 3 or 2 left | 1 left | 0 left |
| 🏠 WFH AR Left | 2 left | 1 left | 0 left |
| 🕗 7 Hr AR Left | 2 left | 1 left | 0 left |
| ⏱ Avg Work Hours | 8h 55m or more | 8h 25m – 8h 54m | Below 8h 25m |
| 🎯 Attendance % | 90% or more | 75% – 89% | Below 75% |

Avg Work Hours and Attendance % stay uncoloured until there is data (at least one office day, or one past working day). Office Days Left is not colour coded.

### ⏱ 7:30 PM Cut-off

The office day ends at **7:30 PM**. Time after that is not counted for the average, for whether a day is valid, or for the half-hour check.

| Punches | Full duration | Counted | Half hour used? |
|---|---|---|---|
| 10:30 → 19:50 | 9h 20m | **9h 00m** | No |
| 11:04 → 20:30 | 9h 26m | **8h 26m** | **Yes** |
| 11:06 → 20:30 | 9h 24m | **8h 24m** | No, short day |
| 10:00 → 19:10 | 9h 10m | 9h 10m | No |

### ⏳ Half-Hour Relaxation Rule

A full day is **9h 00m**. Two relaxations apply, and they **stack**:

- **5-minute grace**: always available, so anything from **8h 55m** counts as a full day.
- **Half-hour relaxation**: 3 per month. It covers a day of 8h 30m, and with the 5-minute grace on top it reaches down to **8h 25m**.

| Time worked (up to 7:30 PM) | Result |
|---|---|
| 8h 55m or more | Full day (grace only, no half hour used) |
| **8h 25m – 8h 54m** | Valid day, **uses 1 half hour** |
| Below 8h 25m | Short day (not covered) |

**Example:** in at **11:05**, out at **19:30** = **8h 25m**. This uses both the 30-minute and the 5-minute window, so it counts as one half hour used.

WFH, Leave and AR days never use a half hour, however long they are.
