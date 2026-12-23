# Smart Roster Manager

A browser tool for planning, generating, validating and adjusting monthly rosters across brands, processes and pods.

## Run it
No build step, server, keys or `.env` file. Open `index.html`, or serve the folder:

    python3 -m http.server 8000

Tests (Node 18+): `node --test`

## Deploy
**GitHub Pages:** push these files to a public repository, then Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
**Netlify:** drag the folder onto app.netlify.com/drop.

## Two-minute demo
1. The app opens with a January 2027 roster for 40 employees, 25 brands (20 single-owner) and 4 pods.
2. **Roster** → switch between Company, Pod, Brand, Process and Employee views.
3. **Changes** → keep Arjun (owns every Aurelia Skin process), 7 January, Sick → *Approve and apply*. Three gaps appear.
4. *Resolve* each one and pick a suggested person.
5. **Publish**, then **Export CSV**.
6. **Setup** → raise a process's minimum staff to see how shortages are reported.

## Files
| File | Purpose |
|---|---|
| `engine.js` | Scheduling, validation and suggestions (pure functions, no DOM) |
| `seed.js` | Fictional sample data |
| `app.js`, `index.html`, `styles.css` | Interface and browser storage |
| `engine.test.js` | Automated tests |

## Rules and assumptions
**Mandatory:** minimum staffing on required days; approved leave; weekly-off count per Monday–Sunday week; maximum consecutive working days (6, configurable); daily hour limit; process skill; fixed unavailability; no mixing Day and Evening shifts on one date.
**Preference:** preferred weekly-off days. Coverage always wins.

- A process has a calendar (365 days / daily except holidays / Sundays and holidays off), a minimum headcount, optional weekday overrides (`Sat=1, Sun=1`), a shift and daily hours.
- A brand's calendar is separate from a person's schedule.
- An employee whose processes are all closed on a day gets WO or PH.
- Approved leave counts towards that week's rest.
- People with spare hours can cover other brands if they have the skill.
- A call-in on a day off records a comp-off owed.
- Holiday dates are sample values; edit them under Setup.

## Limitations
- Data is stored in each visitor's browser (localStorage). It is not shared between users or devices; use *Download data backup* to move it.
- No login or role permissions.
- The scheduler is a heuristic: it finds a valid roster for the sample data, but it is not proven optimal and a flagged gap does not prove no solution exists.
- Comp-off balances are shown, not enforced.

## How I think

**1. Data model.** Flat tables linked by ID: pods (with a lead), employees (pod, skills, hour limit, weekly offs, preferences), brands (pod), processes (brand, type, calendar, staffing, shift, hours), assignments (employee ↔ process, primary or backup), leaves and holidays. Assignments are their own table, so one person can hold many processes and one process can have many people. A roster is stored separately: a status per person per date, plus one-off cover assignments.

**2. Generation and validation.** For each week: pre-fill leave, unavailability and closed days; give each person their weekly off on the day that costs least (coverage gaps first, then long streaks, extra cover needed, preference and pod balance); swap offs where that removes a gap; break streaks over the limit; then allocate cover, hardest process first. Validation is a separate pass over the finished roster, so manual edits are checked by the same rules as generated ones.

**3. Single-owner and shared brands.** Both use the same model. The difference shows up in the outcome: when a sole owner is off, cover has to come from outside the brand. In shared brands, teammates and named backups are preferred.

**4. A sole owner is unavailable.** Each of their open processes is flagged. Suggestions are ranked: backup, then someone already on the brand, then the same pod, then lowest load. Only trained people with spare hours on a compatible shift appear. If nobody is free, a call-in with a comp-off is offered. The manager chooses.

**5. Conflicts and shortages.** Mandatory rules are never relaxed silently. Unfilled slots stay red and are listed with the date and the shortfall; the Resolve window says why people were ruled out. Publishing with mandatory issues requires a written reason, which is logged.

**6. Automation vs human control.** Automated: roster drafting, cover allocation, validation, impact preview, suggestions. Human: approving leave, choosing a replacement after a change, calling someone in, editing, publishing. These affect people and client commitments.

**7. Double the size.** In a test with 80 employees and 50 brands, generation took about 6 seconds, against about 1 second at current size, so it grows much faster than the team does. I would move the data to a shared database with logins, run generation in a background worker, schedule pods independently with a second pass for cross-pod cover, and evaluate a constraint solver such as OR-Tools CP-SAT.

**8. One more week.** A shared backend with manager and pod-lead roles and an approval step; then time-of-day shift windows, fairness reporting for weekend work and cover load, and comp-off balance rules.
