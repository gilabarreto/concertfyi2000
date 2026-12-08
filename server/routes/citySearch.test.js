const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCitySearchHandler } = require("./citySearch");

const call = async (handler, query) => {
  const result = { status: 200 };
  const res = {
    status(code) {
      result.status = code;
      return this;
    },
    set() {
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler({ query }, res);
  return result;
};

const geoapifyRecife = {
  results: [
    {
      place_id: "abc123",
      city: "Recife",
      state: "Pernambuco",
      country: "Brazil",
      country_code: "br",
      lat: -8.0584933,
      lon: -34.8848193,
      result_type: "city",
    },
  ],
};

const photonRecife = {
  features: [
    {
      properties: {
        osm_type: "R",
        osm_id: 303585,
        name: "Recife",
        state: "Pernambuco",
        country: "Brazil",
        countrycode: "BR",
      },
      geometry: { type: "Point", coordinates: [-34.8848193, -8.0584933] },
    },
  ],
};

const recife = {
  city: "Recife",
  state: "Pernambuco",
  country: "Brazil",
  countryCode: "BR",
  lat: -8.0584933,
  lon: -34.8848193,
};

test("asks Geoapify for cities only and answers in the client's shape", async () => {
  const sent = [];
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async (url, options) => {
      sent.push({ url, params: options.params });
      return geoapifyRecife;
    },
  });
  const { status, body } = await call(handler, { q: "  Recife " });
  assert.equal(status, 200);
  assert.deepEqual(body, [{ id: "abc123", ...recife }]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /api\.geoapify\.com/);
  assert.equal(sent[0].params.type, "city");
  assert.equal(sent[0].params.text, "Recife");
  assert.equal(sent[0].params.apiKey, "key");
});

test("names a village by itself, not by the municipality above it", async () => {
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async () => ({
      results: [
        {
          place_id: "v1",
          name: "Recife de João André",
          city: "Cafarnaum",
          state: "Bahia",
          country: "Brazil",
          country_code: "br",
          lat: -11.8454717,
          lon: -41.5173869,
        },
      ],
    }),
  });
  const { body } = await call(handler, { q: "Recife de" });
  assert.equal(body[0].city, "Recife de João André");
});

test("caches by the normalized query", async () => {
  let calls = 0;
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async () => {
      calls++;
      return geoapifyRecife;
    },
  });
  await call(handler, { q: "Recife" });
  await call(handler, { q: "recife  " });
  assert.equal(calls, 1);
});

test("falls back to Photon when Geoapify fails", async () => {
  const urls = [];
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async (url) => {
      urls.push(url);
      if (url.includes("geoapify")) throw Object.assign(new Error("429"), { status: 429 });
      return photonRecife;
    },
  });
  const { status, body } = await call(handler, { q: "Recife" });
  assert.equal(status, 200);
  assert.deepEqual(body, [{ id: "R303585", ...recife }]);
  assert.equal(urls.length, 2);
  assert.match(urls[1], /photon\.komoot\.io/);
});

test("goes straight to Photon without a key", async () => {
  const urls = [];
  const handler = createCitySearchHandler({
    apiKey: () => undefined,
    fetchJson: async (url) => {
      urls.push(url);
      return photonRecife;
    },
  });
  assert.equal((await call(handler, { q: "Recife" })).body.length, 1);
  assert.deepEqual(urls, ["https://photon.komoot.io/api/"]);
});

test("does not keep an empty list, so the next search asks again", async () => {
  let calls = 0;
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async () => {
      calls++;
      return { results: [] };
    },
  });
  assert.deepEqual((await call(handler, { q: "Zzqx" })).body, []);
  await call(handler, { q: "Zzqx" });
  assert.equal(calls, 2);
});

test("rejects a too short or too long query without calling anyone", async () => {
  let called = false;
  const handler = createCitySearchHandler({
    apiKey: () => "key",
    fetchJson: async () => {
      called = true;
    },
  });
  assert.equal((await call(handler, { q: "R" })).status, 400);
  assert.equal((await call(handler, {})).status, 400);
  assert.equal((await call(handler, { q: "x".repeat(101) })).status, 400);
  assert.equal(called, false);
});

test("answers 502 with why each source failed, never the key", async () => {
  const handler = createCitySearchHandler({
    apiKey: () => "secret-key",
    fetchJson: async (url) => {
      if (url.includes("geoapify")) throw Object.assign(new Error("401"), { status: 401 });
      throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    },
  });
  const { status, body } = await call(handler, { q: "Recife" });
  assert.equal(status, 502);
  assert.deepEqual(body.reasons, { geoapify: "401", photon: "timeout" });
  assert.doesNotMatch(JSON.stringify(body), /secret-key/);
});

test("says when the key is missing", async () => {
  const handler = createCitySearchHandler({
    apiKey: () => "",
    fetchJson: async () => {
      throw Object.assign(new Error("403"), { status: 403 });
    },
  });
  const { body } = await call(handler, { q: "Recife" });
  assert.deepEqual(body.reasons, { geoapify: "no key", photon: "403" });
});
