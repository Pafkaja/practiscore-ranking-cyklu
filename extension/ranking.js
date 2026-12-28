"use strict";
// Czysta logika rankingu: bez DOM i bez API przegladarki, zeby dalo sie ja testowac w node.
const Ranking = (() => {
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function parseUrls(text) {
    const out = [];
    for (const part of String(text || "").split(/\s+/)) {
      const m = UUID.exec(part);
      if (m && !out.includes(m[0].toLowerCase())) out.push(m[0].toLowerCase());
    }
    return out;
  }

  // Dopisuje albo usuwa link meczu w polu z linkami (jeden w wierszu).
  function toggleUrl(text, uuid, on) {
    const rows = String(text || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const kept = rows.filter(row => !row.toLowerCase().includes(uuid));
    if (on) kept.push("https://practiscore.com/results/all/" + uuid);
    return kept.join("\n");
  }
  // Czy kazde slowo zapytania wystepuje w nazwie (bez ogonkow i wielkosci liter).
  function nameMatches(name, query) {
    const n = fold(name);
    return fold(query).split(/\s+/).filter(Boolean).every(w => n.includes(w));
  }

  function fold(s) {
    return String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFKD").replace(/\p{M}/gu, "");
  }
  function tokens(fn, ln) {
    return fold(fn + " " + ln).split(/[^a-z0-9]+/).filter(Boolean).sort();
  }
  // Ta sama osoba mimo innej wielkosci liter, braku ogonkow, zamienionego imienia z nazwiskiem
  // albo spacji wokol lacznika w nazwisku.
  function personKey(fn, ln) {
    return tokens(fn, ln).join(" ");
  }
  function tidy(s) {
    return String(s || "").trim().replace(/\s+/g, " ");
  }

  // def: matchDefinition z PractiScore, matchResults: wyniki poziomu "Match" (tablica wpisow
  // {shooterId, division, percent}).
  function buildMatch(uuid, def, matchResults) {
    const byId = new Map();
    for (const s of def.match_shooters || []) {
      if (s.sh_uuid) byId.set(s.sh_uuid, s);
      if (s.sh_uid) byId.set(s.sh_uid, s);
    }
    const entries = [];
    const seen = new Set();
    for (const r of matchResults || []) {
      const s = byId.get(r.shooterId);
      if (!s || s.sh_del) continue;
      seen.add(s);
      const pct = Number(r.percent);
      entries.push({
        fn: tidy(s.sh_fn), ln: tidy(s.sh_ln),
        division: tidy(r.division || s.sh_dvp) || "Bez dywizji",
        percent: s.sh_dq || !isFinite(pct) ? 0 : pct,
        dq: !!s.sh_dq,
      });
    }
    // Zdyskwalifikowanych PractiScore nie pokazuje w wynikach: start sie liczy, wynik to 0.
    for (const s of def.match_shooters || []) {
      if (s.sh_dq && !s.sh_del && !seen.has(s)) {
        seen.add(s);
        entries.push({ fn: tidy(s.sh_fn), ln: tidy(s.sh_ln), division: tidy(s.sh_dvp) || "Bez dywizji", percent: 0, dq: true });
      }
    }
    return { uuid, name: tidy(def.match_name) || uuid, date: String(def.match_date || "").slice(0, 10), entries };
  }

  // Dane w ksztalcie osadzonym w stronie wynikow: {matchDef, results, levels?}.
  function matchLevelIndex(levels, results) {
    if (levels) {
      for (const [idx, lvl] of Object.entries(levels)) {
        if (/^match/i.test(String((lvl && lvl.name) || "").trim()) && results[idx]) return idx;
      }
    }
    return 0;
  }
  function fromEmbedded(uuid, data) {
    const idx = matchLevelIndex(data.levels, data.results || []);
    return buildMatch(uuid, data.matchDef || {}, (data.results || [])[idx] || []);
  }

  function compute(matches, bestN) {
    const ms = matches.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const n = ms.length;
    const best = bestN > 0 && bestN < n ? bestN : 0;
    const people = new Map();
    const warnings = [];
    ms.forEach((m, i) => {
      for (const e of m.entries) {
        const key = personKey(e.fn, e.ln) + "|" + fold(e.division);
        let p = people.get(key);
        if (!p) {
          p = { fn: e.fn, ln: e.ln, division: e.division, scores: new Array(n).fill(null), dq: new Array(n).fill(false) };
          people.set(key, p);
        }
        if (p.scores[i] !== null) {
          warnings.push(e.ln + " " + e.fn + " (" + e.division + ") ma dwa wyniki w edycji " + (i + 1) + "; zaliczono lepszy.");
          if (e.percent <= p.scores[i]) continue;
        }
        p.scores[i] = e.percent;
        p.dq[i] = e.dq;
      }
    });

    const byDiv = new Map();
    for (const p of people.values()) {
      const order = p.scores.map((s, i) => [s, i]).filter(x => x[0] !== null).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
      const counted = best ? order.slice(0, best) : order;
      p.counted = new Array(n).fill(false);
      for (const [, i] of counted) p.counted[i] = true;
      p.total = Math.round(counted.reduce((a, x) => a + x[0], 0) * 100) / 100;
      p.starts = order.length;
      if (!byDiv.has(p.division)) byDiv.set(p.division, []);
      byDiv.get(p.division).push(p);
    }
    const divisions = [...byDiv.entries()].map(([name, rows]) => {
      rows.sort((a, b) => b.total - a.total || a.ln.localeCompare(b.ln, "pl") || a.fn.localeCompare(b.fn, "pl"));
      rows.forEach((r, i) => { r.place = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].place : i + 1; });
      return { name, rows, top: rows.length ? rows[0].total : 0 };
    }).sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name, "pl"));

    // Podpowiedzi: wpisy, ktore wygladaja na te sama osobe pod inna pisownia.
    const hints = [];
    for (const d of divisions) {
      for (let i = 0; i < d.rows.length; i++) {
        for (let j = i + 1; j < d.rows.length; j++) {
          const a = d.rows[i], b = d.rows[j];
          if (a.scores.some((s, k) => s !== null && b.scores[k] !== null)) continue;
          const ta = tokens(a.fn, a.ln), tb = tokens(b.fn, b.ln);
          const shared = ta.filter(t => t.length >= 4 && tb.includes(t));
          if (!shared.length) continue;
          const ra = ta.filter(t => !shared.includes(t)), rb = tb.filter(t => !shared.includes(t));
          const close = !ra.length || !rb.length || ra.some(x => rb.some(y => x[0] === y[0]));
          if (close) hints.push(d.name + ": „" + a.ln + " " + a.fn + "” i „" + b.ln + " " + b.fn + "” to może być ta sama osoba.");
        }
      }
    }
    return { matches: ms, best, divisions, warnings, hints };
  }

  function fmt(x) {
    return x.toFixed(2).replace(".", ",");
  }

  function toCsv(r) {
    const q = v => { const s = String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [];
    r.matches.forEach((m, i) => lines.push(["E" + (i + 1), m.date, m.name].map(q).join(";")));
    lines.push(["Zaliczane wyniki", r.best || "wszystkie"].map(q).join(";"));
    for (const d of r.divisions) {
      lines.push("");
      lines.push(q(d.name));
      lines.push(["Miejsce", "Nazwisko", "Imię", ...r.matches.map((m, i) => "E" + (i + 1)), "Suma"].map(q).join(";"));
      for (const p of d.rows) {
        lines.push([p.place, p.ln, p.fn, ...p.scores.map((s, i) => (s === null ? "" : p.dq[i] ? "DQ" : fmt(s))), fmt(p.total)].map(q).join(";"));
      }
    }
    // BOM, zeby Excel poprawnie odczytal polskie znaki
    return String.fromCharCode(65279) + lines.join("\r\n") + "\r\n";
  }

  return { parseUrls, toggleUrl, nameMatches, personKey, buildMatch, fromEmbedded, compute, toCsv, fmt };
})();
if (typeof module !== "undefined") module.exports = Ranking;
