const express = require("express");
const cors = require("cors");
const { rateLimit } = require("./rateLimit");
const { requestLog } = require("./requestLog");
require("dotenv").config();

const app = express();

const allowedOrigins = [
  "https://gilabarreto.github.io",
  "https://concertfyi.com",
  "http://localhost:3000",
];

// Não anuncia o framework para quem só quer saber o que é vulnerável aqui dentro.
app.disable("x-powered-by");

// Antes do rate limit, para o 429 aparecer no log como qualquer outra resposta.
app.use(requestLog());

app.use(express.json());

// Toda resposta daqui é JSON. O nosniff impede que o navegador resolva tratar uma
// delas como HTML e execute o que veio de terceiro dentro do nosso domínio.
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  next();
});

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

// CORS decide o que o navegador deixa o JS ler; curl ignora e a rota roda igual.
// Uma busca no YouTube custa 100 de uma cota diária de 10.000, então 100 chamadas
// num laço apagam letra e vídeo para os usuários reais até a virada do dia.
// 60/min é folgado para uso de verdade (uma sessão ativa faz ~15) e fecha o laço.
//
// CLIENT_IP_HEADER só existe no wrangler.toml: no Cloudflare o IP real vem nesse
// header, que o Cloudflare sobrescreve. No dev local fica vazio de propósito — sem
// proxy na frente, o header viria de quem chama e bastaria inventar um a cada chamada.
const ipHeader = process.env.CLIENT_IP_HEADER;
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    max: 60,
    keyOf: (req) => (ipHeader && req.get(ipHeader)) || req.ip,
  }),
);

app.use("/share", require("./routes/share"));

app.use("/api/ticketmaster", require("./routes/ticketmaster"));
app.use("/api/setlist", require("./routes/setlist"));
app.use("/api/spotify", require("./routes/spotify"));
app.get("/api/lyrics", require("./routes/lyrics"));
app.get("/api/youtube", require("./routes/youtube"));
app.get("/api/wikipedia", require("./routes/wikipedia"));
app.get("/api/venue-info", require("./routes/venueInfo"));
app.get("/api/venue-lookup/:venueId", require("./routes/venueLookup"));
app.get("/api/venue-services", require("./routes/venueServices").services);
app.get("/api/venue-photos", require("./routes/venueServices").photos);
app.get("/api/audiodb/artist-images", require("./routes/audiodb"));
app.get("/api/albums", require("./routes/albums"));
app.get("/api/artist-spotify", require("./routes/artistSpotify"));
app.get("/api/reverse-geocode", require("./routes/reverseGeocode"));
app.get("/api/city-search", require("./routes/citySearch"));
app.get("/api/record-shops", require("./routes/recordShops"));
app.get("/api/record-shop-about", require("./routes/recordShops").about);

module.exports = app;
