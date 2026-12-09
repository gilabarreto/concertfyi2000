// node --test client/src/helpers/selectors.test.mjs

// Fuso fixo antes de qualquer Date. O CI roda em UTC, onde o bug de parse que o
// último teste deste arquivo cobre é invisível — e um teste que só passa por causa
// do fuso da máquina não está testando nada.
process.env.TZ = "America/Sao_Paulo";

import { test } from "node:test";
import assert from "node:assert";
import {
  getPastConcertsByArtist,
  getUpcomingConcertsByArtist,
  isArtist,
  artistKey,
  sameArtistName,
  fixTicketmasterMbid,
  eventStatusLabel,
  getBestImage,
  getCarouselSlides,
  parseSetlistDate,
  getTicketmasterGenres,
  getArtistAttraction,
  getUpcomingConcertsByCity,
  getExploreEvents,
  getRecentUpcomingSetlists,
} from "./selectors.js";

// Setlist.fm: DD-MM-YYYY
const past = (mbid, eventDate) => ({ id: eventDate, artist: { mbid }, eventDate });

// Ticketmaster: YYYY-MM-DD, e o artista só aparece pelo nome
const upcoming = (name, localDate) => ({
  id: localDate,
  dates: { start: { localDate } },
  _embedded: { attractions: [{ name }] },
});

const MBID = "b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d";

test("getPastConcertsByArtist: filtra pelo mbid, descarta futuro e ordena do mais recente", () => {
  const setlist = [
    past(MBID, "01-03-2024"),
    past(MBID, "15-08-2025"),
    past(MBID, "20-12-2099"), // futuro, não pode aparecer
    past("outro-artista", "10-10-2025"),
  ];

  const got = getPastConcertsByArtist(setlist, MBID).map((c) => c.id);

  assert.deepStrictEqual(got, ["15-08-2025", "01-03-2024"]);
});

test("getPastConcertsByArtist: lê DD-MM-YYYY, não MM-DD-YYYY", () => {
  // Se o parser trocasse dia e mês, 03-01 viria depois de 01-03.
  const [first] = getPastConcertsByArtist(
    [past(MBID, "01-03-2024"), past(MBID, "03-01-2024")],
    MBID,
  );

  assert.strictEqual(first.id, "01-03-2024");
  assert.strictEqual(first.dateObj.getMonth(), 2); // março
});

// Datas relativas de propósito: com o filtro de passado, data fixa no teste
// vira falha marcada no calendário.
// Montado a partir das partes locais, não de toISOString(): o selector parseia
// a data em horário local, e às 21h de um fuso negativo o UTC já é amanhã.
const dayOffset = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

test("getUpcomingConcertsByArtist: casa pelo nome, ordena do mais próximo e ignora evento sem _embedded", () => {
  const events = [
    upcoming("Radiohead", dayOffset(600)),
    upcoming("Radiohead", dayOffset(48)),
    upcoming("Blur", dayOffset(16)),
    { id: "sem-embedded", dates: { start: { localDate: dayOffset(77) } } },
  ];

  const got = getUpcomingConcertsByArtist(events, "Radiohead").map((e) => e.id);

  assert.deepStrictEqual(got, [dayOffset(48), dayOffset(600)]);
});

test("getUpcomingConcertsByArtist: descarta o que já passou e mantém o show de hoje", () => {
  const events = [
    upcoming("Radiohead", dayOffset(-1)),
    upcoming("Radiohead", dayOffset(-400)),
    upcoming("Radiohead", dayOffset(0)),
    upcoming("Radiohead", dayOffset(30)),
  ];

  const got = getUpcomingConcertsByArtist(events, "Radiohead").map((e) => e.id);

  assert.deepStrictEqual(got, [dayOffset(0), dayOffset(30)]);
});

test("getUpcomingConcertsByArtist: lista vazia quando o nome não bate", () => {
  const events = [upcoming("Radiohead", dayOffset(48))];

  // O join é pelo nome, não um fuzzy match: caixa não conta ("Why?" na Ticketmaster, "WHY?"
  // no setlist.fm), palavra a mais conta.
  assert.equal(getUpcomingConcertsByArtist(events, "radiohead").length, 1);
  assert.deepStrictEqual(getUpcomingConcertsByArtist(events, "Radiohead Tribute"), []);
  assert.deepStrictEqual(getUpcomingConcertsByArtist(undefined, "Radiohead"), []);
});

