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
    // Od grudnia 2026 strona trzyma dane w bloku JSON #results-runtime-config; starsza wersja miala zmienne globalne.
    const sameMatch = d => d && d.match_shooters && (!d.match_id || String(d.match_id).toLowerCase() === uuid) ? d : null;
    const list = r => (r && typeof r === "object" && (Array.isArray(r) ? r.length : Object.keys(r).length) ? r : null);
    const peek = () => {
      let cfg = null;
      try {
        const el = document.getElementById("results-runtime-config");
        if (el) cfg = JSON.parse(el.textContent);
      } catch (e) { /* blok jeszcze niepelny */ }
      if (cfg && cfg.matchId && String(cfg.matchId).toLowerCase() !== uuid) cfg = null;
      return {
        results: (cfg && list(cfg.results)) || (typeof results !== "undefined" ? list(results) : null),
        levels: typeof levels !== "undefined" && levels ? levels : null,
        matchDef: (cfg && sameMatch(cfg.matchDefinition)) || (typeof matchDef !== "undefined" ? sameMatch(matchDef) : null),
      };
    };
    let g = peek();
    for (let i = 0; i < 30 && !(g.results && g.matchDef); i++) {
      if (i >= 10 && (g.results || g.matchDef)) break;
      await new Promise(r => setTimeout(r, 500));
      g = peek();
    }

    // Definicja meczu: ze strony, a gdy jej tam nie ma, z endpointu report_data.
    let def = g.matchDef, source = def ? "strona" : "", status = 0;
    if (!def) {
      try {
        const tok = document.querySelector('meta[name="csrf-token"]');
        const r = await fetch("/results/report_data/" + uuid, {
          method: "POST", credentials: "same-origin",
          headers: { "X-CSRF-TOKEN": tok ? tok.content : "", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json" },
        });
        status = r.status;
        if (r.ok) {
          const j = await r.json();
          if (sameMatch(j && j.matchDefinition)) { def = j.matchDefinition; source = "report_data"; }
        }
      } catch (e) { /* nizej blad */ }
    }
    if (!def) return { error: challenged() ? "challenge" : "no_def", status };
    if (!g.results) return { error: "no_results" };

    let idx = 0;
    if (g.levels) {
      for (const [k, lvl] of Object.entries(g.levels)) {
        if (/^match/i.test(String((lvl && lvl.name) || "").trim()) && g.results[k]) { idx = k; break; }
      }
    }
    const level = g.results[idx];
    if (!Array.isArray(level)) return { error: "no_results" };
    return {
      ok: true, source,
      def: {
        match_name: def.match_name, match_date: def.match_date,
        match_shooters: def.match_shooters.map(s => ({
          sh_uuid: s.sh_uuid, sh_uid: s.sh_uid, sh_fn: s.sh_fn, sh_ln: s.sh_ln, sh_dvp: s.sh_dvp, sh_dq: !!s.sh_dq, sh_del: !!s.sh_del,
        })),
      },
      matchResults: level.map(e => ({ shooterId: e.shooterId, division: e.division, percent: e.percent })),
    };
  }

  // ---- kod wykonywany W STRONIE wyszukiwarki PractiScore (swiat MAIN).
  // Klucz do wyszukiwarki jest krotkotrwaly: strona dostaje go od PractiScore, wiec czytamy go
  // z zadania, ktore sama wyslala, i tym samym kluczem pytamy o zawody.
  async function pageSearch(params) {
    if (!/(^|\.)practiscore\.com$/.test(location.hostname) || !location.pathname.startsWith("/search")) return { error: "wrong_page" };
    if (/just a moment|chwil/i.test(document.title) && !document.querySelector('meta[name="csrf-token"]')) return { error: "challenge" };
    if (document.querySelector("#challenge-form, #cf-challenge-running, #challenge-running")) return { error: "challenge" };
    const APP = "1X6B6XDR0H";
    const isKey = t => { try { return atob(t).includes("validUntil="); } catch (e) { return false; } };
    // Podsluch zapytan strony do Algolii: klucz bywa w adresie albo w naglowkach.
    const spy = (() => {
      if (window.__rankingSpy) return window.__rankingSpy;
      const st = window.__rankingSpy = { appId: null, key: null };
      const seeUrl = u => {
        try {
          const x = new URL(String(u), location.href);
          if (!/algolia/i.test(x.hostname)) return false;
          const m = /^([a-z0-9]+?)(-dsn|-\d)?\.algolia/i.exec(x.hostname);
          st.appId = x.searchParams.get("x-algolia-application-id") || (m ? m[1].toUpperCase() : st.appId);
          const k = x.searchParams.get("x-algolia-api-key");
          if (k) st.key = k;
          return true;
        } catch (e) { return false; }
      };
      const seeHeader = (n, v) => {
        n = String(n).toLowerCase();
        if (n === "x-algolia-api-key") st.key = String(v);
        if (n === "x-algolia-application-id") st.appId = String(v);
      };
      const seeHeaders = h => {
        if (!h) return;
        if (typeof Headers !== "undefined" && h instanceof Headers) h.forEach((v, n) => seeHeader(n, v));
        else if (Array.isArray(h)) h.forEach(p => seeHeader(p[0], p[1]));
        else for (const n of Object.keys(h)) seeHeader(n, h[n]);
      };
      try {
        const origFetch = window.fetch;
        window.fetch = function (input, init) {
          try {
            if (seeUrl(input && input.url ? input.url : input)) { seeHeaders(input && input.headers); seeHeaders(init && init.headers); }
          } catch (e) { /* tylko podsluch */ }
          return origFetch.apply(this, arguments);
        };
        const origOpen = XMLHttpRequest.prototype.open, origSet = XMLHttpRequest.prototype.setRequestHeader;
        XMLHttpRequest.prototype.open = function (m, u) { try { this.__rankingAlg = seeUrl(u); } catch (e) { /* tylko podsluch */ } return origOpen.apply(this, arguments); };
        XMLHttpRequest.prototype.setRequestHeader = function (n, v) { try { if (this.__rankingAlg) seeHeader(n, v); } catch (e) { /* tylko podsluch */ } return origSet.apply(this, arguments); };
      } catch (e) { /* strona bez fetch/XHR */ }
      return st;
    })();
    const fromSpy = () => (spy.key ? { appId: spy.appId || APP, key: spy.key } : null);
    const fromRequests = () => {
      const urls = performance.getEntriesByType("resource").map(e => e.name).filter(n => n.includes("algolia") && n.includes("x-algolia-api-key="));
      if (!urls.length) return null;
      const u = new URL(urls[urls.length - 1]);
      return { appId: u.searchParams.get("x-algolia-application-id") || APP, key: u.searchParams.get("x-algolia-api-key") };
    };
    const fromSource = () => {
      for (const t of document.documentElement.innerHTML.match(/[A-Za-z0-9+\/]{100,}={0,2}/g) || []) if (isKey(t)) return { appId: APP, key: t };
      return null;
    };
    const fromGlobals = () => {
      const look = (v, depth) => {
        if (typeof v === "string") return v.length >= 100 && v.length < 4000 && /^[A-Za-z0-9+\/]+={0,2}$/.test(v) && isKey(v) ? v : null;
        if (!v || typeof v !== "object" || depth > 2 || v === window || v.nodeType) return null;
        let keys; try { keys = Object.keys(v).slice(0, 200); } catch (e) { return null; }
        for (const k of keys) { let x; try { x = v[k]; } catch (e) { continue; } const r = look(x, depth + 1); if (r) return r; }
        return null;
      };
      for (const k of Object.keys(window)) { let x; try { x = window[k]; } catch (e) { continue; } const r = look(x, 0); if (r) return { appId: APP, key: r }; }
      return null;
    };
    // Gdy strona sama nie pyta Algolii, wpisujemy fraze w jej pole wyszukiwania.
    const fields = () => [...document.querySelectorAll('input[type="search"], input[type="text"], input:not([type])')].filter(i => !i.disabled && !i.readOnly && i.offsetParent !== null);
    const poke = text => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      for (const i of fields().slice(0, 3)) {
        try {
          setter.call(i, text);
          for (const ev of ["input", "keyup", "change"]) i.dispatchEvent(new Event(ev, { bubbles: true }));
        } catch (e) { /* inne pole */ }
      }
    };
    let phrase = "ipsc";
    try { phrase = decodeURIComponent((/(?:^|&)query=([^&]*)/.exec(params) || [])[1] || "") || phrase; } catch (e) { /* zostaje domyslna */ }
    let k = null;
    for (let i = 0; i < 30 && !k; i++) {
      k = fromSpy() || fromRequests() || fromSource() || fromGlobals();
      if (k) break;
      if (i === 3) poke(phrase);
      if (i === 12) poke(phrase.slice(0, -1) || "ipsc");
      await new Promise(r => setTimeout(r, 500));
    }
    if (!k || !k.key) {
      return { error: "no_key", diag: "pola: " + fields().length + ", zapytania do Algolii: " +
        performance.getEntriesByType("resource").filter(e => e.name.includes("algolia")).length +
        ", zalogowany: " + (document.querySelector('a[href*="logout"], form[action*="logout"]') ? "tak" : "nie") +
        ", strona: " + location.pathname + location.search + " „" + document.title.slice(0, 60) + "”" };
    }
    let validUntil = 0;
    try { const m = /validUntil=(\d+)/.exec(atob(k.key)); if (m) validUntil = Number(m[1]); } catch (e) { /* klucz bez terminu */ }
    try {
      const r = await fetch("https://" + k.appId.toLowerCase() + "-dsn.algolia.net/1/indexes/*/queries?x-algolia-application-id=" +
        encodeURIComponent(k.appId) + "&x-algolia-api-key=" + encodeURIComponent(k.key), {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: JSON.stringify({ requests: [{ indexName: "postmatches", params }] }),
      });
      if (!r.ok) return { error: "search_http", status: r.status };
      const j = await r.json();
      const res = (j.results && j.results[0]) || {};
      return { ok: true, appId: k.appId, key: k.key, validUntil, nbHits: res.nbHits || 0, hits: res.hits || [] };
    } catch (e) {
      return { error: "search_net", detail: String(e && e.message ? e.message : e) };
    }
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

  // Otwiera adres w karcie roboczej i wykonuje w niej funkcje, az ta odda wynik. Obsluguje
  // weryfikacje Cloudflare (prosi uzytkownika) i strony, ktore jeszcze sie laduja.
  async function tabCall(tabId, url, func, args, note, errors) {
    await navigate(tabId, url);
    const started = Date.now();
    let askedUser = false, lastErr = "", wrong = 0;
    while (Date.now() - started < (askedUser ? 180000 : 45000)) {
      let out;
      try {
        const res = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func, args });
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
        lastErr = "karta nie przeszła na właściwą stronę";
        if (++wrong % 10 === 0) await navigate(tabId, url); else await sleep(1000);
        continue;
      }
      if (out && out.error && errors[out.error]) throw new Error(errors[out.error](out));
      lastErr = "pusta odpowiedź ze strony";
      await sleep(1500);
    }
    throw new Error(askedUser ? "Weryfikacja PractiScore nie została dokończona." : "Nie udało się odczytać strony PractiScore" + (lastErr ? ": " + lastErr : "."));
  }

  function grabMatch(tabId, uuid, note) {
    return tabCall(tabId, "https://practiscore.com/results/all/" + uuid, pageGrab, [uuid], note, {
      no_results: () => "Ta strona nie ma opublikowanych wyników.",
      no_def: o => "PractiScore nie oddał danych meczu (HTTP " + (o.status || "?") + ").",
    });
  }

  // Dostep do practiscore.com: prosba musi wyjsc prosto z klikniecia (Firefox nie nadaje go przy instalacji).
  async function ensureAccess() {
    try { return await chrome.permissions.request({ origins: [ORIGIN] }); }
    catch (e) { return chrome.permissions.contains({ origins: [ORIGIN] }).catch(() => false); }
  }

  // ---- wyszukiwarka zawodow
  let searchKey = null;             // { appId, key, validUntil }
  function searchParams(q, onlyIpsc) {
    let p = "query=" + encodeURIComponent(q) + "&hitsPerPage=200&page=0&typoTolerance=false";
    if (onlyIpsc) p += "&facetFilters=" + encodeURIComponent(JSON.stringify(["match_subtype:ipsc"]));
    return p;
  }
  async function searchDirect(params) {
    const k = searchKey;
    const r = await fetch("https://" + k.appId.toLowerCase() + "-dsn.algolia.net/1/indexes/*/queries?x-algolia-application-id=" +
      encodeURIComponent(k.appId) + "&x-algolia-api-key=" + encodeURIComponent(k.key), {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: JSON.stringify({ requests: [{ indexName: "postmatches", params }] }),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return ((j.results && j.results[0]) || {}).hits || [];
  }
  async function searchViaTab(params, note) {
    const self = await chrome.tabs.getCurrent().catch(() => null);
    const tab = await chrome.tabs.create({ url: "about:blank", active: false });
    try {
      const out = await tabCall(tab.id, "https://practiscore.com/search/matches", pageSearch, [params], note, {
        no_key: o => "Nie udało się uruchomić wyszukiwarki PractiScore. Wklej linki do wyników ręcznie." + (o.diag ? " [" + o.diag + "]" : ""),
        search_http: o => "Wyszukiwarka PractiScore odpowiedziała błędem " + o.status + ".",
        search_net: o => "Wyszukiwarka PractiScore nie odpowiada: " + o.detail,
      });
      searchKey = { appId: out.appId, key: out.key, validUntil: out.validUntil };
      return out.hits;
    } finally {
      await chrome.tabs.remove(tab.id).catch(() => {});
      if (self) await chrome.tabs.update(self.id, { active: true }).catch(() => {});
    }
  }
  async function searchMatches(q, onlyIpsc, note) {
    const params = searchParams(q, onlyIpsc);
    let hits = null;
    if (searchKey && (!searchKey.validUntil || searchKey.validUntil - 60 > Date.now() / 1000)) {
      try { hits = await searchDirect(params); } catch (e) { hits = null; }
    }
    if (!hits) hits = await searchViaTab(params, note);
    return hits
      .filter(h => h && h.match_id && Ranking.nameMatches(h.match_name, q) && (!onlyIpsc || h.match_subtype === "ipsc"))
      .map(h => ({ uuid: String(h.match_id).toLowerCase(), name: String(h.match_name || "").trim(), date: String(h.match_date || "").slice(0, 10),
        where: [h.front_club_city, h.front_club_country].filter(Boolean).join(", "), kind: h.templateName || "" }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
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
    if (!uuids.length) { showError("Zaznacz zawody na liście albo wklej co najmniej jeden link do wyników, np. https://practiscore.com/results/all/…"); return; }
    try { localStorage.setItem("urls", $("urls").value); localStorage.setItem("best", $("best").value); } catch (e) { /* tryb prywatny */ }

    if (!(await ensureAccess())) { showError("Bez dostępu do practiscore.com wtyczka nie pobierze wyników. Kliknij „Policz ranking” jeszcze raz i zezwól na dostęp."); return; }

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

  // ---- lista znalezionych zawodow
  function findNote(kind, text) {
    const n = $("findNote");
    n.hidden = !text;
    n.textContent = text || "";
    n.setAttribute("data-kind", kind || "");
  }
  function syncPicked() {
    const chosen = Ranking.parseUrls($("urls").value);
    for (const li of $("found").children) {
      const on = chosen.includes(li.getAttribute("data-uuid"));
      li.classList.toggle("picked", on);
      li.querySelector("input").checked = on;
    }
  }
  function plDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? m[3] + "." + m[2] + "." + m[1] : "";
  }
  async function find() {
    const q = $("q").value.trim();
    if (q.length < 2) { findNote("err", "Wpisz co najmniej dwa znaki nazwy zawodów."); return; }
    if (!(await ensureAccess())) { findNote("err", "Bez dostępu do practiscore.com wtyczka nie wyszuka zawodów. Kliknij „Szukaj” jeszcze raz i zezwól na dostęp."); return; }
    $("find").disabled = true;
    findNote("", "Szukam…");
    try {
      const onlyIpsc = $("onlyIpsc").checked;
      const hits = await searchMatches(q, onlyIpsc, (kind, text) => findNote(kind, text));
      $("found").replaceChildren(...hits.map(h => {
        const box = View.el("input", { type: "checkbox" });
        box.addEventListener("change", () => {
          $("urls").value = Ranking.toggleUrl($("urls").value, h.uuid, box.checked);
          syncPicked();
        });
        return View.el("li", { "data-uuid": h.uuid }, View.el("label", null, box,
          View.el("span", { class: "date", text: plDate(h.date) }),
          View.el("span", { class: "name" }, h.name, h.where || (!onlyIpsc && h.kind) ? View.el("span", { class: "where", text: [h.where, onlyIpsc ? "" : h.kind].filter(Boolean).join(", ") }) : null)));
      }));
      $("found").hidden = !hits.length;
      syncPicked();
      findNote("", hits.length ? "Znalezione zawody: " + hits.length + ". Zaznacz edycje, które mają wejść do rankingu."
        : "Nic nie znaleziono. Spróbuj krótszej nazwy" + (onlyIpsc ? " albo odznacz „tylko zawody IPSC”." : "."));
    } catch (e) {
      findNote("err", e && e.message ? e.message : String(e));
    } finally {
      $("find").disabled = false;
    }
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
  $("find").addEventListener("click", find);
  $("q").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); find(); } });
  $("urls").addEventListener("input", syncPicked);
  $("print").addEventListener("click", () => window.print());

  // Podglad ukladu bez wtyczki (testy wygladu): window.__demo(mecze, n)
  window.__demo = (matches, n) => { lastResult = Ranking.compute(matches, n || 0); View.renderResults($("results"), lastResult); };
})();
