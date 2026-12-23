(function () {
  const E = window.Engine, KEY = 'roster-v1';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const CAL = { ALL: '365 days', NO_HOLIDAY: 'Daily, holidays off', NO_SUN_HOLIDAY: 'Sundays + holidays off' };
  const CODE = { W: 'Working', WO: 'Weekly off', PH: 'Public holiday', PL: 'Planned leave', CO: 'Comp-off', UA: 'Sick / unavailable' };

  const fresh = () => ({ db: createSeed(), rosters: {}, month: '2027-01' });
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable: keep in memory */ } };

  let tab = 'Overview', view = 'Company', pick = '', setupTab = 'employees', filter = 'error';
  let ix, issues = [], watch = null; // leave whose impact is on screen
  const roster = () => S.rosters[S.month];
  const monthName = () => new Date(S.month + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const nice = d => `${DAYS[E.dow(d)]} ${d.slice(8)}/${d.slice(5, 7)}`;
  const pname = id => { const p = ix.proc[id]; return p ? `${ix.brand[p.brandId]?.name} ${p.type}` : id; };
  const log = text => { const r = roster(); if (r) r.log.unshift({ at: new Date().toLocaleString(), text, published: r.status === 'published' }); };
  const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');

  // Browser pop-ups are blocked in some viewers, so questions and notices are drawn in the page.
  function ask({ title, body = '', ok = 'Continue', input }) {
    return new Promise(resolve => {
      const box = $('ask');
      box.innerHTML = `<h2>${esc(title)}</h2>${body}${input ? `<label class="stack">${esc(input)}<textarea id="ask-input" rows="3"></textarea></label><p id="ask-error" class="note error" hidden>Write a reason to continue.</p>` : ''}
        <div class="row end"><button id="ask-no">Cancel</button><button id="ask-yes" class="primary">${esc(ok)}</button></div>`;
      const close = value => { box.close(); resolve(value); };
      $('ask-no').onclick = () => close(false);
      $('ask-yes').onclick = () => {
        const text = input ? $('ask-input').value.trim() : true;
        if (input && !text) { $('ask-error').hidden = false; return; }
        close(text);
      };
      box.oncancel = () => resolve(false);
      box.showModal();
    });
  }
  let toastTimer;
  function toast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
  }

  async function generate() {
    const prevMonth = E.addDays(S.month + '-01', -1).slice(0, 7);
    if (roster() && !await ask({ title: `Replace the ${monthName()} roster?`, body: '<p>Manual edits and cover choices for this month will be lost.</p>', ok: 'Replace roster' })) return;
    S.rosters[S.month] = E.generate(S.db, S.month, S.rosters[prevMonth]);
    log('Roster generated');
    render();
    toast('Roster generated for ' + monthName());
  }

  function render() {
    save();
    ix = E.indexDb(S.db);
    const r = roster();
    issues = r ? E.validate(S.db, r) : [];
    $('month').value = S.month;
    const errors = issues.filter(i => i.severity === 'error').length;
    const published = r && r.status === 'published';
    $('state').textContent = r ? `${published ? 'Published' : 'Draft'}, ${errors} blocking issue${errors === 1 ? '' : 's'}` : 'No roster yet';
    $('state').className = 'status ' + (!r ? '' : errors ? 'bad-state' : published ? 'live' : 'ok-state');
    $('publish').textContent = published ? 'Unpublish' : 'Publish';
    ['repair', 'publish', 'csv'].forEach(b => $(b).disabled = !r);
    $('tabs').innerHTML = ['Overview', 'Roster', 'Issues', 'Changes', 'Setup'].map(t => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('');
    const main = $('main');
    if (!r && tab !== 'Setup' && tab !== 'Changes') {
      main.innerHTML = `<p>No roster for ${esc(S.month)} yet. Click <b>Generate roster</b> to create one.</p>`;
      return;
    }
    main.innerHTML = { Overview: overview, Roster: rosterView, Issues: issuesView, Changes: changesView, Setup: setupView }[tab]();
  }

  function overview() {
    const count = s => issues.filter(i => i.severity === s).length;
    let need = 0, met = 0;
    const days = E.monthDates(S.month).map(d => {
      let n = 0, m = 0;
      S.db.processes.forEach(p => {
        const q = E.required(ix, p, d);
        n += q; m += Math.min(q, E.staff(ix, roster(), p, d).length);
      });
      need += n; met += m;
      return { d, n, short: n - m, broken: issues.filter(i => i.severity === 'error' && i.date === d).length };
    });
    const top = Math.max(1, ...days.map(x => x.n));
    const coverage = need ? (Math.floor(met / need * 1000) / 10) : 100;
    const bars = days.map(x => `<button class="day ${x.short ? 'short' : x.broken ? 'rule' : ''}" data-day="${x.d}"
        title="${nice(x.d)}: ${x.n - x.short} of ${x.n} slots staffed${x.broken ? ', ' + x.broken + ' issue(s)' : ''}${ix.holiday[x.d] ? ', ' + esc(ix.holiday[x.d]) : ''}">
        <span class="track"><span class="fill" style="height:${Math.round(x.n / top * 100)}%"></span></span>
        <span class="num">${x.d.slice(8)}</span><span class="wd">${DAYS[E.dow(x.d)][0]}</span></button>`).join('');
    const facts = [['Employees', S.db.employees.length], ['Brands', S.db.brands.length], ['Processes', S.db.processes.length],
      ['Blocking issues', count('error'), count('error') ? 'red' : ''], ['Warnings', count('warn')], ['Preference misses', count('pref')]];
    return `<section class="panel hero">
        <div class="hero-head"><div><h2>${esc(monthName())} coverage</h2><p class="muted">Each bar is one day. Height shows how many process slots clients need; red means some are unstaffed. Select a day to see it.</p></div>
        <div class="big ${met < need ? 'red' : ''}">${coverage}%<small>${met} of ${need} slots staffed</small></div></div>
        <div class="strip">${bars}</div>
      </section>
      <dl class="facts">${facts.map(f => `<div class="${f[2] || ''}"><dt>${f[0]}</dt><dd>${f[1]}</dd></div>`).join('')}</dl>
      <section class="panel"><h2>Change log</h2>${roster().log.length ? '<ul class="log">' + roster().log.slice(0, 15).map(l => `<li><time>${esc(l.at)}</time> ${esc(l.text)}${l.published ? ' <span class="tag warn">after publish</span>' : ''}</li>`).join('') + '</ul>' : '<p class="muted">Leave, edits and publishing will be listed here.</p>'}</section>`;
  }

  // ---------- roster views ----------
  const header = dates => `<thead><tr><th>Name</th>${dates.map(d => `<th class="${ix.holiday[d] ? 'PH' : ''}" title="${esc(ix.holiday[d] || '')}">${DAYS[E.dow(d)].slice(0, 2)}<br>${d.slice(8)}</th>`).join('')}</tr></thead>`;

  function employeeRows(emps, dates) {
    const bad = new Set(issues.filter(i => i.severity === 'error' && i.employeeId).map(i => i.employeeId + i.date));
    return emps.map(e => `<tr><th>${esc(e.name)}</th>${dates.map(d => {
      const s = E.status(ix, roster(), e.id, d), duty = E.duty(ix, roster(), e.id, d);
      const cover = roster().covers.some(c => c.date === d && c.employeeId === e.id);
      return `<td data-emp="${e.id}" data-date="${d}" class="${s} ${bad.has(e.id + d) ? 'bad' : ''} ${cover && s === 'W' ? 'cover' : ''}" title="${esc(CODE[s] + (duty.ids.length ? ': ' + duty.ids.map(pname).join(', ') : ''))}">${s}</td>`;
    }).join('')}</tr>`).join('');
  }

  function coverageRows(procs, dates) {
    return procs.map(p => `<tr><th>${esc(pname(p.id))}</th>${dates.map(d => {
      const n = E.required(ix, p, d), who = E.staff(ix, roster(), p, d);
      return `<td data-proc="${p.id}" data-date="${d}" class="${!n ? 'closed' : who.length < n ? 'bad' : 'W'}" title="${esc(who.map(i => ix.emp[i].name).join(', ') || 'nobody')}">${n ? who.length + '/' + n : '–'}</td>`;
    }).join('')}</tr>`).join('');
  }
  const grid = (dates, rows) => `<div class="scroll"><table class="grid">${header(dates)}<tbody>${rows}</tbody></table></div>`;

  function rosterView() {
    const db = S.db, dates = E.monthDates(S.month);
    const lists = {
      Pod: db.pods.map(p => [p.id, p.name]),
      Brand: db.brands.map(b => [b.id, b.name]),
      Process: [...new Set(db.processes.map(p => p.type))].map(t => [t, t]),
      Employee: db.employees.map(e => [e.id, e.name])
    };
    if (lists[view] && !lists[view].some(o => o[0] === pick)) pick = lists[view][0]?.[0] || '';
    let body = '';
    if (view === 'Company') body = grid(dates, employeeRows(db.employees, dates));
    if (view === 'Pod') {
      const pod = db.pods.find(p => p.id === pick);
      body = `<p>Pod lead: <b>${esc(ix.emp[pod?.leadId]?.name || 'not set')}</b></p>` + grid(dates, employeeRows(db.employees.filter(e => e.podId === pick), dates));
    }
    if (view === 'Brand') {
      const procs = db.processes.filter(p => p.brandId === pick);
      const ids = new Set(db.assignments.filter(a => procs.some(p => p.id === a.processId)).map(a => a.employeeId));
      roster().covers.filter(c => procs.some(p => p.id === c.processId)).forEach(c => ids.add(c.employeeId));
      body = `<ul>${procs.map(p => `<li><b>${esc(p.type)}</b>: ${CAL[p.calendar]}, minimum ${esc(p.minStaff)}${p.dayMin ? ' (' + esc(p.dayMin) + ')' : ''}. Primary: ${esc(ix.prim[p.id].map(i => ix.emp[i].name).join(', ') || 'none')}. Backup: ${esc(ix.back[p.id].map(i => ix.emp[i].name).join(', ') || 'none')}</li>`).join('')}</ul>
        <h2>Daily coverage (staffed / required)</h2>${grid(dates, coverageRows(procs, dates))}<h2>People</h2>${grid(dates, employeeRows(db.employees.filter(e => ids.has(e.id)), dates))}`;
    }
    if (view === 'Process') body = `<h2>Daily coverage (staffed / required)</h2>${grid(dates, coverageRows(db.processes.filter(p => p.type === pick), dates))}`;
    if (view === 'Employee' && ix.emp[pick]) {
      const r = roster(), codes = dates.map(d => E.status(ix, r, pick, d));
      const earned = Object.values(S.rosters).flatMap(x => x.compOffs).filter(c => c.employeeId === pick).length;
      const used = db.leaves.filter(l => l.employeeId === pick && l.type === 'CO' && l.status === 'approved').length;
      body = `<p>${Object.keys(CODE).map(k => `${CODE[k]}: <b>${codes.filter(c => c === k).length}</b>`).join(' · ')}<br>Comp-off days earned from call-ins: <b>${earned}</b> · comp-off requests approved: <b>${used}</b></p>
        <div class="scroll"><table><thead><tr><th>Date</th><th>Status</th><th>Processes</th><th>Hours</th></tr></thead><tbody>${dates.map((d, i) => {
          const x = E.duty(ix, r, pick, d);
          return `<tr><td data-emp="${pick}" data-date="${d}">${nice(d)}</td><td class="${codes[i]}">${CODE[codes[i]]}${ix.holiday[d] ? ' · ' + esc(ix.holiday[d]) : ''}</td><td>${esc(x.ids.map(pname).join(', '))}</td><td>${x.hours || ''}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    }
    return `<div class="row">${['Company', 'Pod', 'Brand', 'Process', 'Employee'].map(v => `<button data-view="${v}" class="${v === view ? 'primary' : ''}">${v}</button>`).join('')}
      ${lists[view] ? `<select id="pick">${options(lists[view], pick)}</select>` : ''}</div>
      <p class="muted">W working · WO weekly off · PH holiday · PL planned leave · CO comp-off · UA unavailable · green border = covering another process · red = problem. Click a cell to edit.</p>${body}`;
  }

  // ---------- issues ----------
  function issuesView() {
    const list = issues.filter(i => filter === 'all' || i.severity === filter);
    const label = { error: 'Mandatory', warn: 'Warning', pref: 'Preference' };
    return `<div class="row">Show <select id="filter">${options([['error', 'Mandatory rules'], ['warn', 'Warnings'], ['pref', 'Preferences'], ['all', 'Everything']], filter)}</select> <span>${list.length} item(s)</span></div>
      ${list.length ? `<div class="scroll"><table><thead><tr><th>Level</th><th>Date</th><th>Type</th><th>What is wrong</th><th></th></tr></thead><tbody>${list.slice(0, 300).map(i => `<tr>
        <td><span class="tag ${i.severity}">${label[i.severity]}</span></td><td>${i.date ? nice(i.date) : 'Month'}</td><td>${esc(i.type)}</td><td>${esc(i.message)}</td>
        <td>${i.type === 'Coverage' ? `<button data-proc="${i.processId}" data-date="${i.date}">Resolve</button>` : i.employeeId && i.date ? `<button data-emp="${i.employeeId}" data-date="${i.date}">Edit</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p>Nothing in this category.</p>'}`;
  }

  // ---------- resolve / edit dialogs ----------
  function openDialog(html) { $('dlg').innerHTML = html + '<div class="row"><button data-close>Close</button></div>'; if (!$('dlg').open) $('dlg').showModal(); }

  function resolveDialog(processId, date) {
    const p = ix.proc[processId], need = E.required(ix, p, date), who = E.staff(ix, roster(), p, date);
    const s = E.suggest(S.db, roster(), processId, date);
    openDialog(`<h2>${esc(pname(processId))} on ${nice(date)}</h2>
      <p>Staffed <b>${who.length}</b> of <b>${need}</b>${who.length ? ': ' + esc(who.map(i => ix.emp[i].name).join(', ')) : ''}.
      ${s.onLeave.length ? '<br>On leave: ' + esc(s.onLeave.join(', ')) : ''}</p>
      ${who.length >= need ? '<p>This process is covered.</p>' : s.options.length
        ? '<p>Options, best first:</p>' + s.options.slice(0, 6).map((o, i) => `<div class="row"><button class="primary" data-apply="${i}">Apply</button> ${esc(o.label)}</div>`).join('')
        : `<p class="bad">Nobody can take this. Reasons: ${esc(Object.entries(s.reasons).map(([k, v]) => `${v} ${k}`).join(', '))}. Change the requirement, add a trained person, or agree a reduced service with the client.</p>`}`);
    $('dlg').querySelectorAll('[data-apply]').forEach(b => b.onclick = () => {
      const o = s.options[b.dataset.apply];
      E.applyOption(S.db, roster(), processId, date, o);
      log(`${pname(processId)} on ${date}: ${o.label}`);
      render(); resolveDialog(processId, date);
    });
  }

  function cellDialog(empId, date) {
    const e = ix.emp[empId], r = roster(), now = E.status(ix, r, empId, date), x = E.duty(ix, r, empId, date);
    const onLeave = ['PL', 'CO', 'UA'].includes(now);
    const covers = r.covers.filter(c => c.date === date && c.employeeId === empId);
    openDialog(`<h2>${esc(e.name)} · ${nice(date)}</h2>
      <p>${CODE[now]}. ${x.ids.length ? 'Handling ' + esc(x.ids.map(pname).join(', ')) + ` (${x.hours}h of ${esc(e.capacity)}h).` : ''}</p>
      ${onLeave ? '<p>This day is an approved leave. Change it under Changes.</p>' : `<div class="row">Set day to <select id="d-status">${options([['W', 'Working'], ['WO', 'Weekly off'], ['PH', 'Public holiday']], now)}</select></div>
      <div class="row">Add cover <select id="d-cover"><option value="">choose process</option>${options(S.db.processes.filter(p => E.required(ix, p, date) && !x.ids.includes(p.id)).map(p => [p.id, pname(p.id)]), '')}</select></div>`}
      ${covers.map(c => `<div class="row">Covering ${esc(pname(c.processId))} <button data-uncover="${c.processId}">Remove</button></div>`).join('')}`);
    const done = text => {
      log(`${e.name} on ${date}: ${text}`);
      render();
      const hit = issues.filter(i => i.date === date && i.severity === 'error');
      cellDialog(empId, date);
      $('dlg').insertAdjacentHTML('afterbegin', `<p class="tag ${hit.length ? 'error' : 'pref'}">${hit.length ? esc(hit.length + ' mandatory issue(s) on this date: ' + hit.slice(0, 3).map(i => i.message).join('; ')) : 'Checked: no mandatory issues on this date.'}</p>`);
    };
    const st = $('d-status'), cv = $('d-cover');
    if (st) st.onchange = () => { (r.cells[empId] = r.cells[empId] || {})[date] = st.value; done('set to ' + CODE[st.value]); };
    if (cv) cv.onchange = () => { if (cv.value) { r.covers.push({ date, employeeId: empId, processId: cv.value }); done('added cover for ' + pname(cv.value)); } };
    $('dlg').querySelectorAll('[data-uncover]').forEach(b => b.onclick = () => {
      r.covers = r.covers.filter(c => !(c.date === date && c.employeeId === empId && c.processId === b.dataset.uncover));
      roster().covers = r.covers;
      done('removed cover for ' + pname(b.dataset.uncover));
    });
  }

  function fillGaps() {
    const before = roster().covers.length;
    E.repair(S.db, roster());
    const added = roster().covers.slice(before);
    log(`Fill gaps added ${added.length} cover assignment(s)`);
    render();
    showFillResult(added);
  }
  function showFillResult(added) {
    const open = E.monthDates(S.month).flatMap(d => E.gaps(ix, roster(), d));
    const other = issues.filter(i => i.severity === 'error' && i.type !== 'Coverage').length;
    openDialog(`<h2>Fill gaps: ${added.length ? `added ${added.length} cover assignment(s)` : 'nothing to add'}</h2>
      ${added.length ? '<ul>' + added.slice(0, 10).map(c => `<li>${nice(c.date)}: ${esc(ix.emp[c.employeeId].name)} covers ${esc(pname(c.processId))}</li>`).join('') + '</ul>' : ''}
      ${open.length ? `<p class="note error">${open.length} gap(s) need your decision, because nobody already working can take them.</p>
        ${open.slice(0, 12).map(g => `<div class="row"><button data-proc="${g.processId}" data-date="${g.date}">Resolve</button> ${nice(g.date)}: ${esc(pname(g.processId))}, ${g.have} of ${g.need}</div>`).join('')}`
        : '<p class="note pref">Every required process is covered.</p>'}
      ${other ? `<p class="muted">${other} other rule issue(s) are listed under Issues. Fill gaps only adds cover; it does not move days off.</p>` : ''}`);
  }

  // ---------- changes (leave after generation) ----------
  function changesView() {
    const emps = S.db.employees.map(e => [e.id, e.name]), first = S.month + '-07';
    const rows = S.db.leaves.map(l => `<tr><td>${esc(ix.emp[l.employeeId]?.name)}</td><td>${esc(l.from)}</td><td>${esc(l.to)}</td><td>${CODE[l.type]}</td><td>${esc(l.status)}</td>
      <td>${l.status !== 'approved' ? `<button data-leave="${l.id}" data-act="approved">Approve</button>` : ''} ${l.status === 'pending' ? `<button data-leave="${l.id}" data-act="rejected">Reject</button>` : ''} <button data-leave="${l.id}" data-act="delete">Delete</button></td></tr>`).join('');
    return `<h2>Record leave or unavailability</h2>
      <div class="row"><select id="l-emp">${options(emps, 'E09')}</select>
        <label>From <input type="date" id="l-from" value="${first}"></label><label>To <input type="date" id="l-to" value="${first}"></label>
        <select id="l-type">${options([['UA', CODE.UA], ['PL', CODE.PL], ['CO', CODE.CO]], 'UA')}</select>
        <button id="l-preview">Preview impact</button><button id="l-add" class="primary">Approve and apply</button><button id="l-pending">Save as pending</button></div>
      <div id="impact">${watch ? impactHtml(openGaps(watch)) : ''}</div>
      <h2>All requests</h2><div class="scroll"><table><thead><tr><th>Employee</th><th>From</th><th>To</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function readLeave(status) {
    const l = { id: 'L' + Date.now(), employeeId: $('l-emp').value, from: $('l-from').value, to: $('l-to').value, type: $('l-type').value, status };
    if (!l.from || !l.to || l.to < l.from) { toast('Choose an end date on or after the start date.'); return null; }
    return l;
  }
  // gaps that this leave would add, for every roster month it touches
  function impactOf(leave) {
    const out = [];
    Object.values(S.rosters).forEach(r => E.monthDates(r.month).filter(d => d >= leave.from && d <= leave.to).forEach(d => {
      const after = E.gaps(E.indexDb({ ...S.db, leaves: [...S.db.leaves, { ...leave, status: 'approved' }] }), r, d);
      const before = E.gaps(ix, r, d);
      after.filter(g => !before.some(b => b.processId === g.processId && b.have === g.have)).forEach(g => out.push(g));
    }));
    return out;
  }
  const openGaps = leave => Object.values(S.rosters).flatMap(r => E.monthDates(r.month)
    .filter(d => d >= leave.from && d <= leave.to).flatMap(d => E.gaps(ix, r, d)));
  const impactHtml = gaps => gaps.length
    ? `<p class="note error">${gaps.length} coverage gap(s)</p><ul>${gaps.map(g => `<li>${nice(g.date)}: ${esc(pname(g.processId))} drops to ${g.have} of ${g.need} ${g.date.startsWith(S.month) ? `<button data-proc="${g.processId}" data-date="${g.date}">Resolve</button>` : ''}</li>`).join('')}</ul>`
    : '<p class="note pref">No coverage gaps on these dates: the team can maintain cover (or no roster exists for them yet).</p>';

  // ---------- setup ----------
  const dayOpts = DAYS.map((d, i) => [i, d]);
  const SETUP = {
    employees: { title: 'Employees', blank: () => ({ name: 'New person', podId: S.db.pods[0]?.id, skills: ['CS'], offsPerWeek: 1, preferredOff: [0], unavailable: [], capacity: 9 }),
      fields: [['name', 'Name'], ['podId', 'Pod', 'select', () => S.db.pods.map(p => [p.id, p.name])], ['skills', 'Skills', 'multi', () => types().map(t => [t, t])], ['offsPerWeek', 'Offs / week', 'number'], ['capacity', 'Max hours / day', 'number'], ['preferredOff', 'Preferred off', 'multi', () => dayOpts], ['unavailable', 'Never available', 'multi', () => dayOpts]] },
    pods: { title: 'Pods', blank: () => ({ name: 'New pod', leadId: '' }), fields: [['name', 'Name'], ['leadId', 'Pod lead', 'select', () => [['', 'none'], ...S.db.employees.map(e => [e.id, e.name])]]] },
    brands: { title: 'Brands', blank: () => ({ name: 'New brand', podId: S.db.pods[0]?.id }), fields: [['name', 'Name'], ['podId', 'Pod', 'select', () => S.db.pods.map(p => [p.id, p.name])]] },
    processes: { title: 'Processes', blank: () => ({ brandId: S.db.brands[0]?.id, type: 'CS', calendar: 'ALL', minStaff: 1, dayMin: '', shift: 'Day', hours: 2 }),
      fields: [['brandId', 'Brand', 'select', () => S.db.brands.map(b => [b.id, b.name])], ['type', 'Process (CS, ACC, ...)'], ['calendar', 'Calendar', 'select', () => Object.entries(CAL)], ['minStaff', 'Min staff', 'number'], ['dayMin', 'Day overrides, e.g. Sat=1'], ['shift', 'Shift', 'select', () => [['Day', 'Day'], ['Evening', 'Evening']]], ['hours', 'Hours', 'number']] },
    assignments: { title: 'Assignments', blank: () => ({ employeeId: S.db.employees[0]?.id, processId: S.db.processes[0]?.id, role: 'primary' }),
      fields: [['employeeId', 'Employee', 'select', () => S.db.employees.map(e => [e.id, e.name])], ['processId', 'Process', 'select', () => S.db.processes.map(p => [p.id, pname(p.id)])], ['role', 'Role', 'select', () => [['primary', 'Primary'], ['backup', 'Backup']]]] },
    holidays: { title: 'Holidays', blank: () => ({ date: S.month + '-01', name: 'Holiday' }), fields: [['date', 'Date', 'date'], ['name', 'Name']] }
  };
  const types = () => [...new Set(['CS', 'ACC', 'NDR', 'RET', ...S.db.processes.map(p => p.type)])];

  function setupView() {
    const c = SETUP[setupTab];
    const cell = (row, [k, , type, opts], i) => {
      const at = `data-i="${i}" data-k="${k}"`;
      if (type === 'select') return `<select ${at}>${options(opts(), row[k])}</select>`;
      if (type === 'multi') return `<select multiple ${at}>${opts().map(([v, t]) => `<option value="${v}" ${(row[k] || []).includes(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      return `<input type="${type || 'text'}" ${at} value="${esc(row[k])}" ${type === 'number' ? 'min="0" style="width:80px"' : ''}>`;
    };
    return `<div class="row">${Object.entries(SETUP).map(([k, v]) => `<button data-setup="${k}" class="${k === setupTab ? 'primary' : ''}">${v.title}</button>`).join('')}</div>
      <div class="row"><button id="add">Add to ${c.title.toLowerCase()}</button>
        <label>Max consecutive working days <input type="number" id="maxrun" min="1" value="${esc(S.db.settings.maxConsecutive)}" style="width:70px"></label>
        <button id="backup">Download data backup</button><label>Restore <input type="file" id="restore" accept=".json"></label><button id="reset">Reset sample data</button></div>
      <p class="muted">Changes save immediately and are re-validated. Use Fill gaps or Generate roster to reschedule. Ctrl/Cmd-click selects several options.</p>
      <div class="scroll"><table class="setup"><thead><tr>${c.fields.map(f => `<th>${f[1]}</th>`).join('')}<th></th></tr></thead>
      <tbody>${S.db[setupTab].map((row, i) => `<tr>${c.fields.map(f => `<td>${cell(row, f, i)}</td>`).join('')}<td><button data-del="${i}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  }

  async function remove(kind, i) {
    const db = S.db, [row] = db[kind].slice(i, i + 1);
    if (kind === 'pods' && (db.employees.some(e => e.podId === row.id) || db.brands.some(b => b.podId === row.id))) return toast('Move this pod\'s employees and brands to another pod first.');
    if (!await ask({ title: 'Delete this record?', body: '<p>Anything linked to it is removed too.</p>', ok: 'Delete' })) return;
    db[kind].splice(i, 1);
    const dropProcs = kind === 'brands' ? db.processes.filter(p => p.brandId === row.id).map(p => p.id) : kind === 'processes' ? [row.id] : [];
    db.processes = db.processes.filter(p => !dropProcs.includes(p.id));
    db.assignments = db.assignments.filter(a => !dropProcs.includes(a.processId) && !(kind === 'employees' && a.employeeId === row.id));
    Object.values(S.rosters).forEach(r => r.covers = r.covers.filter(c => !dropProcs.includes(c.processId) && !(kind === 'employees' && c.employeeId === row.id)));
    if (kind === 'employees') {
      db.leaves = db.leaves.filter(l => l.employeeId !== row.id);
      db.pods.forEach(p => { if (p.leadId === row.id) p.leadId = ''; });
      Object.values(S.rosters).forEach(r => { delete r.cells[row.id]; r.compOffs = r.compOffs.filter(c => c.employeeId !== row.id); });
    }
    render();
  }

  function download(name, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  // quote every value and neutralise spreadsheet formulas
  const csvCell = v => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  // Excel turns ISO dates into date cells that show as #### in narrow columns, so dates are written as short labels.
  function exportCsv() {
    const dates = E.monthDates(S.month), r = roster();
    const label = d => `${DAYS[E.dow(d)]} ${d.slice(8)}`;
    const rows = [[`Roster for ${monthName()} (${r.status})`], ['W working, WO weekly off, PH holiday, PL planned leave, CO comp-off, UA unavailable'], [],
      ['Employee', 'Pod', ...dates.map(label)]];
    S.db.employees.forEach(e => rows.push([e.name, S.db.pods.find(p => p.id === e.podId)?.name || '', ...dates.map(d => E.status(ix, r, e.id, d))]));
    rows.push([], ['Daily assignments'], ['Day', 'Employee', 'Hours', 'Processes']);
    dates.forEach(d => S.db.employees.forEach(e => {
      const x = E.duty(ix, r, e.id, d);
      if (x.ids.length) rows.push([label(d), e.name, x.hours, x.ids.map(pname).join('; ')]);
    }));
    download(`roster-${S.month}.csv`, '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    toast('CSV downloaded');
  }

  async function publish() {
    const r = roster();
    if (r.status === 'published') {
      if (!await ask({ title: `Unpublish ${monthName()}?`, body: '<p>The roster goes back to draft.</p>', ok: 'Unpublish' })) return;
      r.status = 'draft';
      log('Unpublished');
      render();
      return toast('Back to draft');
    }
    const errors = issues.filter(i => i.severity === 'error');
    const answer = await ask(errors.length
      ? { title: `Publish with ${errors.length} open issue(s)?`, body: `<ul>${errors.slice(0, 5).map(i => `<li>${i.date ? nice(i.date) + ': ' : ''}${esc(i.message)}</li>`).join('')}</ul>`, input: 'Reason for publishing anyway', ok: 'Publish anyway' }
      : { title: `Publish ${monthName()}?`, body: '<p>No mandatory rule is broken.</p>', ok: 'Publish' });
    if (!answer) return;
    r.status = 'published';
    log('Published' + (errors.length ? ` with ${errors.length} open issue(s). Reason: ${answer}` : ' with no mandatory issues'));
    render();
    toast(monthName() + ' published');
  }

  // ---------- events ----------
  document.addEventListener('click', ev => {
    const t = ev.target.closest('button, td[data-date]');
    if (!t) return;
    const d = t.dataset;
    if (d.tab) { tab = d.tab; render(); }
    else if (d.view) { view = d.view; render(); }
    else if (d.day) { tab = 'Issues'; filter = 'error'; render(); }
    else if (d.setup) { setupTab = d.setup; render(); }
    else if (d.close !== undefined) $('dlg').close();
    else if (d.proc && d.date) resolveDialog(d.proc, d.date);
    else if (d.emp && d.date && roster()) cellDialog(d.emp, d.date);
    else if (d.del !== undefined) remove(setupTab, Number(d.del));
    else if (d.leave) {
      const l = S.db.leaves.find(x => x.id === d.leave);
      if (d.act === 'delete') S.db.leaves = S.db.leaves.filter(x => x !== l); else l.status = d.act;
      log(`Leave for ${ix.emp[l.employeeId]?.name} (${l.from} to ${l.to}) ${d.act === 'delete' ? 'deleted' : d.act}`);
      render();
    }
    else if (t.id === 'generate') generate();
    else if (t.id === 'repair') fillGaps();
    else if (t.id === 'publish') publish();
    else if (t.id === 'csv') exportCsv();
    else if (t.id === 'add') { S.db[setupTab].push({ id: setupTab[0].toUpperCase() + Date.now(), ...SETUP[setupTab].blank() }); render(); const s = document.querySelector('.scroll'); s.scrollTop = s.scrollHeight; }
    else if (t.id === 'backup') download('roster-backup.json', JSON.stringify(S, null, 2), 'application/json');
    else if (t.id === 'reset') { ask({ title: 'Reset to sample data?', body: '<p>All data and rosters in this browser are discarded.</p>', ok: 'Reset' }).then(yes => { if (yes) { S = fresh(); S.rosters[S.month] = E.generate(S.db, S.month); watch = null; render(); toast('Sample data restored'); } }); }
    else if (t.id === 'l-preview') { const l = readLeave('approved'); if (l) $('impact').innerHTML = impactHtml(impactOf(l)); }
    else if (t.id === 'l-add' || t.id === 'l-pending') {
      const approved = t.id === 'l-add', l = readLeave(approved ? 'approved' : 'pending');
      if (!l) return;
      S.db.leaves.push(l);
      watch = approved ? l : null;
      log(`${CODE[l.type]} ${l.status} for ${ix.emp[l.employeeId].name}, ${l.from} to ${l.to}`);
      render();
    }
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'month') { if (t.value) { S.month = t.value; render(); } }
    else if (t.id === 'pick') { pick = t.value; render(); }
    else if (t.id === 'filter') { filter = t.value; render(); }
    else if (t.id === 'maxrun') { S.db.settings.maxConsecutive = Math.max(1, Number(t.value) || 6); render(); }
    else if (t.id === 'restore' && t.files[0]) {
      t.files[0].text().then(text => {
        try { const x = JSON.parse(text); if (!x.db?.employees || !x.rosters) throw new Error(); S = x; render(); }
        catch (e) { toast('That file is not a roster backup.'); }
      });
    }
    else if (t.dataset.k) {
      const row = S.db[setupTab][t.dataset.i], k = t.dataset.k;
      if (t.multiple) row[k] = [...t.selectedOptions].map(o => /Off|unavailable/.test(k) ? Number(o.value) : o.value);
      else row[k] = t.type === 'number' ? Math.max(0, Number(t.value) || 0) : t.value.trim();
      render();
    }
  });

  if (!roster()) S.rosters[S.month] = E.generate(S.db, S.month);
  render();
})();