// A Ticketmaster oferece a mesma foto em 100, 205, 640, 1024, 1136 e 2048 de largura,
// e às vezes um _SOURCE de vários MB. Pegar a maior custou 21,7 MB na home e um LCP
// de 115s no mobile (Lighthouse, 2026-09-15). O certo é a menor que ainda cobre o
// espaço onde ela vai aparecer.
const tmSizes = [100, 205, 640, 1024, 1136, 2048].map((width) => ({
  ratio: "16_9",
  width,
  height: Math.round((width * 9) / 16),
  url: `${width}.jpg`,
}));

test("getBestImage: pega a menor que cobre a largura pedida, não a maior que existe", () => {
  assert.strictEqual(getBestImage(tmSizes, 640), "640.jpg");
  assert.strictEqual(getBestImage(tmSizes, 1024), "1024.jpg");

  // 800 não existe: sobe para a próxima que cobre, nunca desce para uma borrada.
  assert.strictEqual(getBestImage(tmSizes, 800), "1024.jpg");
});

test("getBestImage: se nenhuma cobre a largura pedida, fica com a maior disponível", () => {
  assert.strictEqual(getBestImage(tmSizes, 4000), "2048.jpg");
});

test("getBestImage: sem 16_9, escolhe entre as outras pelo mesmo critério", () => {
  assert.strictEqual(
    getBestImage(
      [
        { ratio: "3_2", width: 4000, height: 2666, url: "huge.jpg" },
        { ratio: "3_2", width: 640, height: 427, url: "ok.jpg" },
        { ratio: "4_3", width: 305, height: 225, url: "tiny.jpg" },
      ],
      640,
    ),
    "ok.jpg",
  );
});

test("getBestImage: ignora o _SOURCE gigante quando há uma variante que serve", () => {
  // Era daqui que vinham 18,1 MB dos 21,7 MB da home: 27 originais sem redimensionar.
  assert.strictEqual(
    getBestImage(
      [
        { ratio: "16_9", width: 640, height: 360, url: "640.jpg" },
        { ratio: "16_9", width: 4928, height: 2772, url: "foto_SOURCE" },
      ],
      640,
    ),
    "640.jpg",
  );
});

test("getBestImage: lista vazia devolve null", () => {
  assert.strictEqual(getBestImage([]), null);
});

test("parseSetlistDate: DD-MM-YYYY vira meia-noite LOCAL, não UTC", () => {
  const d = parseSetlistDate("16-09-2026");

  assert.strictEqual(d.getFullYear(), 2026);
  assert.strictEqual(d.getMonth(), 8); // setembro
  assert.strictEqual(d.getDate(), 16);

  // O ponto do teste. `new Date("2026-09-16")` é meia-noite UTC pela especificação,
  // que em São Paulo são 21h do dia 15 — e aí um show de amanhã entra na lista de
  // passados durante as últimas 3 horas de todo dia. Era o que a SearchPage fazia.
  assert.strictEqual(d.getHours(), 0);
  assert.notStrictEqual(d.getTime(), new Date("2026-09-16").getTime());
});

// Ticketmaster: /ticketmaster/events devolve `_embedded.events`, cada um com
// `_embedded.attractions` — que é quem tem o artista.
const event = (id, artistName, extra = {}) => ({
  id,
  name: `${artistName} live`,
  dates: { start: { localDate: "2026-10-01" } },
  _embedded: { attractions: [{ id: `att-${artistName}`, name: artistName }] },
  ...extra,
});

// A ordem sai sorteada, então comparar lista com lista testaria o Math.random.
const artistsOf = (slides) => slides.map((s) => s.artistName).sort();

test("getCarouselSlides: um slide por artista, o primeiro evento dele", () => {
  const slides = getCarouselSlides({
    _embedded: {
      events: [event("e1", "Kehlani"), event("e2", "Kehlani"), event("e3", "Fisher")],
    },
  });

  assert.strictEqual(slides.length, 2);
  assert.deepStrictEqual(artistsOf(slides), ["Fisher", "Kehlani"]);
  assert.strictEqual(slides.find((s) => s.artistName === "Kehlani").eventId, "e1");
});

