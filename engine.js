/* Pure scheduling logic: no DOM, no storage. Runs in the browser and in Node. */
(function (root) {
  const DAY = 86400000;
  const toDate = s => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => new Date(toDate(s).getTime() + n * DAY).toISOString().slice(0, 10);
  const dow = s => toDate(s).getUTCDay();

  function monthDates(month) {
    const out = [];
    for (let d = month + '-01'; d.startsWith(month); d = addDays(d, 1)) out.push(d);
    return out;
  }
  // full Monday-Sunday weeks that touch the month
  function weeksOf(month) {
    const m = monthDates(month);
    let d = addDays(m[0], -((dow(m[0]) + 6) % 7));
    const weeks = [];
    while (d <= m[m.length - 1]) {
      weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
      d = addDays(d, 7);
    }
    return weeks;
  }

  function indexDb(db) {
    const ix = { emp: {}, proc: {}, brand: {}, prim: {}, back: {}, own: {}, holiday: {}, db };
    db.employees.forEach(e => { ix.emp[e.id] = e; ix.own[e.id] = []; });
    db.brands.forEach(b => ix.brand[b.id] = b);
    db.processes.forEach(p => { ix.proc[p.id] = p; ix.prim[p.id] = []; ix.back[p.id] = []; });
    db.assignments.forEach(a => {
      if (!ix.emp[a.employeeId] || !ix.proc[a.processId]) return;
      if (a.role === 'backup') ix.back[a.processId].push(a.employeeId);
      else { ix.prim[a.processId].push(a.employeeId); ix.own[a.employeeId].push(a.processId); }
    });
    db.holidays.forEach(h => ix.holiday[h.date] = h.name);
    return ix;
  }

  const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  // "Sat=1, Mon=3" -> {6: 1, 1: 3}
  function dayOverrides(text) {
    const out = {};
    String(text || '').split(',').forEach(part => {
      const m = part.trim().match(/^([a-z]{3})[a-z]*\s*=\s*(\d+)$/i);
      if (m && WEEKDAYS.includes(m[1].toLowerCase())) out[WEEKDAYS.indexOf(m[1].toLowerCase())] = Number(m[2]);
    });
    return out;
  }
  function required(ix, p, date) {
    const d = dow(date);
    if (p.calendar !== 'ALL' && ix.holiday[date]) return 0;
    if (p.calendar === 'NO_SUN_HOLIDAY' && d === 0) return 0;
    const o = dayOverrides(p.dayMin)[d];
    return o === undefined ? Number(p.minStaff) : o;
  }
  const leaveOn = (ix, empId, date) => ix.db.leaves.find(l => l.employeeId === empId && l.status === 'approved' && l.from <= date && date <= l.to);
  const ownOpen = (ix, empId, date) => ix.own[empId].filter(id => required(ix, ix.proc[id], date) > 0);

  // Approved leave always wins over whatever the stored roster says.
  function status(ix, roster, empId, date) {
    const l = leaveOn(ix, empId, date);
    if (l) return l.type;
    const c = (roster.cells[empId] || {})[date];
    return !c || c === 'LV' ? 'W' : c;
  }

  // What one person is doing on one day
  function duty(ix, roster, empId, date) {
    const ids = status(ix, roster, empId, date) === 'W'
      ? [...new Set(ownOpen(ix, empId, date).concat(roster.covers.filter(c => c.date === date && c.employeeId === empId && ix.proc[c.processId] && required(ix, ix.proc[c.processId], date) > 0).map(c => c.processId)))]
      : [];
    return { ids, hours: ids.reduce((s, id) => s + Number(ix.proc[id].hours), 0), shifts: [...new Set(ids.map(id => ix.proc[id].shift))] };
  }

  function staff(ix, roster, p, date) {
    const ids = ix.prim[p.id].concat(roster.covers.filter(c => c.date === date && c.processId === p.id).map(c => c.employeeId));
    return [...new Set(ids)].filter(id => ix.emp[id] && status(ix, roster, id, date) === 'W' && ix.emp[id].skills.includes(p.type));
  }

  function gaps(ix, roster, date) {
    const out = [];
    ix.db.processes.forEach(p => {
      const need = required(ix, p, date);
      if (!need) return;
      const have = staff(ix, roster, p, date).length;
      if (have < need) out.push({ processId: p.id, date, need, have });
    });
    return out;
  }

  // Why this person cannot cover this process on this date (null = can).
  // asWorking: check them as if they were called in on a day off.
  function blocker(ix, roster, empId, p, date, asWorking) {
    const e = ix.emp[empId];
    if (!asWorking && status(ix, roster, empId, date) !== 'W') return 'not working';
    if (!e.skills.includes(p.type)) return 'not trained on ' + p.type;
    const r = asWorking ? { cells: Object.assign({}, roster.cells, { [empId]: { [date]: 'W' } }), covers: roster.covers } : roster;
    if (staff(ix, r, p, date).includes(empId)) return 'already on this process';
    const d = duty(ix, r, empId, date);
    if (d.hours + Number(p.hours) > Number(e.capacity)) return 'no spare hours';
    if (d.shifts.length && !d.shifts.includes(p.shift)) return 'on a different shift';
    return null;
  }

  function score(ix, roster, empId, p, date) {
    const e = ix.emp[empId], b = ix.brand[p.brandId];
    let s = duty(ix, roster, empId, date).hours;
    if (ix.back[p.id].includes(empId)) s -= 100;
    if (ix.own[empId].some(id => ix.proc[id].brandId === p.brandId)) s -= 50;
    if (b && e.podId === b.podId) s -= 30;
    // spread cover work across people over the month
    s += roster.covers.filter(c => c.employeeId === empId).length * 0.2;
    return s;
  }

  const eligible = (ix, roster, p, date) => ix.db.employees
    .filter(e => !blocker(ix, roster, e.id, p, date))
    .map(e => ({ e, s: score(ix, roster, e.id, p, date) }))
    .sort((a, b) => a.s - b.s).map(x => x.e);

  // Fill one day's gaps with cover, hardest process first. Never changes anyone's day off.
  function fillDay(ix, roster, date) {
    const open = gaps(ix, roster, date)
      .map(g => ({ g, options: eligible(ix, roster, ix.proc[g.processId], date).length }))
      .sort((a, b) => a.options - b.options || Number(ix.proc[b.g.processId].hours) - Number(ix.proc[a.g.processId].hours));
    let added = 0;
    open.forEach(({ g }) => {
      for (let i = g.have; i < g.need; i++) {
        const c = eligible(ix, roster, ix.proc[g.processId], date)[0];
        if (!c) break;
        roster.covers.push({ date, employeeId: c.id, processId: g.processId });
        added++;
      }
    });
    return added;
  }

  // unfilled slots on a date if cover were allocated now (does not modify the roster)
  function simulate(ix, roster, date) {
    const t = { cells: roster.cells, covers: roster.covers.filter(c => c.date !== date) };
    const added = fillDay(ix, t, date);
    const missing = gaps(ix, t, date).reduce((s, g) => s + g.need - g.have, 0);
    return { missing, added };
  }

  function longestRun(ix, roster, empId, from, to) {
    let run = 0, best = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      run = status(ix, roster, empId, d) === 'W' ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  }

  function generate(db, month, previous) {
    const ix = indexDb(db), weeks = weeksOf(month), max = Number(db.settings.maxConsecutive);
    const roster = { month, cells: {}, covers: [], status: 'draft', log: [], compOffs: [] };
    const all = weeks.flat(), locked = new Set();
    db.employees.forEach(e => {
      roster.cells[e.id] = {};
      all.forEach(d => {
        // keep days already worked out in the previous month's roster
        const old = previous && d < month + '-01' && previous.cells[e.id] && previous.cells[e.id][d];
        if (old) { roster.cells[e.id][d] = old; locked.add(e.id + d); return; }
        let v = 'W';
        if (leaveOn(ix, e.id, d)) v = 'LV';
        else if ((e.unavailable || []).includes(dow(d))) { v = 'WO'; locked.add(e.id + d); }
        else if (ix.own[e.id].length && !ownOpen(ix, e.id, d).length) { v = ix.holiday[d] ? 'PH' : 'WO'; locked.add(e.id + d); }
        roster.cells[e.id][d] = v;
      });
    });
    if (previous) previous.covers.filter(c => c.date < month + '-01' && all.includes(c.date)).forEach(c => roster.covers.push(Object.assign({}, c)));
    const load = e => ix.own[e.id].reduce((s, id) => s + Number(ix.proc[id].hours), 0);
    // brand owners first; relief and leads then take offs on the quieter days
    const order = db.employees.slice().sort((a, b) => (load(b) > 0) - (load(a) > 0) || load(b) - load(a));

    weeks.forEach((week, w) => {
      const from = w ? weeks[w - 1][0] : week[0];
      order.forEach((e, i) => {
        const cells = roster.cells[e.id];
        // a day of approved leave counts towards the week's rest
        let need = Number(e.offsPerWeek) - week.filter(d => status(ix, roster, e.id, d) !== 'W').length;
        while (need > 0) {
          const options = week.filter(d => cells[d] === 'W' && !locked.has(e.id + d) && !leaveOn(ix, e.id, d));
          if (!options.length) break;
          let best = null;
          options.forEach(d => {
            cells[d] = 'WO';
            const sim = simulate(ix, roster, d);
            const over = Math.max(0, longestRun(ix, roster, e.id, from, week[6]) - max);
            const offCount = db.employees.filter(x => x.podId === e.podId && roster.cells[x.id][d] === 'WO').length;
            const cost = sim.missing * 1000 + over * 500 + sim.added * 3
              + ((e.preferredOff || []).includes(dow(d)) ? 0 : 20) + offCount * 4
              + ((week.indexOf(d) + i + w) % 7) * 0.1;
            cells[d] = 'W';
            if (!best || cost < best.cost) best = { d, cost };
          });
          cells[best.d] = 'WO';
          need--;
        }
      });
      repairWeek(ix, roster, week, locked, from);
      breakRuns(ix, roster, week, locked, from);
      week.forEach(d => fillDay(ix, roster, d));
    });
    return roster;
  }

  // Local search: move someone's weekly off if that reduces unfilled slots in the week
  function repairWeek(ix, roster, week, locked, from) {
    const max = Number(ix.db.settings.maxConsecutive);
    const miss = d => simulate(ix, roster, d).missing;
    for (let pass = 0; pass < 3; pass++) {
      let improved = false;
      week.forEach(day => {
        // only people trained for a process that is short that day can help
        const short = new Set(shortTypes(ix, roster, day));
        if (!short.size) return;
        ix.db.employees.forEach(e => {
          const cells = roster.cells[e.id];
          if (cells[day] !== 'WO' || locked.has(e.id + day) || !e.skills.some(s => short.has(s))) return;
          for (const other of week) {
            if (cells[other] !== 'W' || locked.has(e.id + other) || leaveOn(ix, e.id, other)) continue;
            const before = miss(day) + miss(other);
            cells[day] = 'W'; cells[other] = 'WO';
            if (miss(day) + miss(other) < before && longestRun(ix, roster, e.id, from, week[6]) <= max) { improved = true; break; }
            cells[day] = 'WO'; cells[other] = 'W';
          }
        });
      });
      if (!improved) break;
    }
  }

  // process types that are short on a day and that more staff could actually fix
  function shortTypes(ix, roster, day) {
    const t = { cells: roster.cells, covers: roster.covers.filter(c => c.date !== day) };
    fillDay(ix, t, day);
    return gaps(ix, t, day)
      .filter(g => g.need <= ix.db.employees.filter(e => e.skills.includes(ix.proc[g.processId].type)).length)
      .map(g => ix.proc[g.processId].type);
  }

  // Anyone over the consecutive-day limit: move their weekly off, or add a rest day,
  // but only where it does not create a new coverage gap. Otherwise it is flagged.
  function breakRuns(ix, roster, week, locked, from) {
    const max = Number(ix.db.settings.maxConsecutive);
    const total = () => week.reduce((s, d) => s + simulate(ix, roster, d).missing, 0);
    ix.db.employees.forEach(e => {
      const cells = roster.cells[e.id];
      const run = () => longestRun(ix, roster, e.id, from, week[6]);
      if (run() <= max) return;
      const before = total(); // unchanged days cancel out in the comparison
      const free = () => week.filter(d => cells[d] === 'W' && !locked.has(e.id + d) && !leaveOn(ix, e.id, d));
      for (const off of week.filter(d => cells[d] === 'WO' && !locked.has(e.id + d))) {
        for (const other of free()) {
          cells[off] = 'W'; cells[other] = 'WO';
          if (run() <= max && total() <= before) return;
          cells[off] = 'WO'; cells[other] = 'W';
        }
      }
      for (const d of free()) {
        cells[d] = 'WO';
        if (run() <= max && total() <= before) return;
        cells[d] = 'W';
      }
    });
  }

  function validate(db, roster) {
    const ix = indexDb(db), dates = monthDates(roster.month), out = [];
    const add = (severity, type, message, extra) => out.push(Object.assign({ severity, type, message }, extra));
    const pname = id => ix.brand[ix.proc[id].brandId].name + ' ' + ix.proc[id].type;
    dates.forEach(d => {
      gaps(ix, roster, d).forEach(g => add('error', 'Coverage', `${pname(g.processId)}: ${g.have} of ${g.need} staffed`, { date: d, processId: g.processId }));
      db.employees.forEach(e => {
        const x = duty(ix, roster, e.id, d), at = { date: d, employeeId: e.id };
        if (x.hours > Number(e.capacity)) add('error', 'Overload', `${e.name} has ${x.hours}h of work, limit ${e.capacity}h`, at);
        if (x.shifts.length > 1) add('error', 'Shift clash', `${e.name} is on both ${x.shifts.join(' and ')} shifts`, at);
        const working = status(ix, roster, e.id, d) === 'W';
        roster.covers.filter(c => c.date === d && c.employeeId === e.id && ix.proc[c.processId]).forEach(c => {
          if (!working) add('warn', 'Cover lost', `${e.name} was covering ${pname(c.processId)} but is now off`, at);
        });
        x.ids.filter(id => !e.skills.includes(ix.proc[id].type))
          .forEach(id => add('error', 'Skill', `${e.name} is assigned to ${pname(id)} without that skill`, at));
        if (working && x.ids.length && (e.unavailable || []).includes(dow(d)))
          add('error', 'Availability', `${e.name} is rostered on a day marked unavailable`, at);
        if (working && x.ids.length && (e.preferredOff || []).includes(dow(d)))
          add('pref', 'Preference', `${e.name} is working on a preferred day off`, at);
      });
    });
    const weeks = weeksOf(roster.month), all = weeks.flat();
    weeks.forEach(week => db.employees.forEach(e => {
      const off = week.filter(d => status(ix, roster, e.id, d) !== 'W').length;
      if (off < Number(e.offsPerWeek)) add('error', 'Weekly off', `${e.name} gets ${off} of ${e.offsPerWeek} days off in the week of ${week[0]}`, { date: week[0], employeeId: e.id });
    }));
    db.employees.forEach(e => {
      const n = longestRun(ix, roster, e.id, all[0], all[all.length - 1]);
      if (n > Number(db.settings.maxConsecutive)) add('error', 'Consecutive days', `${e.name} works ${n} days in a row`, { employeeId: e.id });
    });
    db.leaves.filter(l => l.status === 'pending' && ix.emp[l.employeeId] && l.from <= dates[dates.length - 1] && l.to >= dates[0])
      .forEach(l => add('warn', 'Pending leave', `${ix.emp[l.employeeId].name}: ${l.from} to ${l.to} awaits a decision`, { date: l.from, employeeId: l.employeeId }));
    return out;
  }

  // Ranked ways to close one gap, for the operations manager to choose from
  function suggest(db, roster, processId, date) {
    const ix = indexDb(db), p = ix.proc[processId], options = [], reasons = {};
    eligible(ix, roster, p, date).forEach(e => options.push({ kind: 'cover', employeeId: e.id, label: `${e.name} covers (already working, ${duty(ix, roster, e.id, date).hours}h of ${e.capacity}h used)` }));
    db.employees.forEach(e => {
      const s = status(ix, roster, e.id, date);
      if ((s === 'WO' || s === 'PH') && !blocker(ix, roster, e.id, p, date, true))
        options.push({ kind: 'callin', employeeId: e.id, label: `Call ${e.name} in on ${s === 'PH' ? 'the holiday' : 'their weekly off'} and owe a comp-off` });
      else { const why = blocker(ix, roster, e.id, p, date); if (why) reasons[why] = (reasons[why] || 0) + 1; }
    });
    const onLeave = ix.prim[processId].filter(id => leaveOn(ix, id, date)).map(id => ix.emp[id].name);
    return { options, reasons, onLeave };
  }

  function applyOption(db, roster, processId, date, option) {
    if (option.kind === 'callin') {
      (roster.cells[option.employeeId] = roster.cells[option.employeeId] || {})[date] = 'W';
      roster.compOffs.push({ employeeId: option.employeeId, date });
    }
    const ix = indexDb(db);
    if (!staff(ix, roster, ix.proc[processId], date).includes(option.employeeId))
      roster.covers.push({ date, employeeId: option.employeeId, processId });
  }

  function repair(db, roster) {
    const ix = indexDb(db);
    return monthDates(roster.month).reduce((s, d) => s + fillDay(ix, roster, d), 0);
  }

  const api = { dayOverrides, addDays, dow, monthDates, weeksOf, indexDb, required, status, duty, staff, gaps, generate, validate, suggest, applyOption, repair };
  root.Engine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
