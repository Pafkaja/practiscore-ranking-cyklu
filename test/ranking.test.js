"use strict";
// node --test test/   (probki: PS_SAMPLES=katalog z plikami {matchDef,scores,results})
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../extension/ranking.js");

const sh = (id, fn, ln, dvp, extra = {}) => ({ sh_uuid: id, sh_uid: id, sh_fn: fn, sh_ln: ln, sh_dvp: dvp, sh_dq: false, sh_del: false, ...extra });
const res = (id, division, percent) => ({ shooterId: id, division, percent });

test("parseUrls wyciaga uuid z linkow, bez powtorek", () => {
  const t = "https://practiscore.com/results/all/A3ED5BEA-2cd2-4e5e-832d-836c442992a9\n https://practiscore.com/results/new/b3f08295-f8be-4f13-941d-64d57e85ebee?x=1 smiec https://practiscore.com/results/all/a3ed5bea-2cd2-4e5e-832d-836c442992a9";
  assert.deepStrictEqual(R.parseUrls(t), ["a3ed5bea-2cd2-4e5e-832d-836c442992a9", "b3f08295-f8be-4f13-941d-64d57e85ebee"]);
});

test("toggleUrl dopisuje i usuwa link meczu", () => {
  const a = "a3ed5bea-2cd2-4e5e-832d-836c442992a9", b = "b3f08295-f8be-4f13-941d-64d57e85ebee";
  let t = R.toggleUrl("", a, true);
  assert.strictEqual(t, "https://practiscore.com/results/all/" + a);
  t = R.toggleUrl(t, b, true);
  assert.deepStrictEqual(R.parseUrls(t), [a, b]);
  t = R.toggleUrl(t, a, true);
  assert.deepStrictEqual(R.parseUrls(t), [b, a]);
  t = R.toggleUrl("https://practiscore.com/results/new/" + a.toUpperCase() + "\n\n" + t, a, false);
  assert.deepStrictEqual(R.parseUrls(t), [b]);
});

test("nameMatches wymaga wszystkich slow, bez ogonkow i wielkosci liter", () => {
  assert.ok(R.nameMatches("ARDEA IPSC LEV I pistolet/PCC edycja 4", "ardea ipsc"));
  assert.ok(R.nameMatches("Zawody o Puchar Żuław", "zulaw"));
  assert.ok(!R.nameMatches("2026 Area 6 Steel Challenge Championship", "ardea"));
});

test("personKey laczy rozne pisownie tej samej osoby", () => {
  assert.strictEqual(R.personKey("Michał", "ŻÓŁTOWSKI"), R.personKey("michal", "Zoltowski"));
  assert.strictEqual(R.personKey("Karol", "Przykładowy"), R.personKey("PRZYKŁADOWY", "Karol"));
  assert.strictEqual(R.personKey("Adam", "Nowak - Kowalski"), R.personKey("Adam", "Nowak-Kowalski"));
  assert.notStrictEqual(R.personKey("Maciek", "Kowalski"), R.personKey("Maciej", "Kowalski"));
});

test("buildMatch: skasowani odpadaja, DQ dostaje 0, nieobecni nie maja wpisu", () => {
  const def = { match_name: " Edycja 1 ", match_date: "2026-03-14", match_shooters: [
    sh("a", "Jan", "Kowalski", "Production"), sh("b", "Ewa", "Nowak", "Standard"),
    sh("c", "Usun", "Iety", "Production", { sh_del: true }), sh("d", "Dys", "Kwalifikowany", "Production", { sh_dq: true }),
    sh("e", "Nie", "Przyszedl", "Production"),
  ] };
  const m = R.buildMatch("u1", def, [res("a", "Production", "100.00"), res("b", "Standard", "87.5"), res("c", "Production", "50")]);
  assert.strictEqual(m.name, "Edycja 1");
  assert.deepStrictEqual(m.entries.map(e => [e.ln, e.division, e.percent, e.dq]), [
    ["Kowalski", "Production", 100, false], ["Nowak", "Standard", 87.5, false], ["Kwalifikowany", "Production", 0, true],
  ]);
});

function cycle() {
  const mk = (uuid, date, rows) => R.buildMatch(uuid, { match_name: uuid, match_date: date,
    match_shooters: rows.map((r, i) => sh(uuid + i, r[0], r[1], r[2])) }, rows.map((r, i) => res(uuid + i, r[2], r[3])));
  return [
    mk("m2", "2026-07-04", [["Jan", "Kowalski", "Production", "80"], ["Ewa", "Nowak", "Production", "100"], ["Adam", "Open", "Open", "100"]]),
    mk("m1", "2026-03-14", [["Jan", "Kowalski", "Production", "100"], ["Ewa", "Nowak", "Production", "90"], ["Jan", "Kowalski", "Open", "70"]]),
    mk("m3", "2026-09-26", [["JAN", "kowalski", "Production", "95"], ["Ewa", "Nowak", "Production", "60"]]),
  ];
}