test("getCarouselSlides: evento sem attraction fica de fora", () => {
  const slides = getCarouselSlides({
    _embedded: {
      events: [{ id: "sem", name: "Festival", dates: { start: { localDate: "2026-10-01" } } }],
    },
  });

  assert.deepStrictEqual(slides, []);
});

test("getCarouselSlides: resposta vazia ou sem _embedded não quebra", () => {
  assert.deepStrictEqual(getCarouselSlides(undefined), []);
  assert.deepStrictEqual(getCarouselSlides({}), []);
  assert.deepStrictEqual(getCarouselSlides({ _embedded: {} }), []);
});

test("getCarouselSlides: o slide leva o que o carrossel desenha", () => {
  const [slide] = getCarouselSlides({
    _embedded: {
      events: [
        event("e1", "Kehlani", {
          images: [{ width: 640 }],
          _embedded: {
            attractions: [{ id: "att-Kehlani", name: "Kehlani" }],
            venues: [{ name: "Rogers Place" }],
          },
        }),
      ],
    },
  });

  assert.deepStrictEqual(slide, {
    eventId: "e1",
    artistId: "att-Kehlani",
    artistName: "Kehlani",
    title: "Kehlani live",
    date: "2026-10-01",
    venue: "Rogers Place",
    images: [{ width: 640 }],
  });
});

test("getCarouselSlides: sem imagem vira lista vazia, não undefined", () => {
  const [slide] = getCarouselSlides({ _embedded: { events: [event("e1", "Fisher")] } });

  assert.deepStrictEqual(slide.images, []);
  assert.equal(slide.venue, "");
});

const classification = (genre, subGenre, primary = true) => ({
  primary,
  genre: { name: genre },
  subGenre: { name: subGenre },
});

test("getTicketmasterGenres: gênero e subgênero da classificação primária", () => {
  const attraction = { classifications: [classification("Metal", "Heavy Metal")] };

  assert.deepStrictEqual(getTicketmasterGenres(attraction), ["Metal", "Heavy Metal"]);
});

test("getTicketmasterGenres: 'Undefined' é 'sem essa informação', não um gênero", () => {
  const attraction = { classifications: [classification("Rock", "Undefined")] };

  assert.deepStrictEqual(getTicketmasterGenres(attraction), ["Rock"]);
});

test("getTicketmasterGenres: ignora classificação que não é a primária", () => {
  const attraction = {
    classifications: [
      classification("Pop", "Undefined", false),
      classification("Rock", "Indie Rock"),
    ],
  };

  assert.deepStrictEqual(getTicketmasterGenres(attraction), ["Rock", "Indie Rock"]);
});

test("getTicketmasterGenres: sem classificação não quebra", () => {
  assert.deepStrictEqual(getTicketmasterGenres({}), []);
  assert.deepStrictEqual(getTicketmasterGenres(undefined), []);
  assert.deepStrictEqual(getTicketmasterGenres({ classifications: [] }), []);
});

test("getArtistAttraction: casa pelo nome, não pega a primeira", () => {
  const band = { name: "Band" };
  const ticketmaster = { attractions: [{ name: "Tribute Band" }, band] };

  assert.strictEqual(getArtistAttraction(ticketmaster, "Band"), band);
  assert.strictEqual(getArtistAttraction(ticketmaster, "Other"), undefined);
  assert.strictEqual(getArtistAttraction({}, "Band"), undefined);
});

test("local lists require confirmed upcoming dates and distinguish neighboring cities", () => {
  const event = (id, city, start = {}) => ({
    id,
    dates: { start: { localDate: "2099-10-03", ...start } },
    _embedded: { venues: [{ city: { name: city } }], attractions: [{ name: "Band" }] },
  });
  const events = [
    event("city", "São Paulo"),
    event("neighbor", "Santos"),
    event("tbd", "São Paulo", { dateTBD: true }),
    event("missing", "São Paulo", { localDate: undefined }),
    event("past", "São Paulo", { localDate: "2000-01-01" }),
    event("unknown"),
  ];
  assert.deepEqual(
    getUpcomingConcertsByCity(events, "Sao Paulo").map((e) => e.id),
    ["city"],
  );
  assert.deepEqual(
    getUpcomingConcertsByCity(events, "São Paulo", false).map((e) => e.id),
    ["neighbor"],
  );
});

