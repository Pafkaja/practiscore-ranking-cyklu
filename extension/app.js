"use strict";
// Strona rankingu: pobiera mecze w karcie PractiScore i pokazuje klasyfikacje.
(() => {
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ORIGIN = "https://practiscore.com/*";
  const cache = new Map();          // uuid -> mecz (Ranking.buildMatch)
  let lastResult = null;

  // ---- kod wykonywany W STRONIE PractiScore (swiat MAIN). Nie moze uzywac niczego z zewnatrz.
  async function pageGrab(uuid) {
    // Karta moze jeszcze pokazywac poprzedni mecz: dane bierzemy tylko ze strony tego meczu.
    if (!location.pathname.toLowerCase().includes(uuid)) return { error: "wrong_page" };
    const challenged = () => /just a moment|chwil/i.test(document.title) && !document.querySelector('meta[name="csrf-token"]');
    if (challenged() || document.querySelector("#challenge-form, #cf-challenge-running, #challenge-running")) return { error: "challenge" };
    const peek = () => ({
      results: typeof results !== "undefined" && Array.isArray(results) && results.length ? results : null,
      levels: typeof levels !== "undefined" && levels ? levels : null,
      matchDef: typeof matchDef !== "undefined" && matchDef && matchDef.match_shooters
        && (!matchDef.match_id || String(matchDef.match_id).toLowerCase() === uuid) ? matchDef : null,
    });
    let g = peek();
    for (let i = 0; i < 30 && !g.results; i++) { await new Promise(r => setTimeout(r, 500)); g = peek(); }

    // Definicja meczu: endpoint report_data, a gdy odmowi, to co strona ma juz w sobie.
    let def = null, source = "", status = 0;
    try {
      const tok = document.querySelector('meta[name="csrf-token"]');
      const r = await fetch("/results/report_data/" + uuid, {
        method: "POST", credentials: "same-origin",
        headers: { "X-CSRF-TOKEN": tok ? tok.content : "", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json" },
      });
      status = r.status;
      if (r.ok) {
        const j = await r.json();
        const d = j && j.matchDefinition;
        if (d && d.match_shooters && (!d.match_id || String(d.match_id).toLowerCase() === uuid)) { def = d; source = "report_data"; }
      }
    } catch (e) { /* nizej zapas */ }
    if (!def && g.matchDef) { def = g.matchDef; source = "strona"; }
    if (!def) return { error: status === 403 || challenged() ? "challenge" : "no_def", status };
    if (!g.results) return { error: "no_results" };

    let idx = 0;
    if (g.levels) {
      for (const [k, lvl] of Object.entries(g.levels)) {
        if (/^match/i.test(String((lvl && lvl.name) || "").trim()) && g.results[k]) { idx = k; break; }
      }
    }
    return {
      ok: true, source,
      def: {
        match_name: def.match_name, match_date: def.match_date,
        match_shooters: def.match_shooters.map(s => ({
          sh_uuid: s.sh_uuid, sh_uid: s.sh_uid, sh_fn: s.sh_fn, sh_ln: s.sh_ln, sh_dvp: s.sh_dvp, sh_dq: !!s.sh_dq, sh_del: !!s.sh_del,
        })),
      },
      matchResults: (g.results[idx] || []).map(e => ({ shooterId: e.shooterId, division: e.division, percent: e.percent })),
    };
  }

  // ---- karta robocza
  function navigate(tabId, url) {
    return new Promise(resolve => {
      const done = () => { chrome.tabs.onUpdated.removeListener(fn); clearTimeout(t); resolve(); };
      // "complete" liczy sie dopiero po "loading": inaczej lapie koniec poprzedniej strony.
      let loading = false;
      const fn = (id, info) => {
        if (id !== tabId) return;
        if (info.status === "loading") loading = true;
        else if (info.status === "complete" && loading) done();
      };
      const t = setTimeout(done, 30000);
      chrome.tabs.onUpdated.addListener(fn);
      chrome.tabs.update(tabId, { url }).catch(done);
    });
  }

  async function grabMatch(tabId, uuid, note) {
    const url = "https://practiscore.com/results/all/" + uuid;
    await navigate(tabId, url);
    const started = Date.now();
    let askedUser = false, lastErr = "", wrong = 0;
    while (Date.now() - started < (askedUser ? 180000 : 45000)) {
      let out;
      try {
        const res = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: pageGrab, args: [uuid] });
        out = res && res[0] ? res[0].result : null;
      } catch (e) {
        lastErr = e && e.message ? e.message : String(e);   // np. strona wlasnie sie przeladowuje
        await sleep(1500);
        continue;
      }
      if (out && out.ok) return out;
      if (out && out.error === "challenge") {
        if (!askedUser) {
          askedUser = true;
          note("wait-user", "PractiScore sprawdza przeglądarkę. Dokończ weryfikację w karcie, która się otworzyła.");
          await chrome.tabs.update(tabId, { active: true }).catch(() => {});
        }
        await sleep(2000);
        continue;
      }
      if (out && out.error === "wrong_page") {
        lastErr = "karta nie przeszła na stronę tego meczu";
        if (++wrong % 10 === 0) await navigate(tabId, url); else await sleep(1000);
        continue;
      }
      if (out && out.error === "no_results") throw new Error("Ta strona nie ma opublikowanych wyników.");
      if (out && out.error === "no_def") throw new Error("PractiScore nie oddał danych meczu (HTTP " + (out.status || "?") + ").");
      lastErr = "pusta odpowiedź ze strony";
      await sleep(1500);
    }
    throw new Error(askedUser ? "Weryfikacja PractiScore nie została dokończona." : "Nie udało się odczytać strony wyników" + (lastErr ? ": " + lastErr : "."));
  }

  // ---- interfejs
  function showError(msg) {
    $("formError").textContent = msg || "";
    $("formError").hidden = !msg;
  }
  function bestN() {
    const v = parseInt($("best").value, 10);
    return v > 0 ? v : 0;
  }
  function show(uuids) {
    const matches = uuids.map(u => cache.get(u)).filter(Boolean);
    if (!matches.length) { $("results").hidden = true; lastResult = null; return; }
    lastResult = Ranking.compute(matches, bestN());
    View.renderResults($("results"), lastResult);
  }

  async function run() {
    showError("");
    const uuids = Ranking.parseUrls($("urls").value);
    if (!uuids.length) { showError("Wklej co najmniej jeden link do wyników, np. https://practiscore.com/results/all/…"); return; }
    try { localStorage.setItem("urls", $("urls").value); localStorage.setItem("best", $("best").value); } catch (e) { /* tryb prywatny */ }

    // Prosba o dostep musi wyjsc prosto z klikniecia (Firefox nie nadaje go przy instalacji).
    let granted = false;
    try { granted = await chrome.permissions.request({ origins: [ORIGIN] }); } catch (e) { granted = await chrome.permissions.contains({ origins: [ORIGIN] }).catch(() => false); }
    if (!granted) { showError("Bez dostępu do practiscore.com wtyczka nie pobierze wyników. Kliknij „Policz ranking” jeszcze raz i zezwól na dostęp."); return; }

    $("go").disabled = true;
    $("progress").hidden = false;
    const items = new Map();
    $("steps").replaceChildren(...uuids.map(u => {
      const state = View.el("span", { class: "state", text: cache.has(u) ? "gotowe" : "czeka" });
      const li = View.el("li", { "data-state": cache.has(u) ? "ok" : "wait" }, View.el("span", { class: "what", text: cache.has(u) ? cache.get(u).name : "practiscore.com/results/all/" + u }), state);
      items.set(u, li);
      return li;
    }));
    const set = (u, st, text, what) => {
      const li = items.get(u);
      li.setAttribute("data-state", st);
      li.querySelector(".state").textContent = text;
      if (what) li.querySelector(".what").textContent = what;
    };

    const todo = uuids.filter(u => !cache.has(u));
    let tab = null, failed = 0;
    const self = await chrome.tabs.getCurrent().catch(() => null);
    try {
      if (todo.length) tab = await chrome.tabs.create({ url: "about:blank", active: false });
      for (const u of todo) {
        set(u, "run", "pobieram…");
        try {
          const out = await grabMatch(tab.id, u, (st, text) => set(u, st, text));
          const m = Ranking.buildMatch(u, out.def, out.matchResults);
          if (!m.entries.length) throw new Error("Brak wyników zawodników w tym meczu.");
          if (out.matchResults.length && !m.entries.some(x => !x.dq)) throw new Error("Wyniki ze strony nie pasują do listy zawodników tego meczu.");
          cache.set(u, m);
          set(u, "ok", "gotowe, " + m.entries.length + " wyników", m.name);
        } catch (e) {
          failed++;
          set(u, "err", e && e.message ? e.message : String(e));
        }
        if (self) await chrome.tabs.update(self.id, { active: true }).catch(() => {});
      }
    } catch (e) {
      showError("Nie udało się otworzyć karty PractiScore: " + (e && e.message ? e.message : e));
    } finally {
      if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
      $("go").disabled = false;
    }
    if (failed) showError(failed === uuids.length ? "Nie udało się pobrać żadnego meczu." : "Nie wszystkie mecze udało się pobrać. Ranking poniżej obejmuje tylko pobrane; kliknij „Policz ranking”, żeby spróbować ponownie.");
    show(uuids);
    if (lastResult) $("results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function downloadCsv() {
    if (!lastResult) return;
    const a = View.el("a", { href: URL.createObjectURL(new Blob([Ranking.toCsv(lastResult)], { type: "text/csv;charset=utf-8" })), download: "ranking-cyklu.csv" });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  try { $("urls").value = localStorage.getItem("urls") || ""; $("best").value = localStorage.getItem("best") || ""; } catch (e) { /* tryb prywatny */ }
  $("form").addEventListener("submit", e => { e.preventDefault(); run(); });
  $("best").addEventListener("input", () => { if (lastResult) show(Ranking.parseUrls($("urls").value)); });
  $("csv").addEventListener("click", downloadCsv);
  $("print").addEventListener("click", () => window.print());

  // Podglad ukladu bez wtyczki (testy wygladu): window.__demo(mecze, n)
  window.__demo = (matches, n) => { lastResult = Ranking.compute(matches, n || 0); View.renderResults($("results"), lastResult); };
})();
