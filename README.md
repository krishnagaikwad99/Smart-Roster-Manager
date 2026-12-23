# Smart Roster Manager

A web app that helps an operations manager plan, check and adjust monthly staff rosters across brands, processes and pods.

**Live app:** https://krishnagaikwad99.github.io/Smart-Roster-Manager/
**Source code:** https://github.com/krishnagaikwad99/Smart-Roster-Manager 

No login or installation is needed.

## What it does
- Creates a monthly roster for the whole team
- Shows who is working, who is off and whether each client process is covered
- Flags coverage gaps and broken rules before publishing
- Suggests who can cover when someone is unavailable
- Exports the roster to CSV

The sample data has 40 employees, 25 brands (20 handled by one person) and 4 pods.

## How to use it

### 1. View the roster
The app opens with a January 2027 roster.
- **Overview:** daily coverage chart and summary
- **Roster:** view by Company, Pod, Brand, Process or Employee. Click a day to edit it.
- **Issues:** problems that need attention

To plan another month, choose it at the top and click **Generate roster**.

### 2. Try a sudden absence
1. Open the **Changes** tab.
2. Keep **Arjun** selected, with 7 January 2027 as both dates and **Sick / unavailable** as the type.
3. Click **Approve and apply**. Three coverage gaps appear.
4. Click **Fill gaps** to assign cover automatically, or click **Resolve** on a gap to choose the person yourself.

### 3. Publish and export
1. Click **Publish** and confirm. If problems remain, you must give a reason.
2. Click **Export CSV** to download the roster.

### 4. Change the setup
In the **Setup** tab you can add, edit or delete employees, pods, brands, processes, assignments and holidays. **Reset sample data** restores the original data.

## Roster codes
| Code | Meaning |
|---|---|
| W | Working |
| WO | Weekly off |
| PH | Public holiday |
| PL | Planned leave |
| CO | Comp-off |
| UA | Sick or unavailable |

## Rules the app checks
**Must be met:**
- Minimum staff for every process on its working days
- Approved leave and fixed unavailability
- Weekly offs
- No more than 6 working days in a row (configurable)
- Daily hour limit for each person
- Only trained people handle a process
- No Day and Evening shift on the same date

**Preference:** preferred weekly-off days. Client coverage comes first.

## Run it on your computer
Download the files and open `index.html` in a browser. No build step or `.env` file is needed.

To run the tests (Node.js 18 or later):

    node --test

## Project files
| File | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js` | User interface |
| `engine.js` | Roster generation, validation and suggestions |
| `seed.js` | Sample data |
| `engine.test.js` | Automated tests |

## Assumptions
- Each brand process has its own calendar: 365 days, daily except holidays, or Sundays and holidays off.
- Approved leave counts towards that week's rest.
- A person with spare hours can cover another brand if trained.
- Calling someone in on a day off records a comp-off owed to them.
- Holiday dates are sample values and can be edited.

## Limitations
- Data is saved in each visitor's browser, so it is not shared between users.
- There is no login or role-based access.
- The scheduler uses practical rules (a heuristic), so the result may not be the best possible one.
- Comp-off balances are shown but not enforced.

## How I approached the problem

### 1. How are employees, brands, processes and pods modelled?
Each is a separate list linked by ID. A pod has a lead. Employees belong to pods and have skills, limits and preferences. A brand has processes, each with its own calendar, staffing need, shift and hours. A separate assignments list connects employees to processes, so one person can handle many processes and one process can have many people.

### 2. How is a roster generated and checked?
Week by week, the app first marks leave and closed days. It then gives each person a weekly off on the day that causes the least trouble, moves offs where that removes a gap, and assigns cover. A separate check then tests the finished roster, so manual edits follow the same rules.

### 3. How are single-person and multi-person brands handled?
Both use the same model. When a sole owner is away, cover must come from outside the brand. In shared brands, teammates and named backups are preferred.

### 4. What if a sole owner is unavailable on a required day?
Each affected process is flagged. The app suggests trained people with spare hours, preferring backups, people already on the brand, the same pod and lighter workloads. If nobody working is free, it offers to call someone in with a comp-off.

### 5. How are conflicts and staff shortages handled?
They are never hidden. Gaps stay marked in red with the shortfall. Publishing with open problems requires a written reason, which is recorded.

### 6. What is automated and what is left to people?
The app drafts the roster, assigns cover, checks rules and suggests options. People approve leave, call staff in, edit and publish, because these decisions affect employees and clients.

### 7. What would change if the company doubled?
In a test with 80 employees and 50 brands, generation took about 6 seconds, compared with about 1 second now. I would add a shared database, run generation in the background, schedule pods separately and evaluate an optimisation solver such as Google OR-Tools.

### 8. What would I improve with one more week?
A shared database with manager and pod-lead logins, an approval step, shift timings, fair weekend distribution and comp-off balance rules.

## Tools used
Built with AI assistance (Claude).