test("recent local entries include empty future setlists and exclude past or other locations", () => {
  const show = (id, eventDate, city = "Calgary", code = "CA") => ({
    id,
    eventDate,
    artist: { name: "Artist" },
    venue: { city: { name: city, country: { code } } },
    sets: { set: [] },
    lastUpdated: "2026-10-01T10:00:00Z",
  });
  const shows = [
    show("future", "03-10-2026"),
    show("past", "30-09-2026"),
    show("elsewhere", "03-10-2026", "Edmonton"),
    show("other-country", "03-10-2026", "Calgary", "US"),
    show("undated"),
  ];
  assert.deepEqual(
    getRecentUpcomingSetlists(shows, "Calgary", "CA", new Date(2026, 9, 1)).map((s) => s.id),
    ["future"],
  );
});

test("nearby concerts stay within 50 km of the selected location", () => {
  const event = (id, city, latitude, longitude) => ({
    id,
    dates: { start: { localDate: "2099-10-03" } },
    _embedded: {
      venues: [{ city: { name: city }, location: { latitude, longitude } }],
      attractions: [{ name: "Band" }],
    },
  });
  const events = [
    event("near", "Airdrie", 51.2917, -114.0144),
    event("far", "Edmonton", 53.5461, -113.4938),
    event("city", "Calgary", 51.0447, -114.0719),
    event("unknown", "Unknown"),
  ];
  assert.deepEqual(
    getUpcomingConcertsByCity(events, "Calgary", false, { lat: 51.0447, long: -114.0719 }).map(
      (e) => e.id,
    ),
    ["near"],
  );
});

test("events without an artist leave the concert lists for Explore Events, city and neighbors together", () => {
  const event = (id, city, localDate, attractions, latitude = 51.2917) => ({
    id,
    dates: { start: { localDate } },
    _embedded: {
      venues: [{ city: { name: city }, location: { latitude, longitude: -114.0144 } }],
      ...(attractions && { attractions }),
    },
  });
  const events = [
    event("show", "Calgary", "2099-10-03", [{ name: "Band" }]),
    event("party", "Calgary", "2099-10-05"),
    event("neighbor-party", "Airdrie", "2099-10-04", []),
    event("far-party", "Edmonton", "2099-10-01", undefined, 53.5461),
  ];
  const center = { lat: 51.0447, long: -114.0719 };
  assert.deepEqual(
    getUpcomingConcertsByCity(events, "Calgary").map((e) => e.id),
    ["show"],
  );
  assert.deepEqual(
    getUpcomingConcertsByCity(events, "Calgary", false, center).map((e) => e.id),
    [],
  );
  assert.deepEqual(
    getExploreEvents(events, "Calgary", center).map((e) => e.id),
    ["neighbor-party", "party"],
  );
});

test("isArtist: o mbid decide quando os dois lados têm; senão, o nome exato", () => {
  const mb = (id) => ({ musicbrainz: [{ id }] });
  const real = { name: "Bush", externalLinks: mb("AAAA-1") };
  const namesake = { name: "Bush", externalLinks: mb("bbbb-2") };
  const renamed = { name: "Guns N’ Roses", externalLinks: mb("cccc-3") };
  const noId = { name: "Bush" };

  assert.ok(isArtist(real, { name: "Bush", mbid: "aaaa-1" }), "mbid sem diferença de caixa");
  assert.ok(!isArtist(namesake, { name: "Bush", mbid: "aaaa-1" }), "homônimo com outro mbid");
  assert.ok(isArtist(renamed, { name: "Guns N' Roses", mbid: "cccc-3" }), "nome escrito diferente");
  assert.ok(
    isArtist(noId, { name: "Bush", mbid: "aaaa-1" }),
    "sem mbid na Ticketmaster, cai no nome",
  );
  assert.ok(isArtist(real, "Bush"), "só o nome, como antes");
  assert.ok(!isArtist(noId, { mbid: "aaaa-1" }));
  assert.ok(!isArtist(undefined, "Bush"));
});

test("getArtistAttraction: pelo mbid passa o tributo de mesmo nome", () => {
  const tribute = { name: "Band", externalLinks: { musicbrainz: [{ id: "tribute" }] } };
  const band = { name: "Band", externalLinks: { musicbrainz: [{ id: "band" }] } };

  assert.strictEqual(
    getArtistAttraction({ attractions: [tribute, band] }, { name: "Band", mbid: "band" }),
    band,
  );
});

