/* MyExpertiseMap demo page. State lives in localStorage only. */
(function () {
  "use strict";
  const M = window.MEM, D = M.D;
  const KEY = "mem-demo-v1";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x) => Math.round(x * 100) + "%";

  let state = { ticked: {}, role: D.roles[0].id, selected: null, sample: false };
  try { Object.assign(state, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
  for (const id of Object.keys(state.ticked)) if (!M.courses[id]) delete state.ticked[id];
  if (!M.roles[state.role]) state.role = D.roles[0].id;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } };

  let filterSrc = "all", query = "";

  // ------------------------------------------------------------ step 1: course list
  const groups = [];
  const gmap = {};
  for (const c of D.courses) {
    const g = c.source === "WU Vienna" ? c.area : "Online courses";
    if (!gmap[g]) { gmap[g] = []; groups.push(g); }
    gmap[g].push(c);
  }

  function gradeSelect(c) {
    const g = state.ticked[c.id];
    const opts = [["", "no grade"], ["1", "1 (Sehr gut)"], ["2", "2 (Gut)"], ["3", "3 (Befriedigend)"], ["4", "4 (Genügend)"], ["5", "5 (failed, not counted)"]];
    return `<div class="grade"><label for="g-${c.id}">Grade</label><select id="g-${c.id}" data-grade="${c.id}">${opts
      .map(([v, t]) => `<option value="${v}"${String(g ?? "") === v ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
  }

  function courseMeta(c) {
    if (c.source === "WU Vienna") return [c.type, c.ects ? c.ects + " ECTS" : null, c.language].filter(Boolean).join(" · ");
    return [c.provider, c.kind].filter(Boolean).join(" · ");
  }

  function renderList() {
    const q = query.trim().toLowerCase();
    const list = $("#list");
    let html = "", shown = 0;
    for (const g of groups) {
      const items = gmap[g].filter((c) => {
        if (filterSrc === "ticked" && !(c.id in state.ticked)) return false;
        if (filterSrc === "WU Vienna" && c.source !== "WU Vienna") return false;
        if (filterSrc === "online" && c.source === "WU Vienna") return false;
        if (!q) return true;
        return (c.title + " " + (c.title_de || "") + " " + (c.provider || "") + " " + g).toLowerCase().includes(q) ||
          (M.linksByCourse[c.id] || []).some((l) => M.skills[l.skill].label.toLowerCase().includes(q));
      });
      if (!items.length) continue;
      shown += items.length;
      const nTicked = items.filter((c) => c.id in state.ticked).length;
      html += `<details class="group" open><summary>${esc(g.replace("Common Body of Knowledge: ", "Common body: ").replace("Specialisation: ", "Specialisation: "))}<small>${nTicked ? nTicked + " ticked · " : ""}${items.length}</small></summary>`;
      for (const c of items) {
        const on = c.id in state.ticked;
        html += `<div class="course${on ? " on" : ""}"><input type="checkbox" id="c-${c.id}" data-course="${c.id}"${on ? " checked" : ""}>` +
          `<label for="c-${c.id}">${esc(c.title)}${c.title_de ? `<span class="sr-only"> (${esc(c.title_de)})</span>` : ""}</label>` +
          `<div class="meta">${esc(courseMeta(c))}</div>${on ? gradeSelect(c) : ""}</div>`;
      }
      html += "</details>";
    }
    list.innerHTML = shown ? html : `<p class="empty">No course matches “${esc(query)}”. Try a skill such as “regression” or “marketing”.</p>`;
  }

  $("#list").addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.course) {
      const id = t.dataset.course;
      if (t.checked) state.ticked[id] = null; else delete state.ticked[id];
      state.sample = false;
      save();
      const row = t.closest(".course");
      row.classList.toggle("on", t.checked);
      const old = row.querySelector(".grade");
      if (old) old.remove();
      if (t.checked) row.insertAdjacentHTML("beforeend", gradeSelect(M.courses[id]));
      update();
    } else if (t.dataset.grade) {
      state.ticked[t.dataset.grade] = t.value === "" ? null : Number(t.value);
      save(); update();
    }
  });
  $("#q").addEventListener("input", (e) => { query = e.target.value; renderList(); });
  document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
    filterSrc = b.dataset.src;
    document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderList();
  }));
  $("#sample").addEventListener("click", () => {
    state.ticked = {};
    for (const [id, g] of D.sample_student.courses) if (M.courses[id]) state.ticked[id] = g;
    state.sample = true; state.selected = null;
    if (D.sample_student.role && M.roles[D.sample_student.role]) state.role = D.sample_student.role;
    save(); renderList(); update();
  });
  $("#clear").addEventListener("click", () => {
    state.ticked = {}; state.selected = null; state.sample = false; save(); renderList(); update();
  });

  // ------------------------------------------------------------ step 2: map, list, evidence
  function select(id) { state.selected = id; save(); update(); const ev = $("#evidence"); if (window.innerWidth < 960) ev.scrollIntoView({ block: "nearest" }); }

  function renderSkillList(st) {
    const ids = Object.keys(st);
    if (!ids.length) { $("#skillList").innerHTML = `<p class="empty">Skills appear here as you tick courses.</p>`; return; }
    let html = "";
    for (const f of D.fields) {
      const ss = ids.filter((id) => M.skills[id].field === f.id).sort((a, b) => st[b].s - st[a].s);
      if (!ss.length) continue;
      html += `<h3>${esc(f.label)}</h3>`;
      for (const id of ss) {
        html += `<button type="button" class="skill-btn" data-skill="${id}" aria-pressed="${state.selected === id}">` +
          `<span>${esc(M.skills[id].label)}</span><span class="bar" aria-hidden="true"><i style="width:${pct(st[id].s)}"></i></span>` +
          `<span class="pct">${pct(st[id].s)}</span></button>`;
      }
    }
    $("#skillList").innerHTML = html;
  }
  $("#skillList").addEventListener("click", (e) => { const b = e.target.closest("[data-skill]"); if (b) select(b.dataset.skill); });

  function weightDots(w) { return `<span class="weight" title="weight ${w} of 3">${[1, 2, 3].map((i) => `<i class="${i <= w ? "f" : ""}"></i>`).join("")}</span>`; }
  const WEIGHT_WORD = { 3: "central to the course", 2: "a substantial part", 1: "touched on" };

  function renderEvidence(st) {
    const box = $("#evidence");
    const id = state.selected && st[state.selected] ? state.selected : null;
    if (!id) {
      const any = Object.keys(st).length;
      box.innerHTML = any
        ? `<p class="eyebrowless">Evidence trail</p><h3>Pick a skill</h3><p class="ev-hint">Click a skill on the map or in the list. You will see every course behind it, the sentence from the syllabus that justifies the link, your grade, and a link to the published syllabus.</p>`
        : `<p class="eyebrowless">Evidence trail</p><h3>Nothing to show yet</h3><p class="ev-hint">Every skill on this map will trace back to a course, its syllabus and your grade. Tick a course to start.</p>`;
      return;
    }
    const s = M.skills[id], o = st[id];
    const esco = s.esco_uri
      ? `ESCO: <a href="${esc(s.esco_uri)}" target="_blank" rel="noopener">${esc(s.esco_label)}</a>`
      : s.esco_label ? `ESCO-style label: ${esc(s.esco_label)} (URI not checked)` : "No fitting ESCO label; own label";
    let html = `<p class="eyebrowless">Evidence trail · ${esc(M.fields[s.field].label)}</p><h3>${esc(s.label)}</h3><p class="esco">${esco}</p>` +
      `<div class="strength-line"><b>${pct(o.s)}</b><span>${M.levelWord(o.s)} · from ${o.evidence.length} course${o.evidence.length > 1 ? "s" : ""} · E = ${o.E.toFixed(1)}</span></div>`;
    for (const ev of o.evidence) {
      const c = ev.course;
      const gtxt = ev.grade ? `grade ${ev.grade}` : "no grade entered";
      html += `<div class="ev-item"><div class="t">${esc(c.title)}</div>` +
        `<div class="m">${esc(c.source === "WU Vienna" ? "WU · " + c.area.replace(/^.*?: /, "") : c.provider)} · ${gtxt} · ${weightDots(ev.weight)}${WEIGHT_WORD[ev.weight]}</div>` +
        `<blockquote lang="${esc(c.text_lang || "en")}">${esc(ev.phrase)}</blockquote>` +
        `<a href="${esc(c.url)}" target="_blank" rel="noopener">${c.source === "WU Vienna" ? "Open the syllabus at WU" : "Open the course page"}<span class="sr-only"> (opens in a new tab)</span> ↗</a></div>`;
    }
    box.innerHTML = html;
  }

  function roleOptions() {
    document.querySelectorAll("[data-role-select]").forEach((sel) => {
      sel.innerHTML = D.roles.map((r) => `<option value="${r.id}"${r.id === state.role ? " selected" : ""}>${esc(r.label)}</option>`).join("");
      sel.addEventListener("change", () => { state.role = sel.value; save(); update(); });
    });
  }

  function renderNext() {
    const { base, picks } = M.nextCourses(state.role, state.ticked);
    const ol = $("#nextList");
    if (!picks.length) { ol.innerHTML = `<li><span class="why">No course in this demo catalogue raises your match for this role further. Current match: ${base.pct}%.</span></li>`; return; }
    ol.innerHTML = picks.map((p) => {
      const top = p.helps.slice(0, 3).map((h) => `<b>${esc(h.skill.label)}</b>${h.wasZero ? " (new)" : ""}`).join(", ");
      const c = p.course;
      const src = c.source === "WU Vienna" ? `WU, ${c.area.replace(/^.*?: /, "")}${c.ects ? ", " + c.ects + " ECTS" : ""}` : c.provider;
      return `<li><span class="t">${esc(c.title)} <span class="tag">${esc(src)}</span></span><span class="gain">+${p.gain} pts</span>` +
        `<span class="why">Adds ${top}. Your match for ${esc(M.roles[state.role].label)} would go from ${base.pct}% to ${p.pct}%.</span>` +
        `<button type="button" class="btn small quiet" data-add="${c.id}">Mark as completed</button></li>`;
    }).join("");
  }
  $("#nextList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]"); if (!b) return;
    state.ticked[b.dataset.add] = null; state.sample = false; save(); renderList(); update();
  });

  // ------------------------------------------------------------ step 3: recruiter
  function evLine(row) {
    if (!row.ev) return "";
    const e = row.ev.evidence[0];
    const more = row.ev.evidence.length > 1 ? ` + ${row.ev.evidence.length - 1} more` : "";
    return `<div class="e">${esc(e.course.title)}${e.grade ? " (grade " + e.grade + ")" : ""}: <q>${esc(e.phrase)}</q>${more}</div>`;
  }
  function renderRecruiter(st) {
    const m = M.roleMatch(state.role, st);
    $("#scoreArc").setAttribute("stroke-dasharray", `${m.pct} 100`);
    $("#scoreV").textContent = m.pct + "%";
    $("#scoreText").textContent = `Match for ${m.role.label}: ${m.pct} percent.`;
    $("#roleDesc").textContent = m.role.description;
    const row = (r, cls) => `<div class="req ${cls}"><div class="h"><span class="nm">${esc(r.skill.label)}${cls === "part" ? '<span class="tag">below level</span>' : ""}</span><span>needs ${M.NEED_WORD[r.level]} · has ${r.have ? pct(r.have) : "none"}</span></div>${evLine(r)}</div>`;
    const matched = m.matched.concat(m.partial);
    $("#recMatched").innerHTML = matched.length ? matched.map((r) => row(r, r.ratio >= 1 ? "" : "part")).join("") :
      `<p class="ev-hint">No matching skills yet. Tick courses in step 1.</p>`;
    $("#recMissing").innerHTML = (m.missing.length ? m.missing.map((r) => row(r, "miss")).join("") : `<p class="ev-hint">No skill of this role is missing entirely.</p>`) +
      (m.partial.length ? `<p class="draftnote" style="margin-top:12px">Partly covered (below the level the role needs): ${m.partial.map((r) => esc(r.skill.label)).join(", ")}.</p>` : "");
  }

  // ------------------------------------------------------------ update all
  function update() {
    const st = M.strengths(state.ticked);
    const n = Object.keys(state.ticked).length;
    $("#count").textContent = n + " ticked";
    $("#mbCount").textContent = n + (n === 1 ? " course" : " courses") + " ticked";
    $("#sampleNote").hidden = !state.sample;
    $("#mapEmpty").hidden = n > 0;
    if (state.selected && !st[state.selected]) state.selected = null;
    M.renderMap($("#map"), st, { selected: state.selected, onSelect: select });
    renderSkillList(st);
    renderEvidence(st);
    renderNext();
    renderRecruiter(st);
    document.querySelectorAll("[data-role-select]").forEach((s) => { s.value = state.role; });
  }

  // ?sample=1 loads the fictional sample if nothing is ticked yet; ?view=map|recruiter scrolls there
  const params = new URLSearchParams(location.search);
  if (params.has("sample") && !Object.keys(state.ticked).length) document.getElementById("sample").click();
  roleOptions();
  renderList();
  update();
  let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(update, 200); });
  const view = params.get("view");
  if (view === "map" || view === "recruiter") {
    const target = document.getElementById(view === "map" ? "yourmap" : "recruiter");
    requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: "instant" }));
  }
})();
