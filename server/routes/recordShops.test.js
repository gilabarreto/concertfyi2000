const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createRecordShopsHandler } = require("./recordShops");

// O schema de verdade num SQLite em memória, com a interface do D1 que overture.js usa.
function d1(rows) {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8"));
  const insert = db.prepare(
    "INSERT INTO venues (band, lon, id, lat, name, category, website) VALUES (?, ?, ?, ?, ?, 'music_and_dvd_store', ?)",
  );
  for (const r of rows)
    insert.run(Math.floor(r.lat * 4), r.lon, r.id, r.lat, r.name, r.website ?? null);
  return {
    prepare: (sql) => ({
      bind: (...args) => ({
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        first: async () => db.prepare(sql).get(...args),
        run: async () => db.prepare(sql).run(...args),
      }),
    }),
  };
}

const call = async (handler, db, query = { lat: "51.0447", long: "-114.0719" }) => {
  const result = { status: 200, headers: {} };
  const res = {
    status(code) {
      result.status = code;
      return this;
    },
    set(name, value) {
      result.headers[name] = value;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler({ query, app: { locals: { db } } }, res);
  return result;
};

const names = (result) => result.body.shops.map((shop) => shop.name);

test("a shop without a site in Overture gets one from OSM, then from Google, cached", async () => {
  const db = d1([
    {
      id: "a",
      name: "Sloth Records",
      lat: 51.038,
      lon: -114.079,
      website: "http://slothrecords.com",
    },
    { id: "b", name: "Heritage Posters & Music", lat: 51.043, lon: -114.092 },
    { id: "c", name: "Stereotype Music YYC", lat: 51.03, lon: -114.04 },
  ]);
  const calls = [];
  const { list: handler } = createRecordShopsHandler({
    apiKey: "k",
    pause: async () => {},
    fetchJson: async (url, options) => {
      calls.push(url);
      if (url.includes("nominatim"))
        return options.params.q.startsWith("Heritage")
          ? [
              {
                name: "Heritage Posters and Music",
                extratags: { website: "https://heritageposters.com" },
              },
            ]
          : [];
      return {
        places: [
          {
            displayName: { text: "Stereotype Music" },
            location: { latitude: 51.0301, longitude: -114.0401 },
            websiteUri: "https://stereotype.example/shop",
          },
        ],
      };
    },
  });
  const first = await call(handler, db);
  assert.deepEqual(names(first), [
    "Sloth Records",
    "Heritage Posters & Music",
    "Stereotype Music YYC",
  ]);
  assert.equal(first.body.shops[2].website, "https://stereotype.example/");
  assert.equal(calls.length, 3); // OSM, OSM, Google
  await call(handler, db);
  assert.equal(calls.length, 3); // tudo do cache
});

test("at most two new lookups per visit; the rest wait for the next one", async () => {
  const db = d1(
    ["Wax One", "Wax Two", "Wax Three"].map((name, i) => ({
      id: `w${i}`,
      name,
      lat: 51.04 + i / 1000,
      lon: -114.07,
    })),
  );
  const { list: handler } = createRecordShopsHandler({
    pause: async () => {},
    apiKey: undefined,
    fetchJson: async (url, options) => [
      {
        name: options.params.q,
        extratags: { website: `https://${options.params.q.replace(/ /g, "")}.example` },
      },
    ],
  });
  const first = await call(handler, db);
  assert.equal(first.body.shops.length, 2);
  assert.match(first.headers["Cache-Control"], /max-age=300/);
  const second = await call(handler, db);
  assert.equal(second.body.shops.length, 3);
  assert.match(second.headers["Cache-Control"], /max-age=86400/);
});

test("past the daily Google cap a miss is not remembered", async () => {
  const db = d1([{ id: "x", name: "Groove Shop", lat: 51.04, lon: -114.07 }]);
  const day = `google-shop-sites:${new Date().toISOString().slice(0, 10)}`;
  await db.prepare("INSERT INTO store VALUES (?, '30', 0)").bind(day).run();
  let google = 0;
  const { list: handler } = createRecordShopsHandler({
    apiKey: "k",
    pause: async () => {},
    fetchJson: async (url) => {
      if (url.includes("google")) google += 1;
      return url.includes("nominatim") ? [] : { places: [] };
    },
  });
  assert.equal((await call(handler, db)).body.shops.length, 0);
  assert.equal(google, 0);
  await db.prepare("DELETE FROM store WHERE key = ?").bind(day).run(); // dia seguinte
  await call(handler, db);
  assert.equal(google, 1);
});

test("rejects a bad coordinate", async () => {
  const { list: handler } = createRecordShopsHandler();
  assert.equal((await call(handler, d1([]), { lat: "x", long: "1" })).status, 400);
});

test("About reads the shop's own site from our data, never a URL from the caller", async () => {
  const db = d1([
    {
      id: "s",
      name: "Sloth Records",
      lat: 51.038,
      lon: -114.079,
      website: "http://slothrecords.com/x",
    },
  ]);
  const read = [];
  const { about } = createRecordShopsHandler({
    siteAbout: async (website) => {
      read.push(website);
      return "Calgary's vinyl shop since 1995.";
    },
  });
  const found = await call(about, db, {
    id: "s",
    lat: "51.038",
    long: "-114.079",
    website: "http://evil.example",
  });
  assert.deepEqual(found.body, {
    about: "Calgary's vinyl shop since 1995.",
    source: "slothrecords.com",
  });
  assert.deepEqual(read, ["http://slothrecords.com/"]);
  assert.equal(
    (await call(about, db, { id: "nope", lat: "51.038", long: "-114.079" })).status,
    404,
  );
  assert.equal((await call(about, db, { lat: "51.038", long: "-114.079" })).status, 400);
  assert.equal(read.length, 1);
});
