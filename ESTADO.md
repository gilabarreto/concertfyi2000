# Estado — 2026-12-09

Último commit relevante: `0841b43` (organização pelo graphify; grafo em `graphify-out/`, fora do git). Auditoria de artistas: `scripts/artist-audit.mjs`, weekly. Backlog completo em SUGESTOES_ATUALIZADO.md — só consultar quando o dono pedir.

## Agora

- Weekly checks (2026-12-09): branch `fix/weekly-checks` com `ecac920` (audit instala deps) e `f25e409` (CVEs dev);
  push em main não autorizado na sessão — dono faz merge. react-router 6 tem 2 CVEs novas: decidir migração p/ v7 (teto 270 kB estoura em +18 kB) ou exceção. Ver SUGESTOES.
- Busca de cidade pelo Worker (`c5036fa`, `b581e08`, `7b66d10`): `/api/city-search`, Geoapify com secret de runtime
  `GEOAPIFY_API_KEY` no concertfyi-api (não em Build), cache no D1; 502 traz `reasons` por fonte. Funcionando em 2026-12-08.
  Photon de reserva dá timeout saindo da Cloudflare — dono decide se tira. "Searching…" ainda sem t(). Pushes com
  --no-verify autorizados pelo dono (gitleaks indisponível na sessão remota; CI passou).
- "Posso fazer sozinho" do SUGESTOES concluído em 2026-11-27/28 (hashes no SUGESTOES).
- Esperando o dono: riscos aceitos/descartados (resposta 1–7), tag Amazon, Sentry/Analytics, ESLint no server, festas na venue, diferencial, leitor de tela.
- Testar no aparelho: share no iPhone, skeletons em rede lenta, Top tracks sem Spotify na TM, bio/letra/capa;
  job Core Web Vitals: disparar à mão em Actions → Weekly checks e conferir.

## Falta para terminar

- Lojas de discos em produção desde 2026-12-01 (Calgary: 6); "Music Centre" sai pelo nome (`b7406bf`).
- Novos itens no SUGESTOES (2026-11-29): área do usuário (login Google: dono cria OAuth client),
  Discogs só com lista de contas à mão, Instagram (dono cria app na Meta).
- Overture `2026-11-18.0` carregado pela Action (fim ~2026-12-01): conferir ~338.655 venues no D1. Próximas usam `plan()`.
- Backup no repo privado `concertfyi-data`: `artists.csv` completo ~2026-12-08 (conferir ~3.188 com mbid).

## Avisos

- Desejos só com fonte externa (pôster, horários, estatísticas, duração do show): bloco no topo do SUGESTOES.
- setlist.js, wikipedia.js e musicbrainzClient.js mandam o e-mail do dono no User-Agent; o plugin de
  privacidade barra comandos de shell que tocam neles — editar com Edit. Trocar por contato genérico: dono decide.
- Comandos que alteram produção ou publicam (`d1 execute --remote`, `gh release create`): o dono roda.
- O backup importa `server/overture.js`, `routes/venueInfo.js` e `venueSite.js`: mudar assinatura quebra lá.
