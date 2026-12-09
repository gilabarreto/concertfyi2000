const { request } = require("../http");

// Reject disambiguation pages and non-musical namesakes (e.g. Phoenix the city). The short
// description often names only the main job ("American actress" for Hilary Duff), so the
// first sentence of the article counts too, for the performer words.
const PERFORMER =
  "band|singer|musician|rapper|songwriter|guitarist|bassist|drummer|pianist|violinist|cellist|saxophonist|vocalist|DJ|disc jockey|composer|record producer|conductor";
const MUSIC_DESCRIPTION = new RegExp(
  `\\b(${PERFORMER}|musical|music duo|music group|a ?cappella group|duo|trio|quartet|ensemble|orchestra|choir|(rock|pop|hip[- ]hop|rap|punk|metal|indie|folk|jazz|country|electronic|r&b|soul|reggae|emo) (group|collective|act))\\b`,
  "i",
);
const MUSIC_SENTENCE = new RegExp(`\\b(${PERFORMER})\\b`, "i");
const isMusic = (data) =>
  MUSIC_DESCRIPTION.test(data?.description || "") ||
  MUSIC_SENTENCE.test((data?.extract || "").split(". ")[0]);

function createWikipediaHandler({ fetchJson = request } = {}) {
  return async (req, res) => {
    const artist = req.query.artist;
    if (typeof artist !== "string" || !artist.trim() || artist.length > 200) {
      return res.status(400).json({ error: "Missing or invalid artist" });
    }
    const name = artist.trim();
    // A Ticketmaster grita nomes ("MISSIO", "ILUKA") e o título da Wikipedia diferencia caixa
    // depois da primeira letra. Nome todo em maiúsculas: depois do original, em Title Case.
    // Fica nessa ordem para "KISS" e "ABBA", que são títulos em maiúsculas.
    const names =
      /\p{Lu}/u.test(name) && name === name.toUpperCase()
        ? [name, name.toLowerCase().replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())]
        : [name];
    const titles = names.flatMap((n) =>
      ["", " (band)", " (musician)", " (singer)", " (rapper)"].map((suffix) => n + suffix),
    );
    try {
      for (const candidate of titles) {
        const title = candidate.replace(/ /g, "_");
        let data;
        try {
          data = await fetchJson(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
            {
              headers: {
                "User-Agent": "ConcertFYI/1.0 (https://concertfyi.com; gilabarreto@gmail.com)",
              },
              signal: AbortSignal.timeout(5000),
            },
          );
        } catch (error) {
          if (error.status === 404) continue;
          throw error;
        }
        if (data?.type === "disambiguation" || !isMusic(data) || !data?.extract) continue;
        const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent((data.title || name).replace(/ /g, "_"))}`;
        res.set("Cache-Control", "public, max-age=86400");
        return res.json({
          title: data.title,
          description: data.description,
          extract: data.extract,
          imageUrl: /^https:\/\/upload\.wikimedia\.org\//.test(
            data.originalimage?.source || data.thumbnail?.source || "",
          )
            ? data.originalimage?.source || data.thumbnail?.source
            : "",
          pageUrl,
        });
      }
      res.set("Cache-Control", "public, max-age=3600");
      return res.json({ extract: "", pageUrl: "" });
    } catch (error) {
      return res.status(error.status === 429 ? 429 : 502).json({ error: "Wikipedia fetch failed" });
    }
  };
}

module.exports = createWikipediaHandler();
module.exports.createWikipediaHandler = createWikipediaHandler;
