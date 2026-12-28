# Versienotities

Schrijft een kort, leesbaar bericht bij een nieuwe versie, op basis van de commits sinds de vorige. Als pagina, als opdracht en als GitHub Action.

*English: writes short release notes from the commits since the previous version, as a page, a command and a GitHub Action. The page has an English button; the command and the Action write English with `en`.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Versienotities met het voorbeeld: links de commits, rechts de notities" width="1200"></picture>
<!-- screenshots:end -->

## Zelf bepalen wat er staat

De tool vat niets samen en vertaalt niets. Zonder hulp gebruikt hij de eerste regel van elke commit. Wil je een andere zin, zet die dan in de tekst van de commit of pull request:

```
Add calibration curve (#1)

Nieuws: Je kunt nu een ijklijn maken die de concentratie per monster geeft.
News: You can now make a calibration curve that gives the concentration per sample.
```

Meer regels mag. Een regel die met een spatie begint, hoort bij de vorige. `Nieuws: geen` laat de commit weg.

## Drie manieren

**Pagina.** Download `Release-Notes-Writer.html` bij [Releases](../../releases/latest) en dubbelklik erop. Vul een openbare repository in, pas de tekst aan en kopieer die, of zet de release klaar op GitHub. De pagina brengt zelf nooit iets uit.

**GitHub Action.** In een workflow die een release maakt:

```yaml
- uses: actions/checkout@v7
- uses: svgbml/release-notes-writer@v1
  id: notes
  with:
    version: v1.2.0        # de versie die je gaat uitbrengen
- run: gh release create v1.2.0 --target "$GITHUB_SHA" --notes-file "$NOTES"
  env:
    GH_TOKEN: ${{ github.token }}
    NOTES: ${{ steps.notes.outputs.file }}
```

Andere instellingen: `language` (`nl` of `en`), `max` (standaard 8 regels) en `folder`. De ontbrekende geschiedenis haalt de Action zelf op. Op de pagina van de run staat ook welke commits zijn weggelaten, en waarom.

**Opdracht.** Werkt ook voor privérepositories, zonder internet. Alleen Node en git zijn nodig.

```
node cli.js ../ov-tool --version v1.5.0 --why
```

`node cli.js --help` toont alle opties.

## Wat hij kiest

- Weg: automatische commits, updates van dependencies, tests, documentatie, losse versienummers en wijzigingen die voor de release weer zijn teruggedraaid.
- Een samengevoegde pull request telt als één regel, met de titel van die pull request.
- Volgorde: eerst wat iets breekt, dan zelf geschreven regels, daarna nieuw, veranderd en opgelost.
- E-mailadressen gaan eruit en een `@naam` geeft niemand een melding.
- De vorige versie is de hoogste eerdere tag zoals `v1.2.0`. Zonder vorige versie staat er *Eerste versie*, tenzij je zelf regels hebt geschreven.

## Waar je op moet letten

- Of iets nieuw of opgelost is, wordt geraden uit het eerste woord van de commit, in het Nederlands en Engels.
- Een melding dat een regel in een andere taal staat, is een schatting op basis van veelgebruikte woorden.
- De pagina laadt hoogstens 500 commits. GitHub staat zonder account [60 verzoeken per uur](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) toe; een repository openen kost er meestal vijf.
- Getest op de geschiedenis van elf echte repositories met de opdracht, en in Chromium met nagebootste antwoorden van GitHub. Niet getest in Firefox en Safari.

## Internet en updates

De pagina haalt gegevens op bij api.github.com en stuurt alleen de naam van de repository mee. Hij kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt hij zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Voor ontwikkelaars

JavaScript, omdat dezelfde code zo in de browser, op de opdrachtregel en in een Action werkt. Er zijn geen dependencies. `notes.js` maakt de keuzes, `cli.js` leest git, `action.js` is de Action en `app.js` het scherm. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter).

```
node --test       # tests
node build.js     # maakt dist/Release-Notes-Writer.html
node look.js      # opent de pagina in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js` en start bij *Actions* de workflow *Release*. Die maakt de release met deze tool zelf, en werkt de branches `program` (voor de updater) en `v1` (voor de Action) bij.
