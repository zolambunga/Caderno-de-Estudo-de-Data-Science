'use strict';
// Banco curado de versículos (tradução Almeida, Revista e Corrigida).
// A IA ESCOLHE um id deste banco: nunca escreve o texto do versículo, por isso não pode inventar citações.
// m = momentos a que o versículo se ajusta: foco | disciplina | desanimo | vitoria
const TR = 'Almeida Revista e Corrigida';
const V = [
  // ---- foco ----
  { id: 'pv4-25', ref: 'Provérbios 4:25', m: ['foco'], tema: 'olhar fixo no objetivo, sem distrações', t: 'Os teus olhos olhem direitos, e as tuas pálpebras olhem diretamente diante de ti.' },
  { id: 'cl3-23', ref: 'Colossenses 3:23', m: ['foco', 'disciplina'], tema: 'trabalhar de todo o coração, mesmo sem plateia', t: 'E, tudo quanto fizerdes, fazei-o de todo o coração, como ao Senhor e não aos homens.' },
  { id: 'pv16-3', ref: 'Provérbios 16:3', m: ['foco'], tema: 'planear e entregar o trabalho', t: 'Confia ao SENHOR as tuas obras, e teus pensamentos serão estabelecidos.' },
  { id: 'fp3-14', ref: 'Filipenses 3:14', m: ['foco', 'disciplina'], tema: 'avançar para o alvo, esquecer o que ficou para trás', t: 'Prossigo para o alvo, pelo prêmio da soberana vocação de Deus em Cristo Jesus.' },
  { id: 'ec9-10', ref: 'Eclesiastes 9:10', m: ['foco', 'disciplina'], tema: 'dar o máximo na tarefa de hoje', t: 'Tudo quanto te vier à mão para fazer, faze-o conforme as tuas forças.' },
  { id: 'pv4-7', ref: 'Provérbios 4:7', m: ['foco'], tema: 'aprender é a prioridade', t: 'A sabedoria é a coisa principal; adquire, pois, a sabedoria; sim, com tudo o que possuis, adquire o conhecimento.' },
  { id: 'tg1-5', ref: 'Tiago 1:5', m: ['foco', 'desanimo'], tema: 'pedir ajuda quando não se entende algo', t: 'E, se algum de vós tem falta de sabedoria, peça-a a Deus, que a todos dá liberalmente e o não lança em rosto; e ser-lhe-á dada.' },
  { id: 'pv18-15', ref: 'Provérbios 18:15', m: ['foco'], tema: 'curiosidade e busca de conhecimento', t: 'O coração do sábio adquire o conhecimento, e o ouvido dos sábios busca a ciência.' },
  { id: 'sl119-105', ref: 'Salmos 119:105', m: ['foco'], tema: 'clareza no caminho, um passo de cada vez', t: 'Lâmpada para os meus pés é tua palavra e luz, para o meu caminho.' },
  { id: 'hb12-1', ref: 'Hebreus 12:1', m: ['foco', 'disciplina'], tema: 'corrida longa, ritmo constante', t: 'Corramos, com paciência, a carreira que nos está proposta.' },
  // ---- disciplina ----
  { id: 'pv6-6', ref: 'Provérbios 6:6', m: ['disciplina'], tema: 'constância diária, pequenos passos', t: 'Vai ter com a formiga, ó preguiçoso; olha para os seus caminhos e sê sábio.' },
  { id: 'pv13-4', ref: 'Provérbios 13:4', m: ['disciplina'], tema: 'querer não chega, é preciso fazer', t: 'A alma do preguiçoso deseja e coisa nenhuma alcança, mas a alma dos diligentes se farta.' },
  { id: 'pv21-5', ref: 'Provérbios 21:5', m: ['disciplina'], tema: 'diligência vence a pressa', t: 'Os pensamentos do diligente tendem só para a abundância, porém os de todo apressado, tão somente para a pobreza.' },
  { id: 'pv22-29', ref: 'Provérbios 22:29', m: ['disciplina', 'vitoria'], tema: 'excelência no ofício abre portas', t: 'Viste a um homem diligente na sua obra? Perante reis será posto; não será posto perante os de baixa sorte.' },
  { id: 'hb12-11', ref: 'Hebreus 12:11', m: ['disciplina', 'desanimo'], tema: 'o treino custa agora e dá fruto depois', t: 'E, na verdade, toda correção, ao presente, não parece ser de gozo, senão de tristeza, mas depois produz um fruto pacífico de justiça nos exercitados por ela.' },
  { id: '1co9-24', ref: '1 Coríntios 9:24', m: ['disciplina', 'foco'], tema: 'correr para ganhar, não só para participar', t: 'Não sabeis vós que os que correm no estádio, todos, na verdade, correm, mas um só leva o prêmio? Correi de tal maneira que o alcanceis.' },
  { id: '2tm2-15', ref: '2 Timóteo 2:15', m: ['disciplina'], tema: 'ser um profissional aprovado, que domina o ofício', t: 'Procura apresentar-te a Deus aprovado, como obreiro que não tem de que se envergonhar, que maneja bem a palavra da verdade.' },
  { id: 'gl6-9', ref: 'Gálatas 6:9', m: ['disciplina', 'desanimo'], tema: 'não desistir: a colheita vem a seu tempo', t: 'E não nos cansemos de fazer bem, porque a seu tempo ceifaremos, se não houvermos desfalecido.' },
  { id: 'lc16-10', ref: 'Lucas 16:10', m: ['disciplina'], tema: 'fidelidade nas tarefas pequenas', t: 'Quem é fiel no mínimo também é fiel no muito.' },
  { id: 'zc4-10', ref: 'Zacarias 4:10', m: ['disciplina', 'desanimo'], tema: 'dias pequenos também contam', t: 'Porque quem despreza o dia das coisas pequenas?' },
  { id: 'ne6-3', ref: 'Neemias 6:3', m: ['disciplina', 'foco'], tema: 'proteger o tempo de estudo das distrações', t: 'Estou fazendo uma grande obra, de modo que não poderei descer.' },
  // ---- desânimo ----
  { id: 'is40-31', ref: 'Isaías 40:31', m: ['desanimo'], tema: 'renovar as forças depois do cansaço', t: 'Mas os que esperam no SENHOR renovarão as suas forças, subirão com asas como águias; correrão e não se cansarão; caminharão e não se fatigarão.' },
  { id: 'is41-10', ref: 'Isaías 41:10', m: ['desanimo'], tema: 'não estás sozinho no difícil', t: 'Não temas, porque eu sou contigo; não te assombres, porque eu sou teu Deus; eu te esforço, e te ajudo, e te sustento com a destra da minha justiça.' },
  { id: 'js1-9', ref: 'Josué 1:9', m: ['desanimo', 'foco'], tema: 'coragem perante o desconhecido', t: 'Não to mandei eu? Esforça-te e tem bom ânimo; não temas, nem te espantes, porque o SENHOR, teu Deus, é contigo, por onde quer que andares.' },
  { id: '2co12-9', ref: '2 Coríntios 12:9', m: ['desanimo'], tema: 'a fraqueza não é o fim', t: 'A minha graça te basta, porque o meu poder se aperfeiçoa na fraqueza.' },
  { id: 'mt11-28', ref: 'Mateus 11:28', m: ['desanimo'], tema: 'descanso para quem está exausto', t: 'Vinde a mim, todos os que estais cansados e oprimidos, e eu vos aliviarei.' },
  { id: 'lm3-22', ref: 'Lamentações 3:22-23', m: ['desanimo'], tema: 'cada manhã é um recomeço', t: 'As misericórdias do SENHOR são a causa de não sermos consumidos, porque as suas misericórdias não têm fim; novas são cada manhã; grande é a tua fidelidade.' },
  { id: 'sl30-5', ref: 'Salmos 30:5', m: ['desanimo'], tema: 'o dia mau passa', t: 'O choro pode durar uma noite, mas a alegria vem pela manhã.' },
  { id: 'pv24-16', ref: 'Provérbios 24:16', m: ['desanimo', 'disciplina'], tema: 'cair e levantar faz parte', t: 'Porque sete vezes cairá o justo e se levantará.' },
  { id: 'mq7-8', ref: 'Miqueias 7:8', m: ['desanimo'], tema: 'levantar-se depois de falhar', t: 'Ainda que eu tenha caído, levantar-me-ei; se morar nas trevas, o SENHOR será a minha luz.' },
  { id: 'fp1-6', ref: 'Filipenses 1:6', m: ['desanimo', 'foco'], tema: 'o que começou será concluído', t: 'Tendo por certo isto mesmo: que aquele que em vós começou a boa obra a aperfeiçoará até ao Dia de Jesus Cristo.' },
  { id: 'sl126-5', ref: 'Salmos 126:5', m: ['desanimo'], tema: 'esforço difícil, colheita alegre', t: 'Os que semeiam em lágrimas segarão com alegria.' },
  { id: 'jr29-11', ref: 'Jeremias 29:11', m: ['desanimo', 'foco'], tema: 'há um futuro e um propósito', t: 'Porque eu bem sei os pensamentos que penso de vós, diz o SENHOR; pensamentos de paz e não de mal, para vos dar o fim que esperais.' },
  // ---- vitória ----
  { id: 'fp4-13', ref: 'Filipenses 4:13', m: ['vitoria', 'desanimo'], tema: 'força para cumprir', t: 'Posso todas as coisas naquele que me fortalece.' },
  { id: '2tm4-7', ref: '2 Timóteo 4:7', m: ['vitoria'], tema: 'terminar a corrida', t: 'Combati o bom combate, acabei a carreira, guardei a fé.' },
  { id: '1sm7-12', ref: '1 Samuel 7:12', m: ['vitoria'], tema: 'marco alcançado, olhar para trás com gratidão', t: 'Até aqui nos ajudou o SENHOR.' },
  { id: 'sl118-24', ref: 'Salmos 118:24', m: ['vitoria'], tema: 'celebrar o dia vencido', t: 'Este é o dia que fez o SENHOR; regozijemo-nos e alegremo-nos nele.' },
  { id: '1co15-57', ref: '1 Coríntios 15:57', m: ['vitoria'], tema: 'gratidão pela vitória', t: 'Mas graças a Deus, que nos dá a vitória por nosso Senhor Jesus Cristo.' },
  { id: 'rm8-37', ref: 'Romanos 8:37', m: ['vitoria', 'desanimo'], tema: 'vencer apesar das dificuldades', t: 'Mas em todas estas coisas somos mais do que vencedores, por aquele que nos amou.' },
  { id: 'dn1-17', ref: 'Daniel 1:17', m: ['vitoria', 'foco'], tema: 'conhecimento e inteligência adquiridos pelo estudo', t: 'Quanto a estes quatro jovens, Deus lhes deu o conhecimento e a inteligência em todas as letras e sabedoria.' },
  { id: 'sl126-3', ref: 'Salmos 126:3', m: ['vitoria'], tema: 'alegria por um grande resultado', t: 'Grandes coisas fez o SENHOR por nós, e, por isso, estamos alegres.' },
  { id: 'ec7-8', ref: 'Eclesiastes 7:8', m: ['vitoria', 'disciplina'], tema: 'acabar vale mais do que começar', t: 'Melhor é o fim das coisas do que o princípio delas.' }
].map(v => ({ ...v, tr: TR }));
module.exports = { VERSES: V, MOMENTS: ['foco', 'disciplina', 'desanimo', 'vitoria'] };
