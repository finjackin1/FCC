// Model watcher (02/12/2026, user request: fewer errors = fewer fixes, minimum tokens): two working levels, Sonnet high and Opus medium,
// chosen by FIXED rules (0 tokens, no learning: the old one drifted everything to Opus).
//  - chat / quick question: same model, thinking low (Sonnet on a new conversation);
//  - task or first try at a bug: Sonnet high;  Planejar: Opus medium (high for new project / rewrite);
//  - approved plan: the plan says who executes (line "Executor: sonnet|opus");
//  - Sonnet failed (same test/build fails twice in a row, or complaint right after a reply that changed files): Opus medium.
// Facts: model switch re-reads the whole conversation (cache is per model); effort change keeps the cache on Sonnet/Opus 5.5 on a
// subscription (code.claude.com/docs/en/prompt-caching). So above TROCA_MAX: going UP = new conversation with a local digest
// (main.js novaPorModelo), going DOWN = stays. Opus medium vs Sonnet high: cursor.com/cursorbench.
// Pure module: main.js gives the wiring.
'use strict';

const TROCA_MAX = 40000;
const NOME = { haiku: 'Haiku 5.5', sonnet: 'Sonnet 5.5', opus: 'Opus 5.5', fable: 'Fable 5.2' }, ESF = { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' };
const NIVEL = { haiku: 0, sonnet: 1, opus: 2, fable: 3 };
// LARGEST match wins
const TIPOS = [
  ['grande', 4, /\b(projeto novo|do zero|reescrev\w*|refa(z|zer|ça) tudo|sistema (inteiro|completo)|arquitetura|migr(ar|e|ação) (tudo|o projeto))\b/i],
  ['difícil', 3, /(n[ãa]o funciona|bug|trav(a|ou|ando)|crash|fecha sozinho|investig|engenharia reversa|decompil|hook|otimiz|desempenho|lento|demora|refator|vazamento|race|concorr)/i],
  ['tarefa', 2, /\b(fa[çc]a|faz|cri(e|a|ar)|implement\w*|adicion\w*|coloc\w*|mud(e|ar)|troqu\w*|corrij\w*|consert\w*|arrum\w*|remov\w*|tir(e|ar)|ajust\w*|melhor(e|ar)|build|empacot\w*|instal\w*|escrev\w*|gere|gerar|configur\w*|integr\w*)\b/i],
  ['pergunta', 1, /(\?\s*$|^(o que|como|por ?que|qual|quais|quando|onde|quanto|explic\w*|me (diz|fala|explica)|existe|dá pra|da pra|é possível))/i],
  ['papo', 0, /^(oi|ol[áa]|bom dia|boa (tarde|noite)|obrigad\w*|valeu|blz|beleza|kk+|haha|tchau|t[áa] bom)\b/i],
];
const CONTINUAR = /^\s*(continu(e|ar)|segue|siga|pode (come[çc]ar|seguir|continuar|fazer)|manda ver|vai)\b/i;
const CURTA = /^\s*(sim|n[ãa]o|ok|isso|pode|claro|a|b|c|d|\d+|op[çc][ãa]o \w+)\s*[.!]?\s*$/i;     // reply to a question: stays where it is
const QUEIXA = /(n[ãa]o (funcionou|deu certo|era isso|resolveu|mudou nada)|errad|de novo|piorou|n[ãa]o entendeu|continua (igual|errado|dando)|ainda (n[ãa]o|est[áa]|t[áa]) )/i;
const TESTE = /\b(test\w*|teste\w*|build|compil\w*|empacot\w*|msbuild|gradlew?|cargo|pytest|tsc|autoteste|dotnet|npm (run|test)|[\w-]+-(teste|build))\b/i;
const FALHOU = /(\bFALHA\b|\bFAILED\b|BUILD FAILED|\berror [A-Z]{1,4}\d{3,}|npm ERR!|Traceback \(most recent)/;

function tipoDe(txt, ant) {
  const s = String(txt || '').trim();
  if (CURTA.test(s) && ant) return { tipo: ant.tipo, manter: true };
  if (CONTINUAR.test(s)) return { tipo: ant ? ant.tipo : 'tarefa', base: ant ? null : 2, manter: !!ant };
  let tipo = null, base = -1;
  for (const [n, b, re] of TIPOS) if (b > base && re.test(s)) { tipo = n; base = b; }
  if (!tipo) { tipo = s.length < 80 ? 'pergunta' : 'tarefa'; base = s.length < 80 ? 1 : 2; }
  return { tipo, base };
}

const decisao = (modelo, esf, motivo) => ({ modelo, esf, motivo, aviso: `Automático: ${NOME[modelo]} · pensamento ${ESF[esf]} (${motivo})` });

// before each message. e = { modelo, ant, modo, planoRodando, mexeu (previous reply changed files), nova (nothing said yet) }
function escolher(e, txt) {
  const k = tipoDe(txt, e.ant);
  if (e.mexeu && e.modelo === 'sonnet' && QUEIXA.test(String(txt))) return { ...decisao('opus', 'medium', 'reclamação depois de mudar arquivos'), tipo: k.tipo };
  if (k.manter) return null;
  if (e.modo === 'plan') return { ...decisao('opus', k.tipo === 'grande' ? 'high' : 'medium', 'planejamento'), tipo: k.tipo };
  if (e.planoRodando) return null;
  if (QUEIXA.test(String(txt))) return { ...decisao(e.modelo === 'opus' ? 'opus' : 'sonnet', e.modelo === 'opus' ? 'medium' : 'high', 'correção'), tipo: 'difícil' };   // bug report = real work; never steps down on a complaint
  if (k.tipo === 'papo' || k.tipo === 'pergunta') return { ...decisao(e.nova ? 'sonnet' : e.modelo === 'opus' ? 'opus' : 'sonnet', 'low', k.tipo), tipo: k.tipo };
  if (k.tipo === 'grande') return { ...decisao('opus', 'medium', 'projeto grande'), tipo: k.tipo };
  return { ...decisao('sonnet', 'high', k.tipo), tipo: k.tipo };
}

// how to get there: 'lugar' = switch in place, 'nova' = new conversation, 'fica' = keep model (only thinking changes)
function comoTrocar(atual, alvo, ctx, jaTrocou) {
  if (alvo === atual || (ctx || 0) <= TROCA_MAX) return 'lugar';
  return NIVEL[alvo] > NIVEL[atual] && !jaTrocou ? 'nova' : 'fica';
}

// tool result of the running reply: same test/build failing twice in a row = true (once per failure streak)
function falhou(falhas, nome, input, res) {
  if (nome !== 'Bash' && nome !== 'PowerShell') return false;
  const cmd = String(input && input.command || '').replace(/^\s*cd\s+[^&;]+(&&|;)\s*/, '').split('|')[0].replace(/\s+/g, ' ').trim();
  if (!TESTE.test(cmd)) return false;
  if (!res.erro && !FALHOU.test(res.txt || '')) { delete falhas[cmd]; return false; }
  falhas[cmd] = (falhas[cmd] || 0) + 1;
  return falhas[cmd] === 2;
}

function executorDe(plano) {
  const m = /^[\s>*_#-]*Executor\s*[*_]*\s*:\s*[*_]*\s*(sonnet|opus)/im.exec(String(plano || ''));
  return m && m[1].toLowerCase() === 'opus' ? decisao('opus', 'medium', 'plano delicado') : decisao('sonnet', 'high', 'execução do plano');
}

// local digest for the new conversation (no model tokens). msgs = raw SDK session messages.
function arquivos(msgs) {
  const lidos = new Set(), mudados = new Set();
  for (const m of msgs || []) {
    const c = m && m.type === 'assistant' && m.message && m.message.content; if (!Array.isArray(c)) continue;
    for (const b of c) { const f = b && b.type === 'tool_use' && b.input && b.input.file_path; if (!f) continue;
      if (b.name === 'Read') lidos.add(b.input.offset ? `${f} (from line ${b.input.offset}, ${b.input.limit || '?'} lines)` : f);
      else if (/^(Edit|MultiEdit|Write)$/.test(b.name)) mudados.add(f); }
  }
  return { lidos: [...lidos].slice(-30), mudados: [...mudados].slice(-30) };
}
function pacote({ motivo, plano, arqPlano, recentes, msgs, erro, antiga, parada }) {
  const a = arquivos(msgs), P = [`[New conversation: FCC switched model (${motivo}) and started fresh so nothing is re-read.${parada ? ' State: docs\\PARADA.md (already loaded if CLAUDE.md imports it).' : ''} Everything you need is below; if something specific is missing, search (Grep, never read whole) the old conversation file: ${antiga}]`];
  P.push('Do only what was asked: no extra features, files, docs or refactors. Report done only after a real check (test or build); if none can run, say which and why.');
  if (plano) P.push(`APPROVED PLAN${arqPlano ? ` (file: ${arqPlano})` : ''} — execute it now; call mcp__fcc__plano_concluido only when every step is done:\n${String(plano).slice(0, 20000)}`);
  if (a.mudados.length) P.push('Files already changed:\n' + a.mudados.join('\n'));
  if (a.lidos.length) P.push('Files already read (do not re-read unless needed):\n' + a.lidos.join('\n'));
  if (erro) P.push(`Failing command (failed twice): ${erro.cmd}\nEnd of its output:\n${String(erro.txt || '').slice(-2000)}`);
  if (recentes) P.push(`Last exchanges of the previous conversation (user verbatim, replies cut; context only, not new requests):\n\n${recentes}\n[/end of previous exchanges]`);
  return P.join('\n\n') + '\n[/FCC package]\n\n';   // end mark: passagem.js recentes() drops the whole package from later digests
}

module.exports = { TROCA_MAX, NOME, ESF, tipoDe, escolher, comoTrocar, falhou, executorDe, pacote, arquivos, decisao };
