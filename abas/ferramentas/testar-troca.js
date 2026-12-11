// Test (02/12): model switch wiring of main.js (plan approval, repeated failure, new conversation). The real functions are cut
// out of main.js and run with stubs: no Claude, no tokens, nothing on disk.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const V = require('../auto.js');
const fonte = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8').replace(/\r/g, '');
const trecho = (de, ate) => { const a = fonte.indexOf(de), b = fonte.indexOf(ate, a + de.length); if (a < 0 || b < 0) throw new Error('trecho não achado: ' + de); return fonte.slice(a, b); };
const codigo = trecho('async function aplicarAuto(', "ipcMain.on('chat-enviar'") + trecho('function respostaPerm(', '  if (c.cadeiaTurno || c.cadeiaPasta) {') + '}\n';

let falhas = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) falhas++; };
const espera = () => new Promise(r => setTimeout(r, 30));
function montar() {
  const m = { CHATS: new Map(), abertas: [], enviadas: [], tela: [], planos: [] };
  const conversa = (x = {}) => {
    const c = { o: { id: 1, dir: 'C:\\p', ...x.o }, sessao: 's1', modelo: 'sonnet', esf: 'high', modo: 'auto', ctxAgora: 5000, perms: new Map(), turnou: true, trocas: [], ...x };
    c.o = { id: 1, dir: 'C:\\p', ...x.o };
    c.q = { setModel: async (v) => c.trocas.push(v), applyFlagSettings: async () => { } };
    m.CHATS.set(1, c); return c;
  };
  const ctx = { V, CHATS: m.CHATS, QUIETO: false, OP: { auto: '1', perm: 'auto' }, crypto, path, fs: { existsSync: () => false },
    registrar: () => { }, logApp: () => { }, enviar: (...a) => m.tela.push(a), sdk: async () => ({ getSessionMessages: async () => [] }), comPrazo: (p) => p,
    PASS_REC: () => 'USER: pedido antigo', sessArq: () => 'velha.jsonl', AJUDANTES: { pararDaAba: () => { } }, fecharChat: (id) => m.CHATS.delete(id),
    abrirChat: async (o) => { m.abertas.push(o); conversa({ o, sessao: o.sessao, modelo: o.modelo, esf: o.esf, modo: o.perm, prefixo: o.prefixo, ctxAgora: 0 }); return {}; },
    gravarElo: () => { }, anotarConversa: () => { }, iniciarVigia: () => { }, enviarAoChat: (c, id, t) => m.enviadas.push(t),
    marcarPlano: (c, v) => { c.o.planoRodando = v; m.planos.push(v); }, modoDoPlano: (c, id, modo) => { c.modo = modo; }, setTimeout };
  vm.createContext(ctx); vm.runInContext(codigo, ctx);
  return { m, ctx, conversa };
}
const plano = (c, texto) => { const r = {}; c.modo = 'plan'; c.perms.set('r', { tool: 'ExitPlanMode', input: { plan: texto }, ok: (v) => Object.assign(r, v) }); return r; };
const falha = (ctx, c, id) => { ctx.vigiarModelo(c, { type: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm test' } }] }); ctx.vigiarModelo(c, { type: 'user', resultados: [{ id, erro: true, txt: 'boom' }] }); };

(async () => {
  { const { m, ctx, conversa } = montar(); const c = conversa({ modelo: 'opus' }); const r = plano(c, 'Executor: sonnet\npassos'); ctx.respostaPerm(1, 'r', { acao: 'aprovado' }); await espera();
    ok(r.behavior === 'allow' && c.trocas[0] === 'sonnet' && !m.abertas.length && c.o.planoRodando, 'plano em conversa pequena: troca no lugar e libera'); }
  { const { m, ctx, conversa } = montar(); const c = conversa({ modelo: 'opus', ctxAgora: 90000 }); const r = plano(c, 'Executor: sonnet\nPASSO UM'); ctx.respostaPerm(1, 'r', { acao: 'aprovado' }); await espera();
    const o = m.abertas[0] || {};
    ok(r.behavior === 'deny' && r.interrupt && o.modelo === 'sonnet' && o.esf === 'high' && o.perm === 'auto' && o.planoRodando === true, 'plano em conversa grande: conversa nova em execução');
    ok(/PASSO UM/.test(o.prefixo) && /pedido antigo/.test(o.prefixo) && /Execute it now/.test(m.enviadas[0]), 'leva o plano e manda executar'); }
  { const { m, ctx, conversa } = montar(); const c = conversa({ o: { manual: true }, modelo: 'opus', ctxAgora: 90000 }); const r = plano(c, 'Executor: sonnet'); ctx.respostaPerm(1, 'r', { acao: 'aprovado' }); await espera();
    ok(r.behavior === 'allow' && !c.trocas.length && !m.abertas.length, 'escolha na mão: não troca'); }
  { const { m, ctx, conversa } = montar(); const c = conversa(); falha(ctx, c, 'a'); ok(!c.trocas.length, '1ª falha: nada'); falha(ctx, c, 'b'); await espera();
    ok(c.trocas[0] === 'opus' && !m.abertas.length, '2ª falha, conversa pequena: sobe no lugar'); }
  { const { m, ctx, conversa } = montar(); const c = conversa({ ctxAgora: 90000 }); falha(ctx, c, 'a'); falha(ctx, c, 'b'); await espera();
    ok(m.abertas[0] && m.abertas[0].modelo === 'opus' && /npm test/.test(m.abertas[0].prefixo) && /boom/.test(m.abertas[0].prefixo), '2ª falha, conversa grande: conversa nova no Opus com o erro');
    const n = m.CHATS.get(1); n.ctxAgora = 90000; n.modelo = 'sonnet'; falha(ctx, n, 'c'); falha(ctx, n, 'd'); await espera(); ok(m.abertas.length === 1, 'só uma conversa nova por pedido'); }
  { const { m, ctx, conversa } = montar(); const c = conversa({ ctxAgora: 90000, modo: 'plan' }); const foi = await ctx.escolherModelo(c, 1, 'mude a tela', 'u', false);
    ok(foi && m.abertas[0].modelo === 'opus' && m.abertas[0].perm === 'plan' && m.enviadas[0] === 'mude a tela', 'Planejar em conversa grande: conversa nova no Opus, mensagem vai junto'); }
  { const { m, ctx, conversa } = montar(); const c = conversa({ modelo: 'opus', ctxAgora: 90000 }); const foi = await ctx.escolherModelo(c, 1, 'ajuste a cor', 'u', false);
    ok(!foi && !c.trocas.length && !m.abertas.length, 'conversa grande não desce'); await ctx.escolherModelo(c, 1, 'ajuste a cor', 'u', true); ok(c.trocas[0] === 'sonnet', 'conversa parada (fria): desce'); }
  console.log(falhas ? `${falhas} falha(s)` : 'tudo ok'); process.exit(falhas ? 1 : 0);
})();
