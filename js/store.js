// Data layer: medicines and dose logs in localStorage. All dates are local time.
const Store = (() => {
  const KEY = 'medreminder.v1';
  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeKey = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const at = (day, time) => new Date(`${day}T${time}:00`);

  const blank = () => ({ meds: [], logs: {} });
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return saved && Array.isArray(saved.meds) ? saved : blank();
    } catch {
      return blank();
    }
  }
  let data = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(data));
  const reload = () => { data = load(); };

  const activeMeds = () => data.meds.filter((m) => !m.archivedAt);
  const getMed = (id) => activeMeds().find((m) => m.id === id);
  const currentTimes = (med) => med.schedules[med.schedules.length - 1].times;

  // A changed schedule is appended, so earlier days keep the times they had.
  function saveMed({ id, name, dose, instruction, times }, now = Date.now()) {
    const sorted = [...new Set(times)].sort();
    let med = id && getMed(id);
    if (!med) {
      med = { id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, schedules: [] };
      data.meds.push(med);
    }
    Object.assign(med, { name, dose, instruction });
    if (!med.schedules.length || currentTimes(med).join() !== sorted.join()) {
      med.schedules.push({ from: now, times: sorted });
    }
    save();
    return med;
  }

  function removeMed(id) {
    const med = getMed(id);
    if (!med) return;
    med.archivedAt = Date.now();
    save();
  }

  // Doses for one day. status: taken | overdue (today) | missed (past) | pending.
  // counted: whether the dose belongs in the adherence statistics.
  function dosesFor(day, now = new Date()) {
    const today = dateKey(now);
    const doses = [];
    for (const med of data.meds) {
      const scheduled = new Set();
      med.schedules.forEach((s, i) => {
        const until = med.schedules[i + 1]?.from ?? med.archivedAt ?? Infinity;
        for (const t of s.times) {
          const ms = at(day, t).getTime();
          if (ms >= s.from && ms < until) scheduled.add(t);
        }
      });
      const shown = new Set(scheduled);
      if (day === today && !med.archivedAt) currentTimes(med).forEach((t) => shown.add(t));
      const prefix = `${day}|${med.id}|`;
      Object.keys(data.logs).filter((k) => k.startsWith(prefix)).forEach((k) => shown.add(k.slice(prefix.length)));

      for (const time of shown) {
        const key = prefix + time;
        const log = data.logs[key];
        const due = at(day, time) <= now;
        let status = 'pending';
        if (log) status = 'taken';
        else if (due) status = day === today ? 'overdue' : 'missed';
        const counted = Boolean(log) || (due && scheduled.has(time));
        doses.push({ key, day, time, med, status, takenAt: log?.at, counted });
      }
    }
    return doses.sort((a, b) => a.time.localeCompare(b.time) || a.med.name.localeCompare(b.med.name));
  }

  function markTaken(key, now = new Date()) {
    data.logs[key] = { at: timeKey(now) };
    save();
  }
  function unmark(key) {
    delete data.logs[key];
    save();
  }

  // Sample medicines with two weeks of history, for trying the app out.
  function loadSample(now = new Date()) {
    data = blank();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14).getTime();
    saveMed({ name: 'Paracetamol', dose: '500 mg', instruction: 'Selepas makan', times: ['21:00'] }, start);
    saveMed({ name: 'Amlodipine', dose: '5 mg', instruction: 'Selepas makan', times: ['08:00'] }, start + 1);
    saveMed({ name: 'Metformin', dose: '500 mg', instruction: 'Semasa makan', times: ['14:00'] }, start + 2);
    let n = 0;
    for (let back = 14; back >= 0; back--) {
      const day = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
      for (const d of dosesFor(day, now)) {
        const skip = back === 0 ? d.med.name !== 'Amlodipine' : ++n % 7 === 0;
        if (!skip && at(day, d.time) <= now) data.logs[d.key] = { at: d.time };
      }
    }
    save();
  }

  return { dateKey, timeKey, at, reload, activeMeds, getMed, currentTimes, saveMed, removeMed, dosesFor, markTaken, unmark, loadSample };
})();

if (typeof module !== 'undefined') module.exports = Store;
