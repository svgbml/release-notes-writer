'use strict';
// An invented repository, for the example button and the tests. Newest first, like git log.
globalThis.Example = {
  repo: 'voorbeeld/plantenlogboek', tags: ['v1.2.0', 'v1.1.0', 'v1.0.0'], releases: ['v1.2.0', 'v1.1.0', 'v1.0.0'], from: 'v1.2.0',
  commits: [
    ['c9', ['c8'], 'github-actions[bot]', '2026-03-14', 'Update README screenshots'],
    ['c8', ['c7', 'b2'], 'Sam', '2026-03-14', 'Merge pull request #14 from voorbeeld/water\n\nWater reminder per plant'],
    ['b2', ['b1'], 'Sam', '2026-03-13', 'Reminder text\n\nNieuws: Je krijgt per plant een herinnering om water te geven.\nNews: You get a reminder to water each plant.'],
    ['b1', ['c7'], 'Sam', '2026-03-12', 'wip reminders'],
    ['c7', ['c6'], 'Noor', '2026-03-11', 'fix(foto): foto\'s van een telefoon staan niet meer op hun kant (#13)'],
    ['c6', ['c5'], 'Noor', '2026-03-10', 'feat(export): sla het logboek op als CSV-bestand (#12)'],
    ['c5', ['c4'], 'Sam', '2026-03-09', 'Revert "Groter lettertype in de lijst"'],
    ['c4', ['c3'], 'Sam', '2026-03-08', 'Groter lettertype in de lijst'],
    ['c3', ['c2'], 'Noor', '2026-03-07', 'test: datums rond de zomertijd'],
    ['c2', ['c1'], 'Noor', '2026-03-05', 'Zoeken vindt nu ook Latijnse namen'],
    ['c1', ['c0'], 'dependabot[bot]', '2026-03-02', 'Bump actions/checkout from 6 to 7 (#11)'],
  ].map(([sha, parents, author, date, message]) => ({ sha, parents, author, date: `${date}T12:00:00Z`, message })),
};
