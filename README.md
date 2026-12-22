# Trollskred

*Du väckte trollet. Åk!*

Ett 3D-skidspel för webbläsaren. Du är en liten tomte på träskidor som har väckt ett bergstroll, och nu gäller det att hinna före det nerför ett fjäll som aldrig tar slut. Spelet går att spela med tangentbord, pekskärm eller handkontroll, på svenska och engelska.

## Så funkar det

- **Avståndet till trollet är ditt liv.** Det finns ingen hälsomätare. Åker du fort drar du ifrån, faller du kommer det närmare.
- **Trick ger ljus, ljus ger fart.** Volter, snurrar, grepp, stockglid och nära ögat-möten fyller lyktan. Bränn den för att rycka.
- **Poängen är din först när kedjan är säkrad.** Varje nytt trick höjer potten och multipliceras. Åk lugnt en stund så är den din. Faller du är den borta.
- **Ett helt dygn i backen.** Kalfjället i gryningen, granskogen, den frusna forsen, fäboden i solnedgången, Trollskogen om natten och isklyftan under norrskenet.
- **Dagens berg** är samma fjäll för alla, nytt varje dag, och du åker mot din egen skugga.

| | Tangentbord | Pekskärm | Handkontroll |
|---|---|---|---|
| Sväng, snurra i luften | A D eller ← → | dra med vänster tumme | vänster spak |
| Huka, släpp för att hoppa | mellanslag | håll höger tumme | A |
| Volt i luften, broms på snö | S W eller ↓ ↑ | dra nedåt eller uppåt | vänster spak |
| Grepp | håll hopp i luften | håll höger tumme i luften | A |
| Bränn lyktan | skift eller E | ljuset nere till höger | X, RB eller RT |
| Titta bakåt | C | håll på trollmätaren | Y eller LB |
| Paus, börja om, ljud | Esc, R, M | pausknappen | Start, Select |

## Köra och bygga

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

`npm run build` ger en enda fristående fil, `dist/index.html`. Den kan läggas på vilken webbplats som helst eller öppnas direkt från disken. Inget laddas ner under spelets gång: figurerna modelleras, fjället genereras och musiken spelas av koden.

```bash
npm test
```

Testerna låter en datorstyrd åkare ta sig nerför tolv berg och kontrollerar bland annat att spåret alltid är fritt, att klyftor går att hoppa över och att all geometri är hel.

## Hur koden är uppdelad

| Mapp | Innehåll |
|---|---|
| `src/sim` | Reglerna: åkaren, trollet, poängen. Vet inget om skärm eller ljud och är helt deterministisk, 120 steg per sekund. |
| `src/world` | Fjället: terräng, spår, hopp och hinder, byggt ur ett frö. |
| `src/render` | Allt som syns: snö, himmel, figurer, partiklar och kamera (Three.js med egna shaders). |
| `src/audio` | Musiken och alla ljud, syntetiserade med Web Audio. |
| `src/ui` | Menyer, HUD och logotyp. |
| `src/core` | Inmatning, sparning, uppdrag, språk och matematik. |
| `tools`, `dev` | Hjälpmedel för utveckling: skärmbilder, ljudmätning och genomspelningar i webbläsaren. |

---

**In English:** a browser ski chase. You are a small gnome who woke a mountain troll. Distance is your life, tricks make light, light makes speed. `npm install`, `npm run dev`; `npm run build` gives one self-contained `dist/index.html`. The game picks Swedish or English from your browser and you can switch in the settings.
