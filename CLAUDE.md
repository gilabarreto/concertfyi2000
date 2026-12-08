CLAUDE.md — Guia do repositório
Estado atual em ESTADO.md. Ao fim de cada sessão que mudou algo, reescrever ESTADO.md (máx. 30 linhas), commitar e dar push.
Comandos
Dois projetos npm independentes, sem workspace raiz. Sempre cd client ou cd server primeiro.

bash
# client (Vite dev em :3000, proxy /api → localhost:4000 — rode o server também)
cd client && npm run dev
cd client && npm run build       # vite build (+ dist/_headers com CSP e cache)

# server (Express em :4000)
cd server && npm run dev         # nodemon
cd server && npm start

# testes — node:test, sem framework nem config, da raiz do repo
node --test                      # todos os *.test.js/.mjs (22 arquivos), ~1.5s
node --test server/http.test.js  # um arquivo só

# portão de qualidade — package.json da raiz é só scripts, NÃO é workspace
npm run check                    # gitleaks (staged) + prettier/lint de client e server + testes, ~5s
npm run check:full               # check + build do client, ~5s
# o mesmo check roda sozinho antes de todo push: git config core.hooksPath .githooks (uma vez por clone)
Ler CONSTRAINTS.md antes de mexer no código e fazer a mudança passar nele. Nunca enfraquecer limite, deletar teste ou adicionar supressão para a mudança passar — se um limite está errado, mudar em commit próprio com o motivo.

Deploy é automático dos dois lados pelo Workers Builds da Cloudflare, que observa main: o site (concertfyi.com, Worker `concertfyi-web`, Root directory `client`, config em client/wrangler.toml; as VITE_* ficam em Settings → Build) e a API (api.concertfyi.com, Root directory `server`, config em server/wrangler.toml). O deploy.yml só roda as verificações e não barra o deploy — quem barra antes é o hook de pre-push. Secrets da API ficam no Worker (`npx wrangler secret put NOME` em server/); localmente o `npm run dev` lê server/.env e o `wrangler dev` lê server/.dev.vars.

.history/ é um dump de histórico local do VS Code (gitignored, milhares de cópias .jsx com timestamp). Excluir de toda busca — hits de grep/find ali são duplicatas velhas, nunca o arquivo vivo.

Arquitetura
Client (Cloudflare Workers static assets, concertfyi.com) → proxy Express (Cloudflare Workers, api.concertfyi.com) → APIs de terceiros. O servidor existe para manter as chaves de API fora do browser. Estado só de cache: KV (id de vídeo do YouTube) e D1 (dados de venue, server/store.js; tabela `venues` do Overture Maps, carregada por scripts/overture-venues.py). Fora isso toda rota é repasse fino.

As duas fontes de dados e como se juntam
O app inteiro é um join entre duas APIs que não compartilham ids:

Setlist.fm — shows passados e suas músicas. Shows com chave concert.id, artista por artist.mbid (id MusicBrainz, que é o :artistId nas URLs). Datas em DD-MM-YYYY.

Ticketmaster — eventos futuros e imagens de artista. Eventos com id próprio, datas em dates.start.localDate (YYYY-MM-DD).

São casados por selectors.js:isArtist — pelo mbid quando a Ticketmaster o traz em externalLinks.musicbrainz (a maioria dos artistas grandes), senão pelo nome exato. Todo ponto que casa artista entre as duas fontes passa por ali. Sem mbid, o nome continua sendo a costura frágil do app, e é por isso que useArtistData busca os dois em paralelo e engole a falha de qualquer um em vez de quebrar a página.

Como os dois formatos de data diferem, os dois construtores de lista parseiam para um dateObj antes de ordenar (selectors.js:getPastConcertsByArtist para passado, getUpcomingConcertsByArtist para futuro).

Sempre construir um Date a partir das partes, nunca de uma string de data. new Date("2026-09-16") é meia-noite UTC pela especificação, ou seja, a noite anterior em qualquer offset negativo — isso foi ao ar como bug em que o show de amanhã aparecia entre os passados nas últimas três horas de todo dia. selectors.js:parseSetlistDate é o único parser do DD-MM-YYYY do setlist.fm; chamar ela em vez de partir a string de novo. Testes que tocam datas setam process.env.TZ antes do primeiro Date, porque o CI roda em UTC onde toda essa classe de bug é invisível.

Estado: context para a sessão, React Query para fetch
AppContext (alimentado por useAppState) guarda os payloads atuais de setlist + ticketmaster para navegar entre shows não refazer fetch, mais selectedLocation persistido em localStorage. React Query é dono de tudo que é rede; todos os hooks vivem em client/src/api/queries.js e todas as chamadas axios em api.js. Nada mais no app deve chamar a rede direto.

Idiomas (EN/PT/ES/FR): todo texto de interface passa por `t("texto em inglês")` de client/src/i18n.js; o inglês é a própria chave e o fallback. Texto novo precisa de entrada em client/src/locales/{pt,es,fr}.json, ou client/src/i18n.test.mjs falha. A chave tem que ser literal: `cond ? t("a") : t("b")`, nunca `t(cond ? "a" : "b")`, que o teste não enxerga. Conteúdo das APIs (bio, setlist, reviews) e os títulos/descrições de SEO ficam como vêm.

queryClient.js compartilha só um orçamento de retry (retry: 1); cada query em queries.js define seu próprio staleTime/gcTime, notadamente o preset songCache para lyrics/YouTube/Spotify (dados imutáveis, APIs com cota, retry: false).

ArtistPage.jsx trata o cold-start: link compartilhado ou refresh chega com context vazio, então busca o show pelo id da URL e depois backfilla o setlist completo do artista + dados do Ticketmaster.

