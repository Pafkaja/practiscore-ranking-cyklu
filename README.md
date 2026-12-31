# Ranking cyklu zawodów PractiScore

Wtyczka do przeglądarki dla organizatorów i zawodników IPSC. Wklejasz linki do wyników kolejnych edycji z [PractiScore](https://practiscore.com), a wtyczka liczy klasyfikację cyklu osobno w każdej dywizji: sumę procentów ze wszystkich edycji albo z N najlepszych. Wynik można pobrać jako CSV albo wydrukować do PDF.

## Instalacja

### Firefox

1. Otwórz stronę wtyczki w [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/practiscore-ranking-cyklu/).
2. Kliknij **Dodaj do Firefoksa** i potwierdź **Dodaj**.
3. Ikona wtyczki pojawi się na pasku narzędzi; jeśli jej nie widać, kliknij ikonę puzzla i przypnij wtyczkę do paska.

Przy pierwszym szukaniu lub liczeniu Firefox zapyta o dostęp do `practiscore.com` – zezwól, bez tego wtyczka nie pobierze wyników. Aktualizacje instalują się same.

### Chrome

1. Otwórz stronę wtyczki w [Chrome Web Store](https://chromewebstore.google.com/detail/jjcebaoglnbnbpbdbeojphifppgngdnp).
2. Kliknij **Dodaj do Chrome** i potwierdź **Dodaj rozszerzenie**.
3. Kliknij ikonę puzzla na pasku narzędzi i przypnij wtyczkę.

### Edge

Edge instaluje wtyczki z Chrome Web Store. Otwórz [stronę wtyczki](https://chromewebstore.google.com/detail/jjcebaoglnbnbpbdbeojphifppgngdnp), na pasku u góry kliknij **Zezwalaj na rozszerzenia z innych sklepów**, a potem **Pobierz** i **Dodaj rozszerzenie**.

### Instalacja ręczna

Paczki każdej wersji są w [wydaniach](https://github.com/Pafkaja/practiscore-ranking-cyklu/releases). W Chrome i Edge: rozpakuj `practiscore_ranking_cyklu-<wersja>-chrome.zip`, otwórz `chrome://extensions` (w Edge `edge://extensions`), włącz **Tryb dewelopera**, kliknij **Załaduj rozpakowane** i wskaż rozpakowany katalog. Tak zainstalowana wtyczka nie aktualizuje się sama.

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
2. W tej karcie odczytuje dane osadzone w stronie (blok JSON `results-runtime-config`): definicję meczu z listą zawodników oraz wyniki dywizji policzone przez PractiScore.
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
