"use strict";
// Rysowanie wynikow. Tylko DOM, bez API wtyczki; dane trafiaja do strony przez textContent.
const View = (() => {
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) if (k !== null && k !== undefined) e.append(k);
    return e;
  }
  function plDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? m[3] + "." + m[2] + "." + m[1] : "";
  }
  // Polska odmiana po liczbie: forms = [1, 2-4, 5+].
  function plural(n, forms) {
    const d = n % 10, h = n % 100;
    return n + " " + (n === 1 ? forms[0] : d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? forms[1] : forms[2]);
  }
  function people(n) { return plural(n, ["zawodnik", "zawodników", "zawodników"]); }
  function slug(i) { return "dywizja-" + (i + 1); }

  function renderResults(root, r) {
    const q = s => root.querySelector(s);
    const total = r.divisions.reduce((a, d) => a + d.rows.length, 0);
    q("#summary").textContent =
      plural(r.matches.length, ["edycja", "edycje", "edycji"]) + ", " + plural(r.divisions.length, ["dywizja", "dywizje", "dywizji"]) + ", " + people(total) + ". " +
      (r.best ? "Do sumy: " + plural(r.best, ["najlepszy wynik", "najlepsze wyniki", "najlepszych wyników"]) + " zawodnika; odrzucone są przekreślone." : "Do sumy liczą się wszystkie wyniki.");

    const eds = q("#editions");
    eds.replaceChildren(...r.matches.map((m, i) => el("li", null,
      el("span", { class: "tag", text: "E" + (i + 1) }),
      el("span", null,
        el("a", { href: "https://practiscore.com/results/all/" + encodeURIComponent(m.uuid), target: "_blank", rel: "noopener", text: m.name }),
        el("br"), el("span", { class: "date", text: plDate(m.date) })))));

    const notes = [...r.warnings, ...r.hints];
    const checks = q("#checks");
    checks.hidden = !notes.length;
    checks.querySelector("summary").textContent = "Do sprawdzenia: " + notes.length;
    checks.querySelector("ul").replaceChildren(...notes.map(t => el("li", { text: t })));

    q("#divnav").replaceChildren(...r.divisions.map((d, i) =>
      el("a", { href: "#" + slug(i) }, d.name, el("span", { class: "n", text: String(d.rows.length) }))));

    q("#tables").replaceChildren(...r.divisions.map((d, i) => {
      const head = el("tr", null,
        el("th", { class: "place", scope: "col", text: "Miejsce" }),
        el("th", { class: "who", scope: "col", text: "Zawodnik" }),
        ...r.matches.map((m, k) => el("th", { scope: "col", title: m.name + " (" + plDate(m.date) + ")", text: "E" + (k + 1) })),
        el("th", { class: "sum", scope: "col", text: "Suma" }));
      const rows = d.rows.map(p => el("tr", { "data-place": String(p.place) },
        el("td", { class: "place" }, el("span", { text: String(p.place) })),
        el("td", { class: "who" }, el("span", { class: "ln", text: p.ln }), " " + p.fn),
        ...p.scores.map((s, k) => {
          if (s === null) return el("td", { class: "score none", text: "–" });
          if (p.dq[k]) return el("td", { class: "score" + (p.counted[k] ? "" : " dropped") }, el("span", { class: "dq", title: "Dyskwalifikacja", text: "DQ" }));
          return el("td", { class: "score" + (p.counted[k] ? "" : " dropped"), text: Ranking.fmt(s) });
        }),
        el("td", { class: "sum" },
          el("span", { class: "bar", style: "width: calc((100% - 24px) * " + (d.top > 0 ? (p.total / d.top).toFixed(4) : 0) + ")" }),
          el("span", { class: "val", text: Ranking.fmt(p.total) }))));
      return el("section", { class: "division", id: slug(i) },
        el("div", { class: "division-head" }, el("h3", { text: d.name }), el("span", { class: "n", text: people(d.rows.length) })),
        el("div", { class: "table-scroll" }, el("table", null, el("thead", null, head), el("tbody", null, ...rows))));
    }));
    root.hidden = false;
  }

  return { el, renderResults };
})();
