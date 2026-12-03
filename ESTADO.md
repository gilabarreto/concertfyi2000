# Estado — 2026-12-03

Último commit relevante: `0841b43` (organização pelo graphify; grafo em `graphify-out/`, fora do git). Auditoria de artistas: `scripts/artist-audit.mjs`, weekly.
Backlog completo em SUGESTOES_ATUALIZADO.md — só consultar quando o dono pedir.

## Agora

- Mensagens de campos sem informação padronizadas como “Not available” (EN) / equivalentes traduzidos; estados de listas vazias preservados.
- Branch `main`; padronização de mensagens está local, sem validação ou publicação. "Posso fazer sozinho" do SUGESTOES concluído em 2026-11-27/28
  (cache setlist.fm, carrossel, fallbacks, CI em PR, Core Web Vitals, CLS da Home — hashes no SUGESTOES).
- Esperando o dono: riscos aceitos/descartados (resposta 1–7), tag Amazon, Sentry/Analytics, ESLint no server, festas na venue, diferencial, leitor de tela.
- Testar no aparelho: share no iPhone, skeletons em rede lenta, Top tracks sem Spotify na TM, bio/letra/capa.
- Primeira rodada do job Core Web Vitals: disparar à mão em Actions → Weekly checks e conferir.

## Falta para terminar

- Lojas de discos em produção desde 2026-12-01 (Calgary: 6); "Music Centre" sai pelo nome (`b7406bf`).
- Novos itens no SUGESTOES (2026-11-29): área do usuário (login Google: dono cria OAuth client),
  Discogs só com lista de contas à mão, Instagram (dono cria app na Meta).
- Overture `2026-10-21.0` → `2026-11-18.0` carregando pela Action (fim ~2026-12-01). Conferir ~338.655
  venues no D1 depois. Próximas atualizações já usam `plan()` (`8915fc5`).
- Backup no repo privado `concertfyi-data`: `artists.csv` completo ~2026-12-08 (conferir ~3.188 com mbid).

## Avisos

- Desejos só com fonte externa (pôster, horários, estatísticas, duração do show): bloco no topo do SUGESTOES.
- setlist.js, wikipedia.js e musicbrainzClient.js mandam o e-mail do dono no User-Agent; o plugin de
  privacidade barra comandos de shell que tocam neles — editar com Edit. Trocar por contato genérico: dono decide.
- Comandos que alteram produção ou publicam (`d1 execute --remote`, `gh release create`): o dono roda.
- O backup importa `server/overture.js`, `routes/venueInfo.js` e `venueSite.js`: mudar assinatura quebra lá.
