(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

  // ---------- state ----------
  let members = [];
  let token = sessionStorage.getItem("sdv_token") || "";
  let view = "all", query = "", decade = "", sort = "recent";
  let editingId = null, editingPhoto = "", deferredInstall = null;

  // ---------- dates ----------
  const parseDate = (s) => {
    const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s || "");
    return m ? { y: +m[1], m: m[2] ? +m[2] : 0, d: m[3] ? +m[3] : 0 } : null;
  };
  const fmtDate = (s) => {
    const p = parseDate(s);
    if (!p) return "";
    if (p.d) return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
    if (p.m) return `${MONTHS[p.m - 1]} ${p.y}`;
    return String(p.y);
  };
  const sortKey = (s) => { const p = parseDate(s); return p ? p.y * 10000 + p.m * 100 + p.d : 0; };
  const lifespan = (m) => `${parseDate(m.birthDate)?.y ?? "?"} – ${parseDate(m.deathDate)?.y ?? "?"}`;
  const fullName = (m) => [m.title, m.name].filter(Boolean).join(" ");
  const initials = (m) => m.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

  const isAdmin = () => {
    if (!token) return false;
    try {
      const p = JSON.parse(atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")));
      return p.exp > Date.now();
    } catch { return false; }
  };

  // ---------- API ----------
  async function api(path, opts = {}) {
    const headers = { "content-type": "application/json", ...(opts.headers || {}) };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(path, { ...opts, headers });
    let data = null;
    try { data = await res.json(); } catch {}
    if (res.status === 401 && path !== "/api/login") { signOut(); throw new Error("Session expired. Please sign in again."); }
    if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
    return data;
  }

  async function load() {
    try {
      members = await api("/api/members");
      localStorage.setItem("sdv_cache", JSON.stringify(members));
      $("#offline").hidden = true;
    } catch (e) {
      const cached = localStorage.getItem("sdv_cache");
      if (cached) { members = JSON.parse(cached); $("#offline").hidden = false; }
    }
    buildDecades();
    render();
  }

  // ---------- rendering ----------
  function buildDecades() {
    const sel = $("#decade"), cur = sel.value;
    const decs = [...new Set(members.map((m) => Math.floor((parseDate(m.deathDate)?.y || 0) / 10) * 10).filter(Boolean))].sort((a, b) => b - a);
    sel.innerHTML = '<option value="">All decades</option>' + decs.map((d) => `<option value="${d}">${d}s</option>`).join("");
    sel.value = decs.map(String).includes(cur) ? cur : "";
    decade = sel.value;
  }

  function filtered() {
    const now = new Date();
    const q = query.trim().toLowerCase();
    let list = members.filter((m) => {
      if (view === "month") { const p = parseDate(m.deathDate); if (!p || p.m !== now.getMonth() + 1) return false; }
      if (decade && Math.floor((parseDate(m.deathDate)?.y || 0) / 10) * 10 !== +decade) return false;
      if (q) {
        const hay = [m.title, m.name, m.birthPlace, m.deathPlace, m.ministry, m.biography, m.deathDate, m.birthDate].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sort === "az") list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "oldest") list.sort((a, b) => sortKey(a.deathDate) - sortKey(b.deathDate));
    else list.sort((a, b) => sortKey(b.deathDate) - sortKey(a.deathDate));
    return list;
  }

  function render() {
    const now = new Date();
    $("#monthTab").textContent = `${MONTHS[now.getMonth()]}`;

    // Anniversaries today
    const todays = members.filter((m) => { const p = parseDate(m.deathDate); return p && p.d && p.m === now.getMonth() + 1 && p.d === now.getDate(); });
    const box = $("#today");
    if (todays.length) {
      box.hidden = false;
      box.innerHTML = `<h2>Remembered today</h2><ul>${todays.map((m) => `<li><button data-id="${esc(m.id)}">${esc(fullName(m))}</button> · died ${esc(fmtDate(m.deathDate))}</li>`).join("")}</ul>`;
    } else box.hidden = true;

    const list = filtered();
    $("#count").textContent = members.length ? `${list.length} of ${members.length} members` : "";
    $("#list").innerHTML = list.map((m) => `
      <button class="card" data-id="${esc(m.id)}">
        ${m.photo ? `<img class="avatar" src="${esc(m.photo)}" alt="">` : `<div class="avatar" aria-hidden="true">${esc(initials(m))}</div>`}
        <div>
          <h3>${esc(fullName(m))}</h3>
          <div class="life">${esc(lifespan(m))}</div>
          <div class="meta">Died ${esc(fmtDate(m.deathDate))}${m.deathPlace ? " · " + esc(m.deathPlace) : ""}</div>
          ${m.ministry ? `<div class="meta">${esc(m.ministry)}</div>` : ""}
        </div>
      </button>`).join("");

    const empty = $("#empty");
    empty.hidden = list.length > 0;
    if (!list.length) {
      empty.textContent = members.length ? "No members match your search." : isAdmin() ? "No members yet. Use “Add member” to begin the book of remembrance." : "The book of remembrance is being prepared.";
    }

    $("#adminBar").hidden = !isAdmin();
    $("#adminBtn").textContent = isAdmin() ? "Sign out" : "Admin sign in";
  }

  function openDetail(id) {
    const m = members.find((x) => x.id === id);
    if (!m) return;
    const rows = [
      ["Born", [fmtDate(m.birthDate), m.birthPlace].filter(Boolean).join(" · ")],
      ["Died", [fmtDate(m.deathDate), m.deathPlace].filter(Boolean).join(" · ")],
      ["Profession / ordination", m.professionYear],
      ["Ministry", m.ministry],
    ].filter(([, v]) => v);
    $("#detailBody").innerHTML = `
      <div class="detail-head">
        ${m.photo ? `<img class="avatar" src="${esc(m.photo)}" alt="">` : `<div class="avatar" aria-hidden="true">${esc(initials(m))}</div>`}
        <h2>${esc(fullName(m))}</h2>
        <div class="life">${esc(lifespan(m))}</div>
      </div>
      <div class="detail-body">
        <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        ${m.biography ? `<p class="bio">${esc(m.biography)}</p>` : ""}
        <p class="prayer" style="text-align:center;margin:6px 0 0">Eternal rest grant unto them, O Lord. Amen.</p>
        <div class="actions">
          ${isAdmin() ? `<button class="btn" data-edit="${esc(m.id)}">Edit</button><button class="btn danger" data-del="${esc(m.id)}">Delete</button>` : ""}
          <button class="btn primary" data-close>Close</button>
        </div>
      </div>`;
    $("#detail").showModal();
  }

  // ---------- admin ----------
  function signOut() {
    token = ""; sessionStorage.removeItem("sdv_token");
    render();
  }

  $("#adminBtn").addEventListener("click", () => {
    if (isAdmin()) return signOut();
    $("#loginErr").hidden = true; $("#loginForm").reset(); $("#login").showModal();
  });

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("#loginSubmit");
    btn.disabled = true; btn.textContent = "Signing in…"; $("#loginErr").hidden = true;
    try {
      const r = await api("/api/login", { method: "POST", body: JSON.stringify({ username: f.username.value, password: f.password.value }) });
      token = r.token; sessionStorage.setItem("sdv_token", token);
      $("#login").close(); f.reset(); render();
    } catch (err) {
      $("#loginErr").textContent = err.message; $("#loginErr").hidden = false;
    } finally { btn.disabled = false; btn.textContent = "Sign in"; }
  });

  function openEditor(id) {
    const m = id ? members.find((x) => x.id === id) : null;
    editingId = id || null; editingPhoto = m?.photo || "";
    const f = $("#editForm"); f.reset();
    $("#editTitle").textContent = m ? "Edit member" : "Add member";
    for (const k of ["title","name","birthDate","deathDate","birthPlace","deathPlace","professionYear","ministry","biography"]) f[k].value = m?.[k] || "";
    syncPhoto(); $("#editErr").hidden = true;
    $("#detail").close(); $("#editor").showModal();
  }
  function syncPhoto() {
    $("#photoPreview").hidden = !editingPhoto;
    if (editingPhoto) $("#photoPreview img").src = editingPhoto;
  }
  function resizeImage(file, max = 320) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const r = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => rej(new Error("Could not read that image."));
      img.src = url;
    });
  }
  $("#photoFile").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { editingPhoto = await resizeImage(file); syncPhoto(); }
    catch (err) { $("#editErr").textContent = err.message; $("#editErr").hidden = false; }
  });
  $("#photoRemove").addEventListener("click", () => { editingPhoto = ""; $("#photoFile").value = ""; syncPhoto(); });

  $("#editForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("#editSubmit");
    const body = { photo: editingPhoto };
    for (const k of ["title","name","birthDate","deathDate","birthPlace","deathPlace","professionYear","ministry","biography"]) body[k] = f[k].value.trim();
    btn.disabled = true; btn.textContent = "Saving…"; $("#editErr").hidden = true;
    try {
      await api(editingId ? `/api/members/${editingId}` : "/api/members", { method: editingId ? "PUT" : "POST", body: JSON.stringify(body) });
      $("#editor").close(); await load();
    } catch (err) {
      $("#editErr").textContent = err.message; $("#editErr").hidden = false;
    } finally { btn.disabled = false; btn.textContent = "Save"; }
  });

  async function deleteMember(id) {
    const m = members.find((x) => x.id === id);
    if (!m || !confirm(`Delete ${fullName(m)} from the memorial? This cannot be undone.`)) return;
    try { await api(`/api/members/${id}`, { method: "DELETE" }); $("#detail").close(); await load(); }
    catch (err) { alert(err.message); }
  }

  const download = (name, text, type) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $("#exportJson").addEventListener("click", () => download("sdv-memorial.json", JSON.stringify(members, null, 2), "application/json"));
  $("#exportCsv").addEventListener("click", () => {
    const cols = ["title","name","birthDate","deathDate","birthPlace","deathPlace","professionYear","ministry","biography"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    download("sdv-memorial.csv", [cols.join(","), ...members.map((m) => cols.map((c) => q(m[c])).join(","))].join("\n"), "text/csv");
  });
  $("#importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const arr = JSON.parse(await file.text());
      const r = await api("/api/members/import", { method: "POST", body: JSON.stringify(arr) });
      alert(`Imported ${r.added} member(s). Skipped ${r.skipped} (invalid or already present).`);
      await load();
    } catch (err) { alert("Import failed: " + err.message); }
    e.target.value = "";
  });
  $("#addBtn").addEventListener("click", () => openEditor(null));

  // ---------- events ----------
  $("#search").addEventListener("input", (e) => { query = e.target.value; render(); });
  $("#decade").addEventListener("change", (e) => { decade = e.target.value; render(); });
  $("#sort").addEventListener("change", (e) => { sort = e.target.value; render(); });
  document.querySelectorAll(".seg button").forEach((b) =>
    b.addEventListener("click", () => {
      view = b.dataset.view;
      document.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b));
      render();
    }));

  document.addEventListener("click", (e) => {
    const t = e.target;
    const card = t.closest("[data-id]"); if (card) return openDetail(card.dataset.id);
    const ed = t.closest("[data-edit]"); if (ed) return openEditor(ed.dataset.edit);
    const del = t.closest("[data-del]"); if (del) return deleteMember(del.dataset.del);
    if (t.closest("[data-close]")) t.closest("dialog").close();
    if (t.tagName === "DIALOG") t.close(); // click on backdrop
  });
  $("#aboutBtn").addEventListener("click", () => $("#about").showModal());

  // ---------- install + offline ----------
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("#installBtn").hidden = false; });
  $("#installBtn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $("#installBtn").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("#installBtn").hidden = true; });
  window.addEventListener("online", load);
  window.addEventListener("offline", () => { $("#offline").hidden = false; });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

  if (!isAdmin()) { token = ""; sessionStorage.removeItem("sdv_token"); }
  load();
})();
