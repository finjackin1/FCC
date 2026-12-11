// Test (02/12): model watcher rules and the local digest. Pure, no tokens.
const V = require('../auto.js');
let falhas = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) falhas++; };
const e = (x = {}) => ({ modelo: 'sonnet', ant: null, modo: 'auto', planoRodando: false, mexeu: false, nova: false, ...x });
const eq = (r, m, f) => !!r && r.modelo === m && r.esf === f;

ok(eq(V.escolher(e(), 'faça um botão novo'), 'sonnet', 'high'), 'tarefa: Sonnet alto');
ok(eq(V.escolher(e(), 'o programa trava ao abrir'), 'sonnet', 'high'), 'primeiro bug: Sonnet alto');
ok(eq(V.escolher(e({ modo: 'plan' }), 'mude a tela'), 'opus', 'medium'), 'Planejar: Opus médio');
ok(eq(V.escolher(e({ modo: 'plan' }), 'projeto novo do zero'), 'opus', 'high'), 'Planejar grande: Opus alto');
ok(eq(V.escolher(e({ nova: true, modelo: 'opus' }), 'oi'), 'sonnet', 'low'), 'conversa nova e papo: Sonnet baixo');
ok(eq(V.escolher(e({ modelo: 'opus' }), 'por que isso?'), 'opus', 'low'), 'pergunta: mesmo modelo, pensamento baixo');
ok(V.escolher(e({ ant: { tipo: 'tarefa' } }), 'sim') === null, 'resposta curta: não mexe');
ok(V.escolher(e({ ant: { tipo: 'tarefa' } }), 'continue') === null, 'continuar: não mexe');
ok(V.escolher(e({ planoRodando: true }), 'ajuste a cor') === null, 'plano rodando: executor fica');
ok(eq(V.escolher(e({ mexeu: true }), 'não funcionou'), 'opus', 'medium'), 'reclamação após mudar arquivos: Opus');
ok(eq(V.escolher(e(), 'não funcionou'), 'sonnet', 'high'), 'reclamação sem mudança: continua Sonnet');

ok(V.comoTrocar('sonnet', 'opus', 10000) === 'lugar', 'pequena: troca no lugar');
ok(V.comoTrocar('sonnet', 'opus', 90000) === 'nova', 'grande subindo: conversa nova');
ok(V.comoTrocar('opus', 'sonnet', 90000) === 'fica', 'grande descendo: fica');
ok(V.comoTrocar('sonnet', 'opus', 90000, true) === 'fica', 'só uma conversa nova por pedido');

{ const f = {}, i = { command: 'cd x && npm test | tail -5' };
  ok(!V.falhou(f, 'Bash', i, { erro: true }), '1ª falha não sobe');
  ok(V.falhou(f, 'Bash', i, { erro: false, txt: 'FALHA x' }), '2ª falha seguida (mesmo com saída 0) sobe');
  ok(!V.falhou(f, 'Bash', i, { erro: true }), '3ª não repete o gatilho');
  V.falhou(f, 'Bash', i, { erro: false, txt: 'ok' }); ok(!V.falhou(f, 'Bash', i, { erro: true }), 'sucesso zera');
  ok(!V.falhou({ ls: 5 }, 'Bash', { command: 'ls' }, { erro: true }), 'comando que não é teste não conta'); }

ok(eq(V.executorDe('# Plano\n**Executor:** opus — concorrência'), 'opus', 'medium'), 'plano pede Opus');
ok(eq(V.executorDe('- Executor: sonnet'), 'sonnet', 'high'), 'plano pede Sonnet');
ok(eq(V.executorDe('sem linha'), 'sonnet', 'high'), 'sem indicação: Sonnet alto');

{ const msgs = [{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'a.js', offset: 5, limit: 10 } }, { type: 'tool_use', name: 'Edit', input: { file_path: 'b.js' } }] } }];
  const p = V.pacote({ motivo: 'plano', plano: 'PASSO 1', msgs, recentes: 'USER: oi', erro: { cmd: 'npm test', txt: 'boom' }, antiga: 'velha.jsonl' });
  ok(['PASSO 1', 'a.js (from line 5', 'b.js', 'npm test', 'boom', 'USER: oi', 'velha.jsonl'].every(t => p.includes(t)), 'pacote leva plano, arquivos, erro, pedidos e caminho');
  ok(p.startsWith('[New conversation:') && !/\]/.test(p.slice(18, p.indexOf(']'))), 'cabeçalho no formato que o resumo recente ignora'); }

console.log(falhas ? `${falhas} falha(s)` : 'tudo ok'); process.exit(falhas ? 1 : 0);
