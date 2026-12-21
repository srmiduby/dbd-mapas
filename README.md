# DBD Mapas

Grade de 1 a 9 no padrão do numpad (7 8 9 em cima, 1 2 3 embaixo) sobre os mapas de Dead by Daylight, para um grupo de amigos dar calls de posição. Tem sala para marcar junto e um modo treino.

Projeto de fã, sem vínculo com a Behaviour Interactive. O app não lê nada do jogo e não é overlay: tudo é marcado à mão.

## Usar
- **Pela internet:** abra o endereço do GitHub Pages (`https://USUARIO.github.io/REPO/`).
- **Do disco:** abra `public/index.html` com dois cliques. Funciona tudo, menos a sala.
- **Localmente com sala:** `npm start` e abra http://localhost:3000. `npm run rede` também mostra um endereço para abrir no celular na mesma rede Wi-Fi. Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

## Como funciona
1. O app abre pedindo o mapa: cartões com miniatura, agrupados por reino, com busca e os recentes no topo. A estrela (☆) ao lado do nome do mapa marca favorito.
2. A imagem aparece com a grade 1 a 9 sobre a **área jogável** do mapa (a parte de fora fica cortada). **Os números são dessa área:** cada lugar tem o mesmo número para todos, seja qual for a imagem.
3. **Regra do grupo: a shack fica sempre na linha de cima (7, 8 ou 9).** Cada mapa abre girado pelo `giroBase` dele (0, 90, 180 ou 270 graus), para todos da sala. A grade, os números, as calls, o "perto da" e o treino valem nessa orientação. Embaixo do nome aparece **Shack em cima**. Nos 5 mapas em que a shack fica no 5 (Wreckers' Yard, Rotten Fields, Dead Sands, Dead Dawg Saloon e Groaning Storehouse), o 5 é o mesmo em qualquer giro: o mapa fica sem giro e aparece **Shack no meio**. Nos mapas sem shack (Lampkin Lane, Nostromo Wreckage), a main vai para a linha de cima, sem etiqueta.
4. A imagem padrão são os **desenhos próprios** do projeto (39 mapas, em `public/maps/desenhos`). Quem tem outra imagem do mapa (pasta privada ou importada) troca em **Ver outra imagem**; a escolha fica guardada por mapa.
5. Os nomes (MAIN, SHACK, JARDIM…) ficam escritos por cima do mapa, sempre na horizontal, mesmo com a tela girada. Nome com "?" é posição incerta. **Esconder os nomes no mapa** tira todos.
6. Cada número fica no ponto do desenho onde há área jogável. Se o rótulo não coube no desenho, ele fica no centro do número; número que não existe no mapa não aparece.
7. O **numpad** marca no centro de cada número (`centros` no índice). Mais de uma marca no mesmo número se espalha em volta, sem sair do número nem da parte jogável. Se o número não existe naquele mapa, nada é marcado e aparece "Esse número não existe neste mapa".
8. Um toque no fundo escuro, fora do mapa, não marca nada (nem "Estou aqui"). Isso vale nos desenhos: o app lê o fundo escuro do próprio desenho. Aberto do disco o navegador não deixa ler a imagem, e aí todo toque vale.
9. Mapas com `emRevisao` mostram "Mapa em revisão: as posições podem estar desatualizadas" e ficam fora do treino.
10. **Girar 90°** muda só a sua tela, por cima do `giroBase`. A grade, os números e as marcas giram junto com o mapa (os nomes continuam na horizontal), e a shack continua em 7, 8 ou 9. O numpad marca pelo número do mapa, mesmo com a tela girada.
11. Embaixo do mapa, a **call pronta** em letras grandes: "Gen 3, perto da SHACK". O "perto da" é o nome certo (sem "?") mais próximo, se não estiver longe.
12. Se uma imagem já tem números próprios (`numerosNaImagem`), a nossa grade fica bem mais forte e aparece "Ignore os números do desenho". Nas imagens privadas aparece a legenda **M** = main, **S** = shack.
12. Se preferir sem grade, marque "Esconder nossa grade neste mapa" (fica guardado por mapa).

### Estou aqui
Escreva seu apelido (até 12 letras) e toque em **Estou aqui** (tecla E), depois no mapa onde você está. Todos da sala veem seu apelido naquele ponto, e a call aparece pronta: "5, perto da MAIN". Cada pessoa tem um ponto só: tocar de novo move. Trocar de mapa limpa os pontos.

| Tecla | Faz |
|---|---|
| 1 a 9 (numpad ou fileira de cima) | Marca no quadrado (ou responde no treino) |
| G T H P K | Gen, totem, gancho, portão, killer |
| R | Gira a sua tela |
| Z | Desfaz a última marca |
| E | Estou aqui (depois toque no mapa) |

As teclas só funcionam com a janela do app em foco. Durante a partida, use o celular ou alguém que não esteja jogando para marcar. Toque numa marca para apagar.

## Treino
- **Nível 1:** onde fica a main? E a shack? Toque no mapa (vale chegar perto).
- **Nível 2:** em que número fica a main ou a shack?
- **Nível 3:** aparece um ponto, e você diz o número. O ponto fica perto do centro do número e sempre na parte jogável; números que não existem no mapa nunca são sorteados.
- Mapas em revisão e marcos incertos (com "?") nunca entram nas perguntas. Nos níveis 1 e 2 os nomes ficam escondidos (seriam a resposta).
- **Treinar com:** todos os mapas, só os favoritos ou só um reino. Fica guardado.

## Sala
- **Criar sala** gera um link `?sala=CODIGO`. Quem abre o link entra. A sala mostra quantas pessoas estão nela.
- Quem cria é o **dono**: guarda o estado oficial (mapa escolhido, marcas e onde cada pessoa está), confere cada operação e manda para todos. O giro não é compartilhado.
- No "Estou aqui", o dono decide quem é quem pela conexão: ninguém consegue mover o ponto de outra pessoa. O apelido é limpo (só letras, números, espaço, `.`, `_` e `-`, até 12) e aparece só como texto. Quem sai da sala some do mapa.
- Se a conexão cair, o app reconecta sozinho. Se o dono recarregar a página, ele volta como dono com as marcas.
- Se o dono sair, todos são avisados. Qualquer um pode clicar em **Assumir a sala** para continuar com o último estado.
- Funciona com [PeerJS](https://peerjs.com) 1.5.5, salvo em `public/vendor`. O servidor público do PeerJS só apresenta os navegadores; o mapa e as marcas vão direto de um navegador para o outro.
- A sala não tem senha: quem tem o link entra e marca. Máximo de 12 pessoas.
- Imagens nunca passam pela sala: cada pessoa vê a própria imagem do mapa (desenho, pasta privada ou importada), e as marcas caem nos mesmos números.

## Imagens dos mapas
O catálogo (`public/maps/mapas.json`) lista 46 mapas com nome e reino (em inglês). 39 têm desenho próprio em `public/maps/desenhos/<id>.webp`; os outros 7 aparecem só com a grade. Um mapa com desenho:

```json
{"id":"lampkin-lane","nome":"Lampkin Lane","reino":"Haddonfield","versao":"","autor":"Desenho próprio. Posições baseadas nos mapas de Hens333, Lethia e diesermerlin","link":"https://hens333.com/callouts/","arquivo":"desenhos/lampkin-lane.webp","area":{"x":0.0466,"y":0.0404,"largura":0.9064,"altura":0.9191},"proporcao":0.8686,"numerosNaImagem":false,"marcos":[{"tipo":"main","nome":"MAIN (CASA)","x":0.4293,"y":0.2122,"incerto":false},{"tipo":"ponto","nome":"RUA","x":0.8,"y":0.4995,"incerto":false}],"numeros":{"1":{"x":0.2222,"y":0.7037},"2":{"x":0.3704,"y":0.7037},"3":{"x":0.7037,"y":0.7037},"4":{"x":0.037,"y":0.3704},"5":{"x":0.3704,"y":0.3704},"6":{"x":0.7037,"y":0.3704},"7":{"x":0.037,"y":0.037},"8":{"x":0.3704,"y":0.037},"9":{"x":0.7037,"y":0.037}},"centros":{"1":{"x":0.225,"y":0.8333},"2":{"x":0.5,"y":0.8333},"3":{"x":0.8333,"y":0.8333},"4":{"x":0.1667,"y":0.5},"5":{"x":0.5,"y":0.5},"6":{"x":0.8333,"y":0.5},"7":{"x":0.1667,"y":0.1667},"8":{"x":0.575,"y":0.1667},"9":{"x":0.775,"y":0.1667}},"giroBase":0,"emRevisao":false,"outrasAreas":[{"proporcao":0.9091,"area":{"x":0.109,"y":0.1341,"largura":0.7885,"altura":0.8368}}],"shack":null,"main":null,"semGrade":false}
```

- `arquivo` é sempre relativo a `public/maps`.
- `autor` e `link` são o crédito embaixo da imagem. Nos desenhos: "Desenho próprio. Posições baseadas nos mapas de Hens333, Lethia e diesermerlin", com link para https://hens333.com/callouts/.
- `marcos`: nomes escritos no mapa. `tipo` é `main`, `shack` ou `ponto`; `x` e `y` vão de 0 a 1 **dentro da área**; `incerto: true` mostra "?" e tira o marco do treino e das calls.
- `numeros`: centro do rótulo de cada número, também dentro da área. `null` = o rótulo não coube no desenho: ele vai para o ponto de `centros` (se `centros` também for `null`, o número não aparece).
- `centros`: onde o numpad marca cada número (e de onde sai o ponto do treino), dentro da área. `null` = o número não existe no mapa.
- `giroBase`: 0, 90, 180 ou 270 (graus, no sentido do relógio). O mapa aparece assim girado para todos, e o numpad vale nessa orientação. Quem calcula é o `npm run mapas`, pela regra da shack em cima (o `id` e o `giroBase` são iguais nos dois índices). Os pontos de `marcos`, `numeros`, `centros` e das marcas da sala continuam na **imagem sem giro**; só a chave de `numeros` e `centros` é o número já com o giro (o `"7"` é o 7 do mapa girado).
- `emRevisao: true`: mostra o aviso de mapa em revisão e tira o mapa do treino.
- `outrasAreas`: área jogável de outras imagens do mesmo mapa (só `proporcao` e `area`, sem a imagem). Uma imagem importada com a mesma proporção usa essa área.
- `versao` é só para variantes que existem no jogo hoje (não liste versões antigas, como Badham I–V).
- `area` é a parte jogável da imagem, de 0 a 1 (`x`, `y`, `largura`, `altura`). Grade, cliques, numpad, marcas e treino valem só dentro dela. Sem `area`, vale a imagem inteira.
- `proporcao` é largura ÷ altura da imagem original. O `npm run mapas` mede sozinho.
- `numerosNaImagem: true` deixa a grade forte e mostra o aviso. Nos desenhos é `false`.
- `shack` e `main` (`{"x":0.2,"y":0.3}`, sobre a área) são o formato antigo: valem como marcos quando o mapa não tem `marcos`.
- O `id` de um mapa é o mesmo nos dois índices (há teste).
- Campos que o app não conhece são mantidos como estão.

Como tudo é relativo à área jogável, as marcas, os nomes e os pontos caem nos mesmos números em qualquer imagem do mesmo mapa.

### Desenhos próprios (vão para o site)
Os `.webp` de `public/maps/desenhos` são originais do projeto e vão para o site. Os dados deles vieram de `public/maps/desenhos/dados.json` e `centros.json`, que ficam fora do git e do site (só os `.webp` e o índice são publicados). Para mudar um nome ou posição, edite o `mapas.json` público e rode `npm run mapas`.

### Imagens com autorização (vão para o site)
Coloque em `public/maps` (solta ou em `<Autor>/<Reino>/<Mapa>.png`) e rode `npm run mapas`.

### Imagens sem autorização (só no seu PC)
Coloque em `public/maps/privado/<Autor>/<Reino>/<Mapa>.png` e rode `npm run mapas`. Elas ganham um índice próprio em `public/maps/privado/mapas.json`.
- A pasta `privado` está no `.gitignore` e nunca vai para o GitHub.
- Um teste garante que o `mapas.json` público nunca cita a pasta `privado`.
- O app usa o índice privado se ele existir e segue normal se não existir (como no GitHub Pages).
- O desenho continua sendo a imagem padrão; a privada aparece em **Ver outra imagem**, com o crédito, a legenda e o `numerosNaImagem` dela.
- A `area` e a `proporcao` da imagem privada vão para o índice público sem a imagem: em `outrasAreas` quando o mapa tem desenho, ou em `area`/`proporcao` quando não tem (assim a grade sem imagem tem o formato certo).

Se o autor autorizar depois, basta mover a imagem para `public/maps` e rodar `npm run mapas`: autor, link e posições vão junto para o índice público.

### npm run mapas
Lê as pastas e preenche os dois índices **sem apagar o que você editou**:
- liga cada imagem nova ao mapa do catálogo pelo nome do arquivo;
- cria uma entrada para mapas que não estão no catálogo (confira nome e reino depois);
- se uma imagem sumir, o mapa continua no índice, só sem arquivo;
- mede a `proporcao` de cada imagem (PNG, JPEG, WebP) e mantém os mesmos `id`s nos dois índices;
- mantém `marcos`, `numeros`, `centros`, `emRevisao`, `outrasAreas`, crédito e campos desconhecidos;
- calcula o `giroBase` pela regra (o giro que põe todas as shacks em 7, 8 ou 9; havendo mais de um, o que deixa a shack mais perto do topo; shack no 5 = 0; sem shack, vale a main). Se o giro mudar, os mesmos pontos de `numeros` e `centros` passam para os novos números. O índice privado recebe o mesmo `giroBase`;
- antes de gravar, salva o arquivo anterior como `mapas.json.bak` (os `.bak` ficam fora do git e do site);
- gera `mapas.js` ao lado de cada `mapas.json`, para o app funcionar aberto do disco.

Sempre que editar um `mapas.json` à mão, rode `npm run mapas` de novo.

### Importar no aparelho
O botão **Importar mapas** guarda imagens só no navegador daquele aparelho (IndexedDB), sem enviar nada. No PC dá para escolher várias imagens ou uma pasta; no celular, várias imagens.
- O mapa é reconhecido pelo nome do arquivo, ignorando maiúsculas, acentos, espaços e hífens (`rotten-fields.png`, `Rotten Fields.jpg`). Arquivos de versões antigas (`Badham_Preschool_III.png`) caem no mapa único.
- A imagem importada passa a ser a escolhida naquele mapa (dá para voltar ao desenho em **Ver outra imagem**).
- Se a proporção da imagem bate com a de uma imagem conhecida do mapa (desenho, privada ou `outrasAreas`), a área jogável dela é usada. Se não bate, o app mostra a imagem inteira e pede para **Ajustar área** (dois cliques: canto de cima à esquerda e canto de baixo à direita) ou usar a imagem inteira. A área fica guardada no aparelho.
- Se não reconhecer, o app pede para você escolher o mapa.
- **Apagar imagens importadas** limpa tudo.

## Editor de shack e main
Abra `editor.html` (link no rodapé):
1. Escolha o mapa e clique onde ficam a shack (tecla S) e a main (tecla M). O mapa aparece no `giroBase`, como no app. Se a shack mudar de lugar, o editor avisa que o `giroBase` vai mudar ao rodar `npm run mapas`.
2. Baixe o `mapas.json` público ou privado, conforme o mapa. Mapas com desenho vão para o público e mudam o primeiro marco `main`/`shack` (o nome fica, e `incerto` vira `false`); os outros marcos não mudam.
3. Substitua o arquivo em `public/maps` (ou `public/maps/privado`) e rode `npm run mapas`.

As alterações ficam guardadas no navegador até você exportar ou descartar. As posições valem para a área jogável da imagem do índice: se trocar a imagem, confira de novo.

## Publicar no GitHub Pages
1. No repositório: **Settings → Pages → Source: GitHub Actions**.
2. Cada push na `main` roda `.github/workflows/pages.yml`: primeiro `npm test`, depois publica a pasta `public`. Se algum teste falhar, nada é publicado.

O site é estático e usa só caminhos relativos, então funciona em `https://USUARIO.github.io/REPO/`.

## Desenvolvimento
- `npm test`: testes (Node, sem dependências).
- `npm start` / `npm run rede`: servidor estático local (`scripts/servir.js`).
- `npm run mapas`: atualiza os índices de mapas.