Layout da página de artista
ArtistPage.jsx compõe os cards; tudo sob components/ArtistPage/ é um card. ConcertList.jsx é o shell de lista compartilhado — PastConcerts e UpcomingConcerts renderizam por ele com callbacks locationOf / linkOf / expand em vez de marcação própria. UpcomingConcerts fornece uma linha expandida de três painéis: TicketOptions, HotelOptions, ConcertReminder. Os dois primeiros renderizam por VendorTiles.jsx, então mudanças de tamanho/alinhamento de tile pertencem lá, uma vez.

Superfícies de monetização (vendedores de ingresso, hotéis) são alvos de link de afiliado. Os comentários dizendo por que um vendedor foi mantido ou removido são load-bearing — ler antes de adicionar ou remover um. A Ticketmaster publica priceRanges só para uma fatia do inventário, então todo tile cai para "Check price".

Rotas do servidor
server/http.js é o wrapper de fetch compartilhado; toda rota o usa e reporta erro como { status, data }. Rotas: ticketmaster (suggest pagina até 5 páginas / 100 eventos, /events faz a busca geográfica, /venue-events acha o venue por nome perto da coordenada), setlist, spotify (troca de token — o client nunca vê o segredo), lyrics (lrclib.net, sem chave), youtube, wikipedia, albums, audiodb, share (prévia Open Graph), venue-info (Wikipedia/Wikidata), venue-lookup (venue da Ticketmaster → setlist.fm), venue-services e venue-photos (OpenStreetMap via Nominatim + Overture Maps do D1 ao abrir, e o About lido do site da própria venue quando nenhum dos dois tem — server/venueSite.js, robots.txt respeitado; Google Places só no clique), reverse-geocode (cidade do visitante pelo Nominatim, cacheada no D1), city-search (autocomplete do LocationSelector: Geoapify, Photon de reserva, cacheado no D1).

Casamento de venue entre fontes: server/venueIdentity.js é o único lugar que decide se dois nomes são o mesmo lugar (palavras genéricas como bar/pub/stage não contam, exige proximidade e um candidato só). Ajuste de casamento entra ali, com teste, não espalhado nas rotas.

Backup privado (repo `concertfyi-data`, Action diária) importa daqui `server/overture.js` (overtureVenue), `server/routes/venueInfo.js` (createVenueInfoHandler) e `server/venueSite.js` (createSiteAbout). Mudar a assinatura deles quebra o backup em silêncio (os passos lá têm continue-on-error) — conferir lá.

Eventos sem artista (attractions vazio) não entram nas listas de shows: selectors.js:getUpcomingConcertsByCity filtra e getExploreEvents os junta no card Explore Events da Home. A Ticketmaster classifica festas como Music, então não há outro sinal confiável.

Env do server: TICKETMASTER_API_KEY, SETLISTFM_API_KEY, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, YOUTUBE_API_KEY, GOOGLE_PLACES_API_KEY, GEOAPIFY_API_KEY (busca de cidade; sem ela cai no Photon); PORT só no dev local.
Env do client: VITE_API_BASE, VITE_GOOGLE_MAPS_KEY, VITE_FORMSPREE_ID, VITE_SPOTIFY_CLIENT_ID (em Settings → Build do Worker concertfyi-web).

Origens novas precisam entrar em allowedOrigins no server/index.js, ou o CORS bloqueia.

Fluxo da playlist do Spotify
Auth code flow num popup: Setlist.jsx guarda as músicas em localStorage, abre getSpotifyAuthUrl(), o popup cai em /callback (SpotifyCallback.jsx), troca o code pelo servidor e faz postMessage de SPOTIFY_AUTH_SUCCESS de volta para o opener, que então cria a playlist. O estado cruza a fronteira da janela por localStorage, não por props.

Qual processo governa o quê
Dois conjuntos de instruções estão ativos ao mesmo tempo e puxam em direções opostas: ponytail (parar no primeiro degrau que funciona, sem abstrações não pedidas) e os workflows do agent-skills (spec primeiro, TDD, uma régua de qualidade escrita). A divisão, acordada com o dono:

Planejamento, review, teste, constraints — os workflows do agent-skills lideram. É onde o projeto está genuinamente descoberto: o client não tem teste de componente.

Implementação — ponytail lidera. É um app de ~3.5k linhas com duas chamadas de API e sem banco; scaffolding para uma escala que ele não vai alcançar é o modo de falha que ele existe para prevenir.

Onde os dois colidem numa decisão concreta, dizer isso e deixar o dono escolher em vez de seguir um em silêncio. Uma spec ou um teste que o ponytail pularia não é desperdício aqui; uma interface com uma implementação só, sim.

Uma correção por commit, pushada conforme entra. Não há staging: um push em main faz o Workers Builds redeployar o site e o server do mesmo commit, então todo commit é release dos dois lados. Um lote de cinco mudanças que sobe junto não tem falha bissetável, e o dono não consegue testar uma sem levar as outras quatro. Então: um item, um commit, push, próximo. Quando o dono está no teclado ele testa cada uma antes da próxima; quando não está, é uma rodada autônoma e o resumo vem no fim — não é motivo para lote.

Mensagens de commit em inglês. Os docs do dono (SUGESTOES_ATUALIZADO.md, DOSSIE_TECNICO_ATUALIZADO.md, CONSTRAINTS.md) ficam em português, e a conversa também. Commits de 2026-09-15 estão em português; deixar, reescrever história por causa de idioma não vale o risco.

Fechar toda rodada de skill. Uma skill termina resolvendo o que achou. O que sobrar vai para SUGESTOES_ATUALIZADO.md com o motivo — resolvido (com hash do commit), esperando o dono, ou descartado. Um achado que não virou nem commit nem linha nesse arquivo foi perdido. Descartar um item é opinião, então marcar como tal; o dono pode vetar.

