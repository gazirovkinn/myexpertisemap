/* MyExpertiseMap demo engine: strengths, role match, next-course advice, SVG map.
   Pure functions over window.MEM_DATA (built by tools/build_data.py). No network. */
(function () {
  "use strict";
  const D = window.MEM_DATA;
  const byId = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  const courses = byId(D.courses);
  const skills = byId(D.skills);
  const fields = byId(D.fields);
  const roles = byId(D.roles);
  const linksByCourse = {};
  const linksBySkill = {};
  for (const l of D.links) {
    (linksByCourse[l.course] = linksByCourse[l.course] || []).push(l);
    (linksBySkill[l.skill] = linksBySkill[l.skill] || []).push(l);
  }

  // Austrian scale: 1 = Sehr gut (best) ... 4 = Genügend, 5 = Nicht genügend (failed).
  const GRADE_FACTOR = { 1: 1.0, 2: 0.9, 3: 0.8, 4: 0.7, 5: 0 };
  const NO_GRADE = 0.8;
  const SCALE = 4; // evidence points at which strength reaches 63 %
  const gradeFactor = (g) => (g == null || g === "" ? NO_GRADE : GRADE_FACTOR[g] ?? NO_GRADE);
  const toStrength = (E) => 1 - Math.exp(-E / SCALE);
  const LEVELS = [[0.75, "strong"], [0.5, "solid"], [0.25, "working"], [0.0001, "introduced"]];
  const levelWord = (s) => (LEVELS.find(([t]) => s >= t) || [0, "none"])[1];
  // role requirement levels -> target strength
  const TARGET = { 1: 0.3, 2: 0.55, 3: 0.75 };
  const NEED_WORD = { 1: "basic", 2: "solid", 3: "strong" };

  /** ticked: {courseId: grade|null}  ->  {skillId: {E, s, evidence:[...]}} */
  function strengths(ticked) {
    const out = {};
    for (const [cid, grade] of Object.entries(ticked)) {
      const f = gradeFactor(grade);
      for (const l of linksByCourse[cid] || []) {
        const o = (out[l.skill] = out[l.skill] || { E: 0, s: 0, evidence: [] });
        o.E += l.weight * f;
        o.evidence.push({ course: courses[cid], weight: l.weight, phrase: l.phrase, grade: grade ?? null, points: l.weight * f });
      }
    }
    for (const o of Object.values(out)) {
      o.s = toStrength(o.E);
      o.evidence.sort((a, b) => b.points - a.points);
    }
    return out;
  }

  function roleMatch(roleId, st) {
    const role = roles[roleId];
    let num = 0, den = 0;
    const matched = [], partial = [], missing = [];
    for (const r of role.needs) {
      const have = st[r.skill] ? st[r.skill].s : 0;
      const target = TARGET[r.level];
      const ratio = Math.min(have / target, 1);
      num += ratio * r.level; den += r.level;
      const row = { ...r, have, target, ratio, skill: skills[r.skill], ev: st[r.skill] };
      if (ratio >= 1) matched.push(row); else if (have > 0) partial.push(row); else missing.push(row);
    }
    partial.sort((a, b) => b.ratio - a.ratio);
    missing.sort((a, b) => b.level - a.level);
    return { role, pct: den ? Math.round((100 * num) / den) : 0, matched, partial, missing };
  }

  /** the n courses not yet ticked that raise the role match most */
  function nextCourses(roleId, ticked, n = 3) {
    const base = roleMatch(roleId, strengths(ticked));
    const res = [];
    for (const c of D.courses) {
      if (c.id in ticked) continue;
      if (!(linksByCourse[c.id] || []).some((l) => roles[roleId].needs.some((r) => r.skill === l.skill))) continue;
      const t2 = { ...ticked, [c.id]: null };
      const m = roleMatch(roleId, strengths(t2));
      const gain = m.pct - base.pct;
      if (gain <= 0) continue;
      const helps = (linksByCourse[c.id] || [])
        .map((l) => ({ l, need: roles[roleId].needs.find((r) => r.skill === l.skill) }))
        .filter((x) => x.need)
        .map((x) => {
          const before = base.matched.concat(base.partial, base.missing).find((r) => r.skill.id === x.l.skill);
          return { skill: skills[x.l.skill], weight: x.l.weight, need: x.need.level, wasZero: !before || before.have === 0 };
        })
        .sort((a, b) => b.weight * b.need - a.weight * a.need);
      res.push({ course: c, gain, pct: m.pct, helps });
    }
    res.sort((a, b) => b.gain - a.gain || (b.course.ects || 0) - (a.course.ects || 0));
    // avoid three near-identical courses: prefer variety of the top helped skill
    const picked = [], seenTop = new Set();
    for (const r of res) {
      const k = r.helps[0] && r.helps[0].skill.id;
      if (picked.length < n && !seenTop.has(k)) { picked.push(r); seenTop.add(k); }
    }
    for (const r of res) if (picked.length < n && !picked.includes(r)) picked.push(r);
    return { base, picks: picked };
  }

  // ---------------------------------------------------------------- layout
  // radial map: you in the centre, fields on an inner ring, skills on an outer ring,
  // each field owning an arc proportional to its number of skills (stable positions).
  const W = 1260, CX = 630, CY = 630, R1 = 150, R2 = 300;
  function layout(skillIds) {
    const pos = { fields: {}, skills: {} };
    const groups = D.fields.map((f) => ({ f, ss: D.skills.filter((s) => s.field === f.id && (!skillIds || skillIds.has(s.id))) }))
      .filter((g) => g.ss.length);
    const GAP = 1.6;
    const slots = groups.reduce((n, g) => n + g.ss.length + GAP, 0);
    const step = (Math.PI * 2) / slots;
    let t = -Math.PI / 2 - (groups[0].ss.length / 2) * step;
    for (const g of groups) {
      const a0 = t;
      g.ss.forEach((s, j) => {
        const a = t + (j + 0.5) * step;
        pos.skills[s.id] = { x: CX + R2 * Math.cos(a), y: CY + R2 * Math.sin(a), a };
      });
      t += g.ss.length * step;
      const am = (a0 + t) / 2;
      pos.fields[g.f.id] = { x: CX + R1 * Math.cos(am), y: CY + R1 * Math.sin(am), a: am, a0, a1: t };
      t += GAP * step;
    }
    return pos;
  }

  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  const deg = (r) => (r * 180) / Math.PI;

  /** draw the map into an <svg>. opts: {selected, onSelect, mini} */
  function renderMap(svg, st, opts = {}) {
    const active = new Set(Object.keys(st));
    const pos = layout(opts.mini ? active : null);
    // narrow screens hide the rotated skill labels (the list below carries them), so crop to the rings
    const compact = (svg.clientWidth || svg.parentNode.clientWidth || W) < 560;
    const pad = R2 + 34;
    svg.setAttribute("viewBox", compact ? `${CX - pad} ${CY - pad} ${2 * pad} ${2 * pad}` : `0 0 ${W} ${W}`);
    svg.innerHTML = "";
    const gE = el("g", {}, svg), gF = el("g", {}, svg), gN = el("g", {}, svg), gL = el("g", {}, svg);
    const activeField = {};
    for (const id of active) activeField[skills[id].field] = true;
    el("circle", { cx: CX, cy: CY, r: R2, fill: "none", stroke: "#efede7", "stroke-width": 1 }, gE);
    el("circle", { cx: CX, cy: CY, r: 7, fill: "#18181c" }, gF);
    for (const f of D.fields) {
      const p = pos.fields[f.id];
      if (!p) continue;
      el("line", { x1: CX, y1: CY, x2: p.x, y2: p.y, class: "edge" + (activeField[f.id] ? " on" : "") }, gE);
    }
    for (const s of D.skills) {
      const p = pos.skills[s.id], f = pos.fields[s.field];
      if (!p) continue;
      const on = active.has(s.id);
      const mx = CX + (R1 + 55) * Math.cos(p.a), my = CY + (R1 + 55) * Math.sin(p.a);
      el("path", { d: `M${f.x},${f.y} Q${mx},${my} ${p.x},${p.y}`, fill: "none", class: "edge" + (on ? " on" : "") }, gE);
      const g = el("g", { class: "skill-node" + (on ? " on" : "") + (opts.selected === s.id ? " sel" : ""), "data-skill": s.id }, gN);
      const strength = on ? st[s.id].s : 0;
      const r = on ? 6 + 13 * strength : 4;
      el("circle", { class: "ring", cx: p.x, cy: p.y, r: r + 5, fill: "none", stroke: "none" }, g);
      el("circle", { class: "dot", cx: p.x, cy: p.y, r, "fill-opacity": on ? 0.3 + 0.7 * strength : 1 }, g);
      if (on || opts.selected === s.id) {
        const left = Math.cos(p.a) < 0;
        const lx = CX + (R2 + 24) * Math.cos(p.a), ly = CY + (R2 + 24) * Math.sin(p.a);
        const tx = el("text", { x: lx, y: ly, dy: "0.35em", "text-anchor": left ? "end" : "start",
          transform: `rotate(${deg(p.a) + (left ? 180 : 0)} ${lx} ${ly})`, class: "s-label" }, g);
        tx.textContent = s.label;
      }
      if (!opts.mini) {
        g.setAttribute("tabindex", on ? "0" : "-1");
        g.setAttribute("role", "button");
        g.setAttribute("aria-label", `${s.label}: ${on ? Math.round(strength * 100) + " percent, " + st[s.id].evidence.length + " course(s)" : "no evidence yet"}`);
        const title = el("title", {}, g); title.textContent = s.label + (on ? " · " + Math.round(strength * 100) + "%" : " · no evidence yet");
        const pick = () => opts.onSelect && opts.onSelect(s.id);
        g.addEventListener("click", pick);
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      }
    }
    for (const f of D.fields) {
      const p = pos.fields[f.id];
      if (!p) continue;
      const on = !!activeField[f.id];
      el("circle", { cx: p.x, cy: p.y, r: on ? 6 : 4, fill: on ? "#18181c" : "#c9c6bd" }, gF);
      const c = Math.cos(p.a), sn = Math.sin(p.a);
      const mid = Math.abs(c) < 0.3;
      const t = el("text", { x: mid ? p.x : p.x + (c > 0 ? 11 : -11), y: mid ? p.y + (sn < 0 ? -13 : 25) : p.y + 6,
        "text-anchor": mid ? "middle" : c > 0 ? "start" : "end", class: "f-label" + (on ? "" : " off") }, gL);
      t.textContent = f.short || f.label;
    }
  }

  window.MEM = { D, courses, skills, fields, roles, linksByCourse, linksBySkill, strengths, roleMatch, nextCourses,
    renderMap, levelWord, gradeFactor, TARGET, NEED_WORD, GRADE_FACTOR, NO_GRADE, SCALE };
})();
