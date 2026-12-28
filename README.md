# Ranking cyklu zawodów PractiScore

Wtyczka do przeglądarki dla organizatorów i zawodników IPSC. Wklejasz linki do wyników kolejnych edycji z [PractiScore](https://practiscore.com), a wtyczka liczy klasyfikację cyklu osobno w każdej dywizji: sumę procentów ze wszystkich edycji albo z N najlepszych. Wynik można pobrać jako CSV albo wydrukować do PDF.

## Instalacja

Wtyczka nie jest jeszcze w sklepach. Paczki są w [wydaniach](https://github.com/Pafkaja/practiscore-ranking-cyklu/releases).

- **Chrome i Edge:** pobierz i rozpakuj `practiscore_ranking_cyklu-<wersja>-chrome.zip`. Otwórz `chrome://extensions` (w Edge `edge://extensions`), włącz **Tryb dewelopera**, kliknij **Załaduj rozpakowane** i wskaż rozpakowany katalog.
- **Firefox:** zwykły Firefox instaluje na stałe tylko dodatki podpisane przez Mozillę, więc do czasu publikacji w Firefox Add-ons działa instalacja tymczasowa: `about:debugging` → **Ten Firefox** → **Załaduj tymczasowy dodatek** → wskaż `practiscore_ranking_cyklu-<wersja>-firefox.zip`. Taki dodatek znika po zamknięciu przeglądarki.

## Użycie

1. Kliknij ikonę wtyczki na pasku narzędzi.
2. Wpisz nazwę cyklu albo klubu, kliknij **Szukaj** i zaznacz edycje na liście. Możesz też wkleić linki do wyników, po jednym w wierszu, np. `https://practiscore.com/results/all/…`.
3. Opcjonalnie podaj, ile najlepszych wyników zawodnika zaliczać.
4. Kliknij **Policz ranking**. Wtyczka otworzy w tle kartę PractiScore, pobierze kolejne mecze i sama ją zamknie. Jeśli PractiScore poprosi o weryfikację przeglądarki, dokończ ją w tej karcie.

## Zasady liczenia

- Punkty za edycję to procent wyniku zwycięzcy dywizji, wzięty z PractiScore.
- Zawodnik to imię + nazwisko + dywizja. Wielkość liter, polskie znaki, kolejność imienia i nazwiska oraz spacje wokół łącznika nie mają znaczenia. „Maciek” i „Maciej” to dwie osoby; wtyczka wypisuje takie pary w sekcji „Do sprawdzenia”.
- Dyskwalifikacja liczy się jako start z wynikiem 0. Nieobecność nie daje wyniku.
- Przy remisie zawodnicy dostają to samo miejsce.

## Jak działa

PractiScore nie udostępnia już publicznie plików z wynikami, a serwis stoi za Cloudflare, które nie wpuszcza serwerów. Dane da się pobrać tylko zwykłą przeglądarką, dlatego to wtyczka, a nie strona.

1. Strona wtyczki (`ranking.html`) otwiera w tle kartę `practiscore.com/results/all/<uuid>`.
2. W tej karcie pobiera definicję meczu z `POST /results/report_data/<uuid>` (zapasowo z danych osadzonych w stronie) oraz wyniki dywizji policzone przez PractiScore.
3. Ranking liczy `ranking.js`, tabelę rysuje `view.js`.

Lista zawodów pochodzi z wyszukiwarki PractiScore (indeks `postmatches` w Algolii). Klucz do niej jest krótkotrwały, więc wtyczka odczytuje go z karty `practiscore.com/search/matches` i odświeża, gdy wygaśnie.

Wtyczka nie zbiera ani nie wysyła żadnych danych; wszystko zostaje w przeglądarce.

## Pliki

| Plik | Rola |
|---|---|
| `extension/manifest.json` | manifest MV3 (wersja dla Firefoksa; wersję dla Chrome generuje `buduj.sh`) |
| `extension/background.js` | otwieranie strony rankingu po kliknięciu ikony |
| `extension/app.js` | pobieranie meczów w karcie PractiScore, obsługa formularza |
| `extension/ranking.js` | logika rankingu i eksport CSV, bez API przeglądarki |
| `extension/view.js` | rysowanie wyników |
| `extension/ranking.html`, `ranking.css` | strona rankingu |
| `test/ranking.test.js` | testy logiki |
| `buduj.sh` | testy, lint i paczki dla Firefoksa i Chrome |

## Budowanie

```
./buduj.sh
```

Wynik: `web-ext-artifacts/practiscore_ranking_cyklu-<wersja>-{firefox,chrome}.zip` oraz rozpakowane `dist/firefox` i `dist/chrome`. Paczka `chrome` służy też do Edge.

## Licencja

MIT
