/* Fictional sample data. Everything here is editable in the Setup tab. */
(function (root) {
  const TYPES = ['CS', 'ACC', 'NDR', 'RET'];
  const HOURS = { CS: 4, ACC: 2, NDR: 2, RET: 2 };

  function createSeed() {
    const db = { settings: { maxConsecutive: 6 }, pods: [], employees: [], brands: [], processes: [], assignments: [], leaves: [], holidays: [] };
    const names = ['Aarav','Diya','Kabir','Isha','Rohan','Meera','Vivaan','Anaya','Arjun','Saanvi','Aditya','Kiara','Reyansh','Myra','Ishaan','Tara','Dhruv','Nisha','Yash','Pooja','Karan','Sneha','Manav','Riya','Nikhil','Aisha','Varun','Neha','Sahil','Kavya','Omkar','Priya','Harsh','Simran','Tejas','Mitali','Aman','Shruti','Parth','Gauri'];
    let n = 0, b = 0, a = 0;
    const employee = (podId, extra) => {
      const e = Object.assign({ id: 'E' + String(n + 1).padStart(2, '0'), name: names[n], podId, skills: TYPES.slice(0, 3), offsPerWeek: 1, unavailable: [], preferredOff: [(n * 3) % 7], capacity: 9 }, extra);
      n++; db.employees.push(e); return e;
    };
    const brand = (name, podId) => { const x = { id: 'B' + String(++b).padStart(2, '0'), name, podId }; db.brands.push(x); return x; };
    const process = (br, type, calendar, extra) => {
      const p = Object.assign({ id: br.id + '-' + type, brandId: br.id, type, calendar, minStaff: 1, dayMin: '', shift: 'Day', hours: HOURS[type] }, extra);
      db.processes.push(p); return p;
    };
    const assign = (e, p, role = 'primary') => db.assignments.push({ id: 'A' + (++a), employeeId: e.id, processId: p.id, role });

    const pods = ['Falcon', 'Orchid', 'Comet', 'Banyan'];
    const leads = [];
    pods.forEach((name, i) => {
      const id = 'P' + (i + 1);
      const lead = employee(id, { skills: TYPES.slice(), capacity: 6, preferredOff: [0] });
      db.pods.push({ id, name: name + ' Pod', leadId: lead.id });
      leads.push(lead);
      employee(id, { skills: TYPES.slice(), preferredOff: [2 + (i % 3)] });
    });

    // 20 single-owner brands (80% of 25)
    const singles = ['Aurelia Skin','BrewNest','Cotton Kind','Desi Crunch','EverFit Gear','Fable & Fern','GlowTheory','Hearth Home','Indigo Lane','JuniorJoy','Kettle Co','LumaWear','MintLeaf Care','NutriNook','OakTrail','PawPal','Quill Studio','RootRitual','SnugSleep','Terra Bottle'];
    const calendars = ['ALL', 'NO_SUN_HOLIDAY', 'NO_HOLIDAY', 'NO_SUN_HOLIDAY'];
    singles.forEach((name, i) => {
      const podId = 'P' + (i % 4 + 1);
      const br = brand(name, podId);
      const cal = calendars[(i + Math.floor(i / 4)) % 4];
      const types = i % 3 === 0 ? ['CS', 'ACC', 'NDR'] : i % 3 === 1 ? ['CS', 'NDR'] : ['CS', 'ACC'];
      const owner = employee(podId);
      types.forEach(t => {
        // one brand shows two calendars: CS runs daily, ACC rests on Sundays and holidays
        const c = i === 0 && t !== 'CS' ? 'NO_SUN_HOLIDAY' : cal;
        assign(owner, process(br, t, c, { shift: i % 9 === 4 ? 'Evening' : 'Day' }));
      });
    });

    // 5 shared brands with 2 or 3 people
    const shared = (name, podId, size, cal) => {
      const br = brand(name, podId);
      const team = Array.from({ length: size }, () => employee(podId, { skills: TYPES.slice() }));
      const cs = process(br, 'CS', 'ALL', size === 3 ? { minStaff: 2, dayMin: 'Sat=1, Sun=1' } : {});
      const acc = process(br, 'ACC', cal);
      const ndr = process(br, 'NDR', cal);
      assign(team[0], cs);
      assign(team[1], acc); assign(team[1], ndr);
      if (size === 3) { assign(team[2], cs); assign(team[2], process(br, 'RET', 'NO_SUN_HOLIDAY')); }
      else assign(team[1], cs, 'backup');
      assign(leads[Number(podId[1]) - 1], cs, 'backup');
    };
    shared('UrbanSpice', 'P1', 2, 'NO_HOLIDAY');
    shared('VelvetVine', 'P2', 3, 'NO_SUN_HOLIDAY');
    shared('WildBloom', 'P3', 2, 'NO_SUN_HOLIDAY');
    shared('Yumra Foods', 'P4', 3, 'NO_HOLIDAY');
    shared('Zenkart', 'P1', 2, 'ALL');

    db.holidays = [
      { id: 'H1', date: '2026-12-25', name: 'Christmas' },
      { id: 'H2', date: '2027-01-01', name: "New Year's Day" },
      { id: 'H3', date: '2027-01-26', name: 'Republic Day' },
      { id: 'H4', date: '2027-03-22', name: 'Holi' }
    ];
    db.leaves = [
      { id: 'L1', employeeId: 'E09', from: '2027-01-11', to: '2027-01-13', type: 'PL', status: 'approved' },
      { id: 'L2', employeeId: 'E14', from: '2027-01-18', to: '2027-01-18', type: 'CO', status: 'approved' },
      { id: 'L3', employeeId: 'E30', from: '2027-01-21', to: '2027-01-22', type: 'PL', status: 'approved' },
      { id: 'L4', employeeId: 'E17', from: '2027-01-28', to: '2027-01-29', type: 'PL', status: 'pending' }
    ];
    return db;
  }
  root.createSeed = createSeed;
  if (typeof module !== 'undefined') module.exports = { createSeed };
})(typeof window !== 'undefined' ? window : globalThis);