test("compute: sortuje edycje po dacie, sumuje wszystko, rozdziela dywizje", () => {
  const r = R.compute(cycle(), 0);
  assert.deepStrictEqual(r.matches.map(m => m.uuid), ["m1", "m2", "m3"]);
  const prod = r.divisions.find(d => d.name === "Production");
  assert.deepStrictEqual(prod.rows.map(p => [p.place, p.ln, p.scores, p.total]), [
    [1, "Kowalski", [100, 80, 95], 275], [2, "Nowak", [90, 100, 60], 250],
  ]);
  const open = r.divisions.find(d => d.name === "Open");
  assert.deepStrictEqual(open.rows.map(p => [p.place, p.ln, p.scores, p.total]), [
    [1, "Open", [null, 100, null], 100], [2, "Kowalski", [70, null, null], 70],
  ]);
});

test("compute: N najlepszych zaznacza zaliczone i odrzucone", () => {
  const r = R.compute(cycle(), 2);
  const prod = r.divisions.find(d => d.name === "Production");
  const kow = prod.rows.find(p => p.ln === "Kowalski"), now = prod.rows.find(p => p.ln === "Nowak");
  assert.strictEqual(kow.total, 195);
  assert.deepStrictEqual(kow.counted, [true, false, true]);
  assert.strictEqual(now.total, 190);
  assert.deepStrictEqual(now.counted, [true, true, false]);
  assert.strictEqual(R.compute(cycle(), 5).best, 0);
});

test("compute: remis daje to samo miejsce, dubel w edycji daje ostrzezenie", () => {
  const def = { match_name: "x", match_date: "2026-01-01", match_shooters: [
    sh("a", "A", "Alfa", "Open"), sh("b", "B", "Beta", "Open"), sh("c", "C", "Gama", "Open"), sh("a2", "A", "Alfa", "Open")] };
  const m = R.buildMatch("x", def, [res("a", "Open", "90"), res("b", "Open", "90"), res("c", "Open", "50"), res("a2", "Open", "40")]);
  const r = R.compute([m], 0);
  assert.deepStrictEqual(r.divisions[0].rows.map(p => [p.place, p.ln]), [[1, "Alfa"], [1, "Beta"], [3, "Gama"]]);
  assert.strictEqual(r.warnings.length, 1);
});

test("compute: podpowiada mozliwe duplikaty osob", () => {
  const mk = (u, d, fn, ln) => R.buildMatch(u, { match_name: u, match_date: d, match_shooters: [sh(u, fn, ln, "Open")] }, [res(u, "Open", "100")]);
  const r = R.compute([mk("a", "2026-01-01", "Radek", "Testowy"), mk("b", "2026-02-01", "Radosław", "Testowy")], 0);
  assert.strictEqual(r.hints.length, 1);
});

test("toCsv: srednik, przecinek dziesietny, DQ", () => {
  const def = { match_name: "Edycja; 1", match_date: "2026-01-01", match_shooters: [sh("a", "A", "Alfa", "Open"), sh("d", "D", "Delta", "Open", { sh_dq: true })] };
  const csv = R.toCsv(R.compute([R.buildMatch("x", def, [res("a", "Open", "87.5")])], 0));
  assert.ok(csv.includes('E1;2026-01-01;"Edycja; 1"'));
  assert.ok(csv.includes("1;Alfa;A;87,50;87,50"));
  assert.ok(csv.includes("2;Delta;D;DQ;0,00"));
});

test("prawdziwe probki z PractiScore daja spojny ranking", { skip: !process.env.PS_SAMPLES }, () => {
  const dir = process.env.PS_SAMPLES;
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
  assert.ok(files.length > 0);
  const matches = files.map(f => R.fromEmbedded(f.replace(".json", ""), JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
  for (const m of matches) {
    assert.ok(m.entries.length > 5, m.name);
    const divs = new Set(m.entries.map(e => e.division));
    for (const d of divs) {
      const top = Math.max(...m.entries.filter(e => e.division === d).map(e => e.percent));
      assert.ok(top === 100 || top === 0, m.name + " / " + d + ": najlepszy ma " + top);
    }
  }
  const r = R.compute(matches, 0);
  assert.ok(r.divisions.length > 1);
  for (const d of r.divisions) for (const p of d.rows) assert.ok(p.total >= 0 && p.total <= 100 * matches.length + 1e-9);
});
