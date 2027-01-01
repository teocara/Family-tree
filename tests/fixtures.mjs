// An invented family for the tests. No real names, places or stories.

export function sampleTree() {
  const person = (id, name, birth, death, note) => [id, { id, name, ...(birth && { birth }), ...(death && { death }), ...(note && { note }) }];
  const persons = Object.fromEntries([
    person('p1', 'Ettore Provetti', '1890', '1961', 'mugnaio a Borgofinto'),
    person('p2', 'Adele Campioni', '1894', '1970'),
    person('p3', 'Bruno Provetti', '1920', '1999', 'falegname a Borgofinto'),
    person('p4', 'Clara Provetti', '1923', '2008'),
    person('p5', 'Dina Esempi', '1924', '2011'),
    person('p6', 'Furio Modelli', '1919', '1988', 'emigrato a Portoprova'),
    person('p7', 'Giulia Provetti', '1948', '', 'maestra a Borgofinto'),
    person('p8', 'Ivo Provetti', '1952'),
    person('p9', 'Lidia Modelli', '1950', '', 'vive a Portoprova'),
    person('p10', 'Marco Saggi', '1946'),
    person('p11', 'Nora Bozza', '1955'),
    person('p12', 'Olmo Saggi', '1975'),
    person('p13', 'Piera Saggi', '1979', '', 'infermiera a Portoprova'),
    person('p14', 'Remo Provetti', '1983'),
  ]);
  persons.p3.mem = [{ id: 'm1', t: 'La domenica apriva la bottega solo per aggiustare i giocattoli dei bambini del paese.', by: 'Giulia', at: '2026-03-14T10:00:00Z' }];
  persons.p1.mem = [{ id: 'm2', t: 'Teneva un quaderno con il peso di ogni sacco di farina, e in fondo le ricette della moglie.', by: 'Ivo', at: '2026-04-02T10:00:00Z' }];
  persons.p9.mem = [
    { id: 'm3', t: 'Ha imparato a nuotare nel canale dietro casa, di nascosto da tutti.', at: '2026-05-20T10:00:00Z' },
    { id: 'm4', t: 'A ogni compleanno manda una cartolina dipinta a mano.', by: 'Olmo', at: '2026-06-01T10:00:00Z' },
  ];
  const union = (id, partners, children) => ({ id, partners, children });
  const unions = [
    union('u1', ['p1', 'p2'], ['p3', 'p4']),
    union('u2', ['p3', 'p5'], ['p7', 'p8']),
    union('u3', ['p4', 'p6'], ['p9']),
    union('u4', ['p7', 'p10'], ['p12', 'p13']),
    union('u5', ['p8', 'p11'], ['p14']),
  ];
  return { persons, unions, nextP: 15, nextU: 6 };
}

export const sampleStory = () =>
  '<h2>La nostra storia</h2><p class="intro">Una famiglia inventata per le prove.</p>'
  + '<h3>Il mulino</h3><p><span class="who" data-p="p1">Ettore</span> comprò un mulino a Borgofinto. Tocca un nome per trovarlo nell’albero.</p>'
  + ['La piena', 'La bottega', 'Il viaggio', 'La scuola', 'Oggi'].map(t => `<section><h3>${t}</h3><p class="when">Un anno inventato</p><p>${'Qui il racconto continua con parole scritte solo per riempire la pagina. '.repeat(3)}</p></section>`).join('');

export const samplePlaces = () => [
  { area: 'po', n: 1, name: 'Borgofinto', lat: 45.05, lon: 10.55, match: 'borgofinto', when: '1890', text: 'Qui c’era il mulino.' },
  { area: 'po', name: 'Villaprova', lat: 44.95, lon: 10.75, side: 'l', approx: true },
  { area: 'mondo', name: 'Portoprova', lat: -34.6, lon: -58.4, match: 'portoprova', text: 'Dove qualcuno è andato a cercare fortuna.' },
];

export const sampleNews = () => [
  { at: '2026-12-30T18:00:00Z', events: [{ k: 'new', id: 'p14', name: 'Remo Provetti' }, { k: 'mem', id: 'p3', name: 'Bruno Provetti' }] },
  { at: '2026-11-02T09:00:00Z', events: [{ k: 'birth', id: 'p8', name: 'Ivo Provetti' }, { k: 'note', id: 'p9', name: 'Lidia Modelli' }, { k: 'gone', id: 'p99', name: 'Nome Cancellato' }] },
];
