const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createWikipediaHandler } = require("./wikipedia");

async function call(fetchJson, artist) {
  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    set() {
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await createWikipediaHandler({ fetchJson })({ query: { artist } }, res);
  return res;
}

test("Wikipedia summary exposes plain biography and canonical source link", async () => {
  const res = await call(async (url) => {
    assert.ok(url.endsWith("/Foo_Fighters"));
    return {
      title: "Foo Fighters",
      description: "American rock band",
      extract: "Biography.",
      extract_html: "<script>bad</script>",
    };
  }, "Foo Fighters");
  assert.deepEqual(res.body, {
    title: "Foo Fighters",
    description: "American rock band",
    extract: "Biography.",
    imageUrl: "",
    pageUrl: "https://en.wikipedia.org/wiki/Foo_Fighters",
  });
});

test("non-musical namesake is skipped in favor of band article", async () => {
  const urls = [];
  const res = await call(async (url) => {
    urls.push(url);
    return urls.length === 1
      ? { title: "Phoenix", description: "Mythical bird", extract: "Wrong subject" }
      : {
          title: "Phoenix (band)",
          description: "French indie pop band",
          extract: "Correct artist",
        };
  }, "Phoenix");
  assert.equal(urls.length, 2);
  assert.equal(res.body.extract, "Correct artist");
});

test("Air Supply biography accepts Wikipedia's soft rock group description", async () => {
  let calls = 0;
  const res = await call(async (url) => {
    calls++;
    assert.ok(url.endsWith("/Air_Supply"));
    return {
      title: "Air Supply",
      description: "Australian-English soft rock group",
      extract: "Air Supply are a soft rock duo formed in Melbourne.",
    };
  }, "Air Supply");
  assert.equal(calls, 1);
  assert.equal(res.body.title, "Air Supply");
  assert.ok(res.body.extract);
});

test("a musician whose short description names another job passes by the first sentence", async () => {
  const res = await call(
    async () => ({
      title: "Hilary Duff",
      description: "American actress (born 1987)",
      extract: "Hilary Erhardt Duff is an American actress and singer. She rose to fame...",
    }),
    "Hilary Duff",
  );
  assert.equal(res.body.title, "Hilary Duff");
  const guitarist = await call(
    async () => ({ title: "Dweezil Zappa", description: "American rock guitarist", extract: "x" }),
    "Dweezil Zappa",
  );
  assert.equal(guitarist.body.title, "Dweezil Zappa");
  const group = await call(
    async () => ({ title: "The Pharcyde", description: "American hip-hop group", extract: "x" }),
    "The Pharcyde",
  );
  assert.equal(group.body.title, "The Pharcyde");
});

test("a non-musical group description does not pass the artist filter", async () => {
  const res = await call(
    async () => ({
      title: "Example",
      description: "Group of islands",
      extract: "Not a musical artist.",
    }),
    "Example",
  );
  assert.equal(res.body.extract, "");
});

test("disambiguation and missing pages produce an explicit empty biography", async () => {
  let count = 0;
  const res = await call(async () => {
    if (++count === 1) return { type: "disambiguation", description: "band", extract: "Ambiguous" };
    throw { status: 404 };
  }, "Unknown");
  assert.equal(res.code, 200);
  assert.equal(res.body.extract, "");
});

test("upstream failure is not presented as absent biography", async () => {
  const res = await call(async () => {
    throw { status: 503 };
  }, "Coldplay");
  assert.equal(res.code, 502);
});

test("invalid artist values never call Wikipedia", async () => {
  for (const artist of [undefined, " ", ["Coldplay"], "x".repeat(201)]) {
    const res = await call(async () => assert.fail("Unexpected request"), artist);
    assert.equal(res.code, 400);
  }
});

test("an a cappella group passes the artist filter", async () => {
  const res = await call(
    async () => ({
      title: "Pentatonix",
      description: "American a cappella group",
      extract: "Pentatonix is an American acappella group from Arlington, Texas.",
    }),
    "Pentatonix",
  );
  assert.equal(res.body.title, "Pentatonix");
});

// Títulos da Wikipedia diferenciam caixa depois da primeira letra: "MISSIO_(band)" não existe.
test("an all-caps name falls back to title case", async () => {
  const urls = [];
  const res = await call(async (url) => {
    urls.push(url.split("/").pop());
    if (url.endsWith("/Missio_(band)"))
      return {
        title: "Missio (duo)",
        description: "American music duo",
        extract: "Missio is a duo.",
      };
    throw { status: 404 };
  }, "MISSIO");
  assert.equal(res.body.title, "Missio (duo)");
  assert.equal(urls[0], "MISSIO");
  assert.ok(urls.includes("Missio"));
});

test("a mixed-case name is not retried in another case", async () => {
  let calls = 0;
  await call(async () => {
    calls++;
    throw { status: 404 };
  }, "Foo Fighters");
  assert.equal(calls, 5);
});
