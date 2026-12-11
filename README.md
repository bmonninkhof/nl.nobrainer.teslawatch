# Tesla voorraad-alarm

Een Chrome-extensie die de Tesla-voorraad in Nederland in de gaten houdt en je een pushmelding op je telefoon stuurt zodra er een Model Y binnenkomt die aan jouw eisen voldoet. Het werkt voor nieuwe auto's (ook demo-auto's) en occasions.

Tesla's voorraad verandert snel: gewilde uitvoeringen staan soms maar een paar uur online. Met deze extensie hoef je niet steeds zelf te kijken. Je stelt één keer in wat je zoekt; de extensie kijkt op de achtergrond en meldt het via de gratis app [ntfy](https://ntfy.sh).

> Dit is een onofficieel hobbyproject en heeft niets met Tesla, Inc. te maken. Zie [Disclaimer](#disclaimer).

## Wat het doet

- **Zoeken op jouw eisen**: nieuw en/of occasion, uitvoering (RWD, Long Range RWD, Long Range AWD, Performance), kleur, interieur, velgen, bouwjaar, en voor occasions de km-stand en de schadehistorie (voorwaarde). Optioneel alleen auto's met trekhaak.
- **Pushmeldingen via ntfy** bij:
  - een nieuwe auto die aan je eisen voldoet (met prijs, km-stand, locatie en een directe link naar de bestelpagina);
  - een **bijna-treffer**: alleen de trekhaak ontbreekt, of de km-stand ligt tot 15% boven je grens;
  - een **prijsverlaging** van een gemelde auto;
  - een gemelde auto die **verdwijnt** (meestal verkocht) of **terugkomt**;
  - optioneel **elke wijziging in het aanbod** en/of een **dagoverzicht**.
- **Meldingen pauzeren**: 1 uur, 4 uur, tot morgen of helemaal uit. De extensie blijft wel zoeken.
- **Overzicht**: alle auto's die nu online staan, met treffers bovenaan, wat vandaag nieuw is in het groen, en per auto waarop hij afvalt. Kolommen kun je filteren en verbergen.
- **Geschiedenis**: elke auto die de extensie ooit zag, hoe lang hij online stond, prijsverloop, en hoe snel bepaalde uitvoeringen en kleuren verdwijnen.
- **Meldingen**: alle verstuurde pushes, per dag en per soort.
- **Uitleg**: een ingebouwde handleiding, met de links naar de ntfy-app.
- **Rustig zoeken**: steeds een willekeurige tijd tussen twee checks, standaard 's nachts stil, en een automatische pauze als Tesla de toegang weigert.
- Licht en donker thema.

## Installeren

De extensie staat niet in de Chrome Web Store; je laadt hem zelf in:

1. Download deze repository: **Code › Download ZIP** en pak hem uit, of `git clone` hem.
2. Open in Chrome `chrome://extensions`.
3. Zet rechtsboven **Ontwikkelaarsmodus** aan.
4. Klik op **Uitgepakte extensie laden** en kies de map `extensie`.
5. Zet de extensie vast via het puzzelstukje in de werkbalk, zodat je het icoon ziet.

Werkt ook in andere Chromium-browsers zoals Edge en Brave.

### Updaten

Haal de nieuwe versie op (opnieuw downloaden of `git pull`) en klik bij de extensie in `chrome://extensions` op het herlaad-pijltje. Je instellingen en geschiedenis blijven bewaard.

## ntfy instellen

1. Installeer de ntfy-app:
   [App Store (iPhone/iPad)](https://apps.apple.com/app/ntfy/id1625396347) ·
   [Google Play (Android)](https://play.google.com/store/apps/details?id=io.heckel.ntfy) ·
   [F-Droid](https://f-droid.org/packages/io.heckel.ntfy/)
2. Bij de eerste start maakt de extensie een eigen, willekeurig **topic** aan, bijvoorbeeld `teslawatch-k3m9…`. Je vindt het onderaan de popup en op de pagina **Uitleg**.
3. Tik in de ntfy-app op **+** en abonneer je op precies dat topic (server: `ntfy.sh`).
4. Klik in de popup op **Testmelding**. Komt die binnen, dan werkt alles.

**Houd je topic geheim.** Bij ntfy.sh heeft een topic geen wachtwoord: iedereen die de naam kent, kan je meldingen lezen en er zelf berichten op zetten. Een eigen topic kies je onderaan de popup (letters, cijfers, `-` en `_`, maximaal 64 tekens).

## Gebruik

- Klik op het icoon en stel in waar je naar zoekt. Wijzigingen worden direct opgeslagen.
- **Nu checken** doet meteen een check; anders zoekt de extensie zelf, steeds na een willekeurige tijd tussen de ingestelde grenzen (standaard 5–15 minuten).
- De badge op het icoon toont het aantal treffers. Oranje betekent dat de extensie na een blokkade even rustiger zoekt, rood een pauze of fout, grijs dat de meldingen gepauzeerd zijn.
- **Chrome moet openstaan en je computer moet wakker zijn**; er draait niets in de cloud.

Meer uitleg staat in de extensie zelf, op de pagina **Uitleg**.

## Privacy

- De extensie haalt alleen de openbare voorraadgegevens op van `tesla.com` en stuurt meldingen naar `ntfy.sh`. Er zijn geen andere servers, accounts, analytics of tracking.
- Je instellingen staan in Chrome (`chrome.storage.sync`), de voorraad, geschiedenis en het meldingenlogboek lokaal op je computer (`chrome.storage.local`).
- Wat er in een pushmelding staat (auto, prijs, locatie, link) gaat via ntfy.sh naar je telefoon. ntfy.sh bewaart berichten ongeveer 12 uur.

## Ontwikkelen

Gewone JavaScript, HTML en CSS, zonder build-stap of afhankelijkheden (Manifest V3).

```
extensie/          de extensie zelf (dit laad je in Chrome)
  manifest.json
  background.js    service worker: ophalen, vergelijken, meldingen
  config.js        gedeelde instellingen en herkenning van uitvoering, kleur enz.
  popup.*          instellingen en status
  overzicht.*      huidige voorraad
  geschiedenis.*   tijdlijn en analyse
  meldingen.*      verstuurde pushes
  uitleg.*         handleiding
  stijl.css, thema.js   gedeelde opmaak, licht/donker
tests/             tests in Node, met een nagebootste Chrome, Tesla-API en ntfy
iconen-bron/       bronbestanden (SVG) van het icoon
```

Tests draaien (Node 18 of nieuwer):

```bash
npm test
```

of `node tests/alles.js -v` voor alle details. Elk testbestand is ook los te draaien, bijvoorbeeld `node tests/test-prijs.js`.

## Disclaimer

Dit project is niet verbonden aan, gesponsord door of goedgekeurd door Tesla, Inc. "Tesla" en "Model Y" zijn handelsmerken van Tesla, Inc. en worden hier alleen gebruikt om te beschrijven waar de extensie mee werkt.

De extensie leest de openbare voorraadpagina's van tesla.com, net als een bezoeker die regelmatig kijkt. Tesla kan die pagina's op elk moment veranderen, waardoor de extensie (tijdelijk) niet meer werkt, en kan te vaak opvragen blokkeren. Gebruik is op eigen risico. Houd de zoekfrequentie redelijk en respecteer de gebruiksvoorwaarden van tesla.com. De extensie bestelt of reserveert nooit iets; dat doe je altijd zelf.

## Licentie

[MIT](LICENSE)
