'use strict';
// Test (02/12): account recommendation for a plan (main.js recomendarConta / aprenderFator), cut out of main.js and run with stubs.
// Uso: node ferramentas\testar-recomendar.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const fonte = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8').replace(/\r/g, '');
const a = fonte.indexOf('const FATOR ='), b = fonte.indexOf("ipcMain.handle('conta-recomendar'");
if (a < 0 || b < 0) throw new Error('trecho não achado');
let falhas = 0; const ok = (c, t, info) => { console.log((c ? 'ok   ' : 'FALHA ') + t + (c || !info ? '' : ' :: ' + info)); if (!c) falhas++; };
const ag = Date.now(), H = 36e5;
function montar(contas, turnos, fator) {
  const disco = {}; if (fator) disco.F = JSON.stringify(fator);
  const ctx = { C: { dados: () => 'F' }, logApp: () => { }, ultimaConta: { email: 'a@t' }, listarContas: () => contas, cargaDaConta: () => ({ n: 0 }),
    estLer: () => ({ sessoes: [{ ini: ag - 2 * H, mod: 'sonnet', turnos }] }),
    fs: { readFileSync: (f) => { if (!(f in disco)) throw new Error('não há'); return disco[f]; }, writeFileSync: (f, t) => { disco[f] = t; } } };
  vm.createContext(ctx); vm.runInContext(fonte.slice(a, b) + '\nthis.recomendarConta = recomendarConta; this.aprenderFator = aprenderFator;', ctx);
  return { ctx, disco };
}
const uso = (p, ate = ag + H) => ({ sessao: { pct: p, ate } });
const T = Array.from({ length: 10 }, (_, k) => ({ min: k * 5, ent: 20000, cache: 10000, sai: 2000, mod: 'sonnet' }));   // 13 000 tokens per reply
const tres = [{ email: 'a@t', uso: uso(90) }, { email: 'b@t', uso: uso(40) }, { email: 'c@t', uso: uso(70) }];
// factor 1 % per 1000 tokens: 4 parts × 2 replies × 13 000 = 104 mil → ~104 %... use 0.25 %/mil → 26 %
{ const { ctx } = montar(tres, T, { f: 0.25, n: 3 }); const r = ctx.recomendarConta(4, 'sonnet');
  ok(r && r.rec === 'b@t' && r.precisa === 26 && r.sobra === 34 && !r.grosseira && !r.nenhuma, '3 contas: recomenda a que sobra mais (b, precisa 26 %, sobra 34 %)', JSON.stringify(r)); }
{ const { ctx } = montar(tres, T, { f: 1, n: 3 }); const r = ctx.recomendarConta(4, 'sonnet');
  ok(r && r.nenhuma && r.rec === 'b@t', 'nenhuma aguenta: diz isso e aponta a com mais limite', JSON.stringify(r)); }
{ const { ctx } = montar(tres, T, null); const r = ctx.recomendarConta(4, 'sonnet');
  ok(r && r.grosseira && r.rec === 'b@t' && r.sobra === 60, 'sem fator: estimativa grosseira, mais limite livre', JSON.stringify(r)); }
{ const { ctx } = montar([{ email: 'a@t', uso: uso(10) }], T, { f: 0.25, n: 3 }); ok(ctx.recomendarConta(4, 'sonnet') === null, '1 conta: nada'); }
{ const { ctx } = montar([{ email: 'a@t', uso: uso(100, ag - 1000) }, { email: 'b@t', uso: uso(50) }], T, null); const r = ctx.recomendarConta(2);
  ok(r.rec === 'a@t' && r.contas[0].livre === 100, 'janela de 5 h já renovou conta como livre', JSON.stringify(r)); }
// learning: two readings of the main account in the same window, 1 % more after 26 000 tokens → 0.0385 %/mil
{ const turnos = [{ min: 0, ent: 20000, cache: 10000, sai: 2000 }, { min: 30, ent: 20000, cache: 10000, sai: 2000 }];
  const { ctx, disco } = montar(tres, turnos, null); const ate = ag + 3 * H;
  ctx.aprenderFator('a@t', { sessao: { pct: 10, ate } }); ok(!disco.F, '1ª leitura: só guarda');
  vm.runInContext('USO_ANT.t -= 60000', ctx); ctx.estLer = () => ({ sessoes: [{ ini: Date.now() - 30000, turnos: [{ min: 0, ent: 20000, cache: 10000, sai: 2000 }, { min: 0, ent: 20000, cache: 10000, sai: 2000 }] }] });
  vm.runInContext('estLer = this.estLer', ctx); ctx.aprenderFator('a@t', { sessao: { pct: 11, ate } });
  const j = disco.F && JSON.parse(disco.F); ok(j && Math.abs(j.f - 1 / 26) < 0.001 && j.n === 1, 'aprende % por mil tokens', disco.F);
  ctx.aprenderFator('b@t', { sessao: { pct: 50, ate } }); ok(JSON.parse(disco.F).n === 1, 'outra conta não ensina'); }
console.log(falhas ? `\n${falhas} falhas` : '\ntudo ok'); process.exit(falhas ? 1 : 0);
