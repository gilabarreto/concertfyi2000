const { recordShops } = require("../overture");

// Lojas de discos perto da cidade da Home: Overture Maps do D1, nenhuma API de fora.
async function recordShopsHandler(req, res) {
  const lat = Number(req.query.lat);
  const long = Number(req.query.long);
  if (
    req.query.lat == null ||
    req.query.long == null ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(long) ||
    Math.abs(long) > 180
  )
    return res.status(400).json({ error: "Missing or invalid coordinates" });
  try {
    const shops = await recordShops(req.app?.locals?.db, { lat, long });
    res.set("Cache-Control", "public, max-age=86400");
    return res.json({ shops: shops.slice(0, 12) });
  } catch {
    return res.status(502).json({ error: "Record shops unavailable" });
  }
}

module.exports = recordShopsHandler;