test("getUpcomingConcertsByArtist: show cancelado sai; adiado e remarcado ficam com aviso", () => {
  const withStatus = (code, days) => ({
    ...upcoming("Radiohead", dayOffset(days)),
    dates: { start: { localDate: dayOffset(days) }, status: { code } },
  });
  const events = [
    withStatus("cancelled", 10),
    withStatus("postponed", 20),
    withStatus("onsale", 30),
  ];
  const got = getUpcomingConcertsByArtist(events, "Radiohead");
  const t = (text) => text;

  assert.deepStrictEqual(
    got.map((e) => e.id),
    [dayOffset(20), dayOffset(30)],
  );
  assert.strictEqual(eventStatusLabel(got[0], t), "Postponed");
  assert.strictEqual(eventStatusLabel(withStatus("rescheduled", 5), t), "Rescheduled");
  assert.strictEqual(eventStatusLabel(got[1], t), null);
  assert.strictEqual(eventStatusLabel(withStatus("offsale", 5), t), null);
});

test("fixTicketmasterMbid: nome igual num país onde o artista tocou vence o mbid errado", () => {
  const pod = { id: "K1", name: "P.O.D.", externalLinks: { musicbrainz: [{ id: "wrong" }] } };
  const event = (code) => ({
    id: code,
    _embedded: { attractions: [pod], venues: [{ country: { countryCode: code } }] },
  });
  const artist = { name: "P.O.D.", mbid: "right" };
  const shows = [{ artist, venue: { city: { country: { code: "US" } } } }];
  const tm = { attractions: [pod], events: [event("US")] };
  const fixed = fixTicketmasterMbid(tm, artist, shows);
  assert.ok(isArtist(fixed.attractions[0], artist));
  assert.ok(isArtist(fixed.events[0]._embedded.attractions[0], artist));
  assert.equal(fixTicketmasterMbid(fixed, artist, shows), fixed, "já certo: mesmo objeto");
  const elsewhere = { attractions: [pod], events: [event("RO")] };
  assert.equal(fixTicketmasterMbid(elsewhere, artist, shows), elsewhere, "outro país: homônimo");
});

test("artistKey: pontuação e 'and His Band' não separam o mesmo artista", () => {
  assert.equal(artistKey("Gene Simmons and His Band"), artistKey("Gene Simmons Band"));
  assert.equal(artistKey("W.A.S.P."), artistKey("WASP"));
  assert.notEqual(artistKey("Gene Simmons"), artistKey("Gene Simmons Band"));
  assert.ok(
    isArtist({ name: "Gene Simmons and His Band" }, { name: "Gene Simmons Band", mbid: "x" }),
  );
});

test("sameArtistName: acento, apóstrofo tipográfico e caixa não separam", () => {
  assert.ok(sameArtistName("Helene Grimaud", "Hélène Grimaud"));
  assert.ok(
    sameArtistName("Jason Bonham's Led Zeppelin Evening", "Jason Bonham’s Led Zeppelin Evening"),
  );
  assert.ok(sameArtistName("Why?", "WHY?"));
  assert.ok(!sameArtistName("Why?", "Why"));
});

// O setlist.fm grava "Mach‐Hommy" com U+2010; a Ticketmaster, com o hífen do teclado.
test("sameArtistName: hífen tipográfico vale o do teclado, hífen ausente não", () => {
  assert.ok(sameArtistName("Mach-Hommy", "Mach\u2010Hommy"));
  assert.ok(sameArtistName("Jay-Z", "Jay\u2013Z"));
  assert.ok(!sameArtistName("Mach-Hommy", "Mach Hommy"));
});

// O setlist.fm grava "lowerDEFINITION"; a Ticketmaster, "Lower Definition".
test("sameArtistName: espaço não separa, pontuação continua separando", () => {
  assert.ok(sameArtistName("Lower Definition", "lowerDEFINITION"));
  assert.ok(sameArtistName("Rise Against", " Rise  Against "));
  assert.ok(!sameArtistName("Why?", "Why"));
  assert.ok(!sameArtistName("Lower Definition", "Lower-Definition"));
});
