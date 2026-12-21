# DBD Mapas

App web estático para um grupo de amigos dar calls de posição no Dead by Daylight com a grade do numpad (7 8 9 em cima, 1 2 3 embaixo). Interface e código em português do Brasil. Publicado no GitHub Pages.

## Comandos
- `npm test`: todos os testes (node:test, sem dependências)
- `npm start` / `npm run rede`: servidor estático local (`scripts/servir.js`)
- `npm run mapas`: preenche `public/maps/mapas.json` e `public/maps/privado/mapas.json` a partir das pastas e gera os espelhos `mapas.js`

## Estrutura
- `public/estado.js`: estado compartilhado da sala (`{ mapa, marcas, posicoes }`), operações (`aplicar`), `validar` e `apelido` (limpa o apelido). Sem giro.
- `public/catalogo.js`: lê e valida os índices (inclui `marcos`, `numeros`, `outrasAreas`), junta público + privado, reconhece mapa pelo nome do arquivo, acha o marco mais perto (`maisPerto`, `artigo`), formata o JSON e carrega no navegador (`fetch`, ou o espelho `mapas.js` em `file://`).
- `public/sala.js`: sala com PeerJS. Núcleo do dono puro (`criarDono`, `lerOp`, `lerDoDono`) e a ligação com o PeerJS (`abrir`).
- `public/imagens.js`: imagens importadas no IndexedDB do aparelho.
- `public/app.js`: telas (escolher mapa, mapa, treino com 3 níveis e filtro), nomes no mapa, call com "perto da", Estou aqui, favoritos, Ver outra imagem, teclado, importação e sala.
- `public/editor.html` + `editor.js`: editor de shack e main; exporta o índice em JSON.
- `public/vendor/peerjs-1.5.5.min.js`: PeerJS fixo, sem alterações (o hash é conferido nos testes).
- `public/maps/`: `mapas.json` (catálogo público) + `mapas.js` (espelho gerado). `desenhos/*.webp`: desenhos próprios, publicados. `desenhos/dados.json`, `desenhos/centros.json` e `privado/` ficam fora do git e do site.
- Campos de um mapa: `id nome reino versao autor link arquivo area proporcao numerosNaImagem marcos numeros centros giroBase emRevisao outrasAreas shack main semGrade` (+ desconhecidos, mantidos).
- `scripts/mapas.js`, `scripts/servir.js`, `.github/workflows/pages.yml`, `test/`.

## Regras
- **Números são da área jogável.** `area` (0–1) recorta a imagem; grade, cliques, numpad, marcas, shack/main e treino usam posição relativa à área, sempre na imagem **sem giro** (marcas antigas da sala não mudam de lugar).
- **Regra do grupo: shack na linha de cima (7, 8 ou 9).** `giroBase` (0/90/180/270, sentido do relógio) gira o mapa para todos; o numpad vale nessa orientação: use `numeroDe(m, p)` / `Estado.numeroEm(x, y, base)` e `Estado.centroDe(n, base)`, nunca `numeroEm(x, y)` sem a base. Regra em `Catalogo.regraGiroBase` (todas as shacks em cima; empate: a mais perto do topo; shack no 5 = 0; sem shack, a main), aplicada pelo `npm run mapas`, que troca as chaves de `numeros`/`centros` com `mudarGiroBase` (mesmos pontos) e copia o `giroBase` para o privado. Há teste: 32 em cima, 5 no meio (Wreckers' Yard, Rotten Fields, Dead Sands, Dead Dawg Saloon, Groaning Storehouse), 2 sem shack. Tela: "Shack em cima" / "Shack no meio" (`ondeShack`). "Girar 90°" é só da pessoa e soma ao `giroBase` (`giroNaTela`).
- O desenho público é a imagem padrão, mesmo quando existe a privada (que fica em "Ver outra imagem"; em memória, `m.outras`). Sem desenho, o mapa público leva `area` e `proporcao` da privada; com desenho, elas vão para `outrasAreas`. O `id` é igual nos dois índices (há teste). Imagem importada só usa uma área conhecida se a proporção bater (±2%); senão o app pede para ajustar.
- `marcos` e `numeros` são relativos à área. Marco `incerto` mostra "?" e fica fora do treino e do "perto da". As chaves de `numeros` e `centros` já são o número com o giroBase. `numeros[n] === null` põe o rótulo em `centros[n]`; se os dois são null, o número some. Nomes e números desviram com o giro (sempre na horizontal). A legenda M/S só aparece em imagem privada.
- Numpad marca em `centros[n]` (null = "Esse número não existe neste mapa") e espalha marcas repetidas sem sair do número nem da parte jogável. A parte jogável vem do próprio desenho no navegador (`carregarMascara`: fundo com cor < 24 ligado à borda); sem máscara (disco, mapa sem desenho) tudo conta como jogável. Toque fora não marca. Treino nunca usa mapa `emRevisao`, ponto fora da parte jogável ou número com centro null.
- "Estou aqui": o "quem" de cada posição é dado pelo dono da sala (`dono`, `p<n>`, ou `eu` sem sala), nunca pelo convidado. Apelido passa por `Estado.apelido` e só entra no DOM como texto.
- `lerIndice`, `formatarIndice`, `juntar` e `npm run mapas` mantêm campos desconhecidos (há teste). O script salva `mapas.json.bak` antes de gravar; `*.bak` fica no `.gitignore` e o workflow apaga antes de publicar.
- `public/maps/privado/indice-correto.json` é o backup do usuário: nunca altere.
- Catálogo público: 46 mapas, nomes em inglês, `versao` só para variantes atuais do jogo (Badham Preschool é um mapa só).
- O site é estático em `https://USUARIO.github.io/REPO/`: só caminhos relativos. `public/index.html` deve abrir do disco (sem a sala).
- **Imagens sem autorização** ficam em `public/maps/privado/` (no `.gitignore`). O índice público nunca cita `privado`. No índice privado, `arquivo` começa com `privado/` (relativo a `public/maps`). O usuário edita esse índice à mão: antes de rodar algo que grave nele, teste numa cópia (`node scripts/mapas.js --pasta <cópia>`).
- Depois de editar um `mapas.json`, rode `npm run mapas` para atualizar o espelho `mapas.js` (há teste).
- Dados de outras pessoas (sala, arquivos importados, índices) não são confiáveis: valide com `Estado.validar`, `Sala.lerOp`/`lerDoDono` e `Catalogo.lerIndice`. Nunca use `innerHTML` e parecidos em `public/` (há teste); crie elementos pelo DOM.
- O dono da sala é a única fonte do estado: convidados mandam `{ tipo: 'op', op }` e só aplicam o que o dono manda.
- Visual original (CSS/SVG próprios). Não usar logo, ícones, fontes, artes ou capturas do jogo. A névoa fica atrás do conteúdo e para com `prefers-reduced-motion`. Rodapé: "Projeto de fã, sem vínculo com a Behaviour Interactive".
- Não inventar layout nem posição de construção de mapas reais; não baixar imagens de mapas.
- Não ler memória, tela ou arquivos do jogo, nem criar overlay: a marcação é manual.
