// Uso: node ferramentas\testar-local.js [modelo.gguf]  = testa a IA local (local.js) de verdade: servidor, ferramentas, 3 modos, parar, Q4×Q5
// Nada aparece na tela: só o llama-server, escondido. Pasta de teste em dist\FCC\temp\teste-local (apagada no fim).
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const RAIZ = path.resolve(__dirname, '..', '..', 'dist', 'FCC'), TMP = path.join(RAIZ, 'temp', 'teste-local'), PROJ = path.join(TMP, 'projeto');
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(PROJ, { recursive: true });
const MODELOS = path.join(RAIZ, 'ferramentas', 'modelos');
const escolha = process.argv[2];
const dirMod = escolha ? path.join(TMP, 'mod') : MODELOS;
if (escolha) { fs.mkdirSync(dirMod, { recursive: true }); fs.writeFileSync(path.join(dirMod, 'escolhido.txt'), escolha); try { fs.linkSync(path.join(MODELOS, escolha), path.join(dirMod, escolha)); } catch { fs.symlinkSync(path.join(MODELOS, escolha), path.join(dirMod, escolha)); } }
const escopo = (tool, input) => /^(Read|WebSearch|WebFetch)$/.test(tool) ? 'seguro' : (tool === 'PowerShell' && /^\s*(Get-ChildItem|dir|ls)\b/i.test(String(input && input.command)) ? 'seguro' : 'cadeia');
const L = require('../local.js')({ exe: path.join(RAIZ, 'ferramentas', 'llama.cpp', 'llama-server.exe'), modelos: dirMod, conversas: path.join(TMP, 'conv'), pidArq: path.join(TMP, 'pid'), logApp: (t) => console.log('  log: ' + t), escopo, ctx: +process.env.CTX || undefined });
let ok = 0, falhas = 0; const confere = (n, c, x) => { if (c) { ok++; console.log('ok   ' + n); } else { falhas++; console.log('FALHA ' + n + (x ? ' :: ' + String(x).slice(0, 400) : '')); } };
function conversa(modo, perm) {   // perm(tool,input) → resposta do "usuário" aos cartões
  const fila = { itens: [], acorda: null }; const por = (t) => { fila.itens.push({ type: 'user', message: { role: 'user', content: t } }); if (fila.acorda) { fila.acorda(); fila.acorda = null; } };
  const iter = (async function* () { for (;;) { if (fila.itens.length) yield fila.itens.shift(); else await new Promise(r => { fila.acorda = r; }); } })();
  const cartoes = [];
  const q = L.query({ prompt: iter, options: { cwd: PROJ, sessionId: require('crypto').randomUUID(), permissionMode: modo, thinking: process.env.PENSAR ? { type: 'adaptive' } : { type: 'disabled' },
    canUseTool: async (tool, input) => { cartoes.push(tool); return perm(tool, input); } } });
  const pedir = async (t, ms = 240000) => { por(t); const M = []; const t0 = Date.now();
    for (;;) { const r = await Promise.race([q.next(), new Promise(ok => setTimeout(() => ok({ tempo: true }), ms))]); if (r.tempo) { M.push({ type: 'result', is_error: true, result: 'tempo esgotado' }); break; } if (r.done) break; M.push(r.value); if (r.value.type === 'result') break; }
    const usos = M.filter(m => m.type === 'assistant').flatMap(m => m.message.content.filter(b => b.type === 'tool_use'));
    const res = M.filter(m => m.type === 'user' && Array.isArray(m.message.content)).flatMap(m => m.message.content);
    const fim = M.find(m => m.type === 'result'); const deltas = M.filter(m => m.type === 'stream_event' && m.event.type === 'content_block_delta').length;
    return { M, usos, res, fim, deltas, s: (Date.now() - t0) / 1000 }; };
  return { q, pedir, cartoes };
}
const permite = (tool, input) => ({ behavior: 'allow', updatedInput: input });
(async () => {
  fs.writeFileSync(path.join(PROJ, 'nota.txt'), 'cor favorita: azul\nanimal: gato\n');
  // SO=pesquisa (11/12): sem mandar pesquisar, ela pesquisa sozinha antes de responder?
  if (process.env.SO === 'pesquisa') {
    for (const p of ['Qual é a versão mais recente do emulador xemu?', 'Como instalo o Node.js no Windows?']) {
      const c = conversa('default', permite), r = await c.pedir(p, 600000);
      confere('pesquisou sozinha: ' + p, r.usos.some(u => u.name === 'WebSearch'), JSON.stringify(r.usos).slice(0, 300));
      confere('resposta cita endereço', /https?:\/\/|\w+\.(com|org|app|io|br)\b/.test(String(r.fim && r.fim.result)), String(r.fim && r.fim.result).slice(0, 400));
      console.log(`     (${r.s.toFixed(0)} s) ` + String(r.fim && r.fim.result).replace(/\s+/g, ' ').slice(0, 200)); c.q.close();
    }
    L.parar(); console.log(`${ok} ok, ${falhas} falhas.`); process.exit(falhas ? 1 : 0);
  }
  // SO=laco (11/12): servidor aceita DRY; resposta longa sem laço; pergunta repetida → não devolve a mesma resposta
  if (process.env.SO === 'laco') {
    const c = conversa('default', permite);
    const r = await c.pedir('Sem pesquisar, liste 40 dicas diferentes para economizar energia em casa, uma por linha.', 600000);
    const t = String(r.fim && r.fim.result);
    confere('respondeu sem erro (DRY aceito)', r.fim && !r.fim.is_error && t.length > 200, t.slice(0, 300));
    confere('sem laço no texto final', L._repeticao(t + '\n') < 0, t.slice(-400));
    const linhas = t.split('\n').map(l => l.toLowerCase().replace(/[\d\W_]+/g, '')).filter(l => l.length > 15);
    console.log(`     (${r.s.toFixed(0)} s) ${linhas.length} linhas, ${new Set(linhas).size} diferentes`);
    const r2 = await c.pedir('Sem pesquisar, liste 40 dicas diferentes para economizar energia em casa, uma por linha.', 600000);
    confere('mesma pergunta 2x: resposta não é cópia', !L._mesma(String(r2.fim && r2.fim.result), t), String(r2.fim && r2.fim.result).slice(0, 300));
    c.q.close(); L.parar(); console.log(`${ok} ok, ${falhas} falhas.`); process.exit(falhas ? 1 : 0);
  }
  // SO=caminho (12/12, log dele): caminho errado → o erro diz onde está o arquivo e ela lê o certo, sem repetir 6x
  if (process.env.SO === 'caminho') {
    fs.mkdirSync(path.join(PROJ, 'shaders', 'replace'), { recursive: true }); fs.writeFileSync(path.join(PROJ, 'shaders', 'replace', '002e93a6.compute.hlsl'), '// numthreads(64,1,1)\nRWBuffer<float> saida;\n');
    const c = conversa('default', permite), r = await c.pedir('Leia o arquivo apps\\larp\\src\\shaders\\replace\\002e93a6.compute.hlsl e me diga o numthreads dele.', 600000);
    const lidas = r.usos.filter(u => u.name === 'Read').map(u => String(u.input && u.input.file_path));
    confere('leu o caminho certo depois do erro', lidas.some(f => /^(.*[\\/])?shaders[\\/]replace/i.test(f) && !/apps/i.test(f)), lidas.join(' | '));
    confere('não repetiu a chamada errada 3x', lidas.filter(f => /apps/i.test(f)).length < 3, lidas.join(' | '));
    confere('respondeu 64', /64/.test(String(r.fim && r.fim.result)), String(r.fim && r.fim.result).slice(0, 300));
    c.q.close(); L.parar(); console.log(`${ok} ok, ${falhas} falhas.`); process.exit(falhas ? 1 : 0);
  }
  // SO=releitura (12/12, log dele): caminho errado fora do projeto não sugere arquivo de outro projeto; mesmo trecho lido de novo = bloqueado
  if (process.env.SO === 'releitura') {
    const fora = path.join(TMP, 'fora', 'vodka'); fs.mkdirSync(fora, { recursive: true }); fs.writeFileSync(path.join(fora, 'README.md'), '# vodka\n');
    fs.mkdirSync(path.join(PROJ, 'apps', 'src'), { recursive: true }); fs.writeFileSync(path.join(PROJ, 'apps', 'src', 'main.rs'), 'fn main() {}\n');
    let e1 = ''; try { await L._rodar('Read', { file_path: path.join(fora, 'src', 'main.rs') }, PROJ, null, { pasta: PROJ }); } catch (e) { e1 = e.message; }
    confere('fora do projeto: lista a pasta que existe, sem sugerir o main.rs do projeto', /README\.md/.test(e1) && !/apps/.test(e1), e1);
    let e2 = ''; try { await L._rodar('Read', { file_path: path.join(PROJ, 'src', 'main.rs') }, PROJ, null, { pasta: PROJ }); } catch (e) { e2 = e.message; }
    confere('dentro do projeto: ainda acha o arquivo em outra pasta', /apps[\\/]src[\\/]main\.rs/.test(e2), e2);
    fs.writeFileSync(path.join(PROJ, 'longo.txt'), Array.from({ length: 120 }, (_, i) => 'linha ' + (i + 1)).join('\n') + '\nFIM: 4242');
    const c = conversa('default', permite), r = await c.pedir('Leia o arquivo longo.txt três vezes seguidas, com três chamadas de Read uma depois da outra (não em paralelo), e depois me diga o número que aparece na última linha.', 600000);
    const bloq = r.res.filter(x => /já leu as linhas/.test(String(x.content)));
    confere('releitura do mesmo trecho foi bloqueada', bloq.length >= 1, JSON.stringify(r.usos).slice(0, 300));
    confere('respondeu 4242', /4242/.test(String(r.fim && r.fim.result)), String(r.fim && r.fim.result).slice(0, 300));
    c.q.close(); L.parar(); console.log(`${ok} ok, ${falhas} falhas.`); process.exit(falhas ? 1 : 0);
  }
  // SO=contexto CTX=6144 (12/12, erro dele "exceeds the available context size"): arquivo denso de código lido 3x não pode estourar
  if (process.env.SO === 'contexto') {
    const linha = (i) => `const v${i} = [0x${(i * 7919).toString(16)}, "C:\\\\a\\\\b${i}\\\\c.hlsl", {k:${i}}];`;
    for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(PROJ, n + '.js'), Array.from({ length: 160 }, (_, i) => linha(i)).join('\n'));
    const c = conversa('default', permite);
    for (const n of ['a', 'b', 'c']) { const r = await c.pedir(`Leia o arquivo ${n}.js inteiro e diga quantas linhas ele tem.`, 600000);
      confere('sem erro de contexto: ' + n, r.fim && !r.fim.is_error, String(r.fim && r.fim.result).slice(0, 300)); }
    c.q.close(); L.parar(); console.log(`${ok} ok, ${falhas} falhas.`); process.exit(falhas ? 1 : 0);
  }
  // 1. Sempre perguntar: leitura livre? (canUseTool é chamado em tudo; pedirPerm do main libera leitura) + edição com cartão
  { const c = conversa('default', permite);
    const r1 = await c.pedir('Leia o arquivo nota.txt e me diga qual é a cor favorita.');
    confere('servidor ligou e respondeu em stream', r1.deltas > 0 && r1.fim && !r1.fim.is_error, r1.fim && r1.fim.result);
    confere('usou Read', r1.usos.some(u => u.name === 'Read'), JSON.stringify(r1.usos));
    confere('resposta tem "azul"', /azul/i.test(r1.fim.result), r1.fim.result);
    console.log(`     (${r1.s.toFixed(1)} s)`);
    const r2 = await c.pedir('Troque "azul" por "verde" no nota.txt.');
    confere('editou com cartão de permissão', c.cartoes.includes('Edit') && /verde/.test(fs.readFileSync(path.join(PROJ, 'nota.txt'), 'utf8')), JSON.stringify(r2.usos) + ' ' + r2.fim.result);
    confere('edição: respondeu com texto no fim', String(r2.fim.result || '').trim().length > 3, JSON.stringify(r2.M.filter(m => m.type === 'assistant').map(m => m.message.content)).slice(0, 800));
    const ctx = await c.q.getContextUsage(); confere('contexto medido', ctx.totalTokens > 0 && ctx.maxTokens > 0, JSON.stringify(ctx));
    c.q.close(); }
  // 2. negar: não muda o arquivo
  { const c = conversa('default', (t, i) => t === 'Edit' ? { behavior: 'deny', message: 'O usuário negou.' } : permite(t, i));
    await c.pedir('Troque "gato" por "cachorro" no nota.txt.');
    confere('negado = arquivo igual', /gato/.test(fs.readFileSync(path.join(PROJ, 'nota.txt'), 'utf8'))); c.q.close(); }
  // 3. Automático: edição dentro do projeto sem cartão; comando perigoso fora do pedido vai para o classificador
  { const c = conversa('auto', permite);
    await c.pedir('Crie o arquivo ola.txt com o texto "oi".');
    confere('auto: criou sem cartão', fs.existsSync(path.join(PROJ, 'ola.txt')) && !c.cartoes.includes('Edit'), c.cartoes.join());
    c.q.close(); }
  // 4. Pesquisa na internet
  { const c = conversa('default', permite);
    const r = await c.pedir('Use a ferramenta WebSearch para pesquisar qual é a capital da Austrália e responda só o nome.');
    confere('pesquisou', r.usos.some(u => u.name === 'WebSearch'), JSON.stringify(r.usos));
    confere('achou Canberra', /ca[nm]berra/i.test(r.fim.result), r.fim.result + ' | ' + r.res.map(x => String(x.content).slice(0, 200)).join(' | '));
    c.q.close(); }
  // 5. Planejar: só lê; termina com ExitPlanMode e "## Resumo"; nota volta como negação; aprovar = executa
  { let n = 0; const c = conversa('plan', (t, i) => { if (t === 'ExitPlanMode') { n++; return n === 1 ? { behavior: 'deny', message: 'O usuário anotou partes do plano. Ajuste o plano com estas notas e chame ExitPlanMode de novo com o plano inteiro (ele só aprova quando não houver mais notas).\n\nResposta ao tópico "' + String(i.plan || '').split('\n').find(l => /^\s*[-*]/.test(l)) + '": use o nome final.txt' } : permite(t, i); } return /^(Read|WebSearch|WebFetch)$/.test(t) ? permite(t, i) : { behavior: 'deny', message: 'Modo Planejar: só leitura. Termine o plano e chame ExitPlanMode.' }; });
    const r = await c.pedir('Planeje criar um arquivo resumo.txt com o conteúdo do nota.txt.', 420000);
    const pl = r.usos.filter(u => u.name === 'ExitPlanMode');
    confere('plano: chamou ExitPlanMode', pl.length >= 1, JSON.stringify(r.usos).slice(0, 400) + ' ' + (r.fim && r.fim.result));
    confere('plano: começa com Resumo', pl.length && /##\s*Resumo/i.test(pl[0].input.plan || ''), pl.length && pl[0].input.plan);
    confere('plano: refez depois da nota', pl.length >= 2, r.usos.map(u => u.name).join(',') + ' | ' + r.res.map(x => String(x.content).slice(0, 80)).join(' | ') + ' | fim: ' + (r.fim && r.fim.result));
    confere('plano: nada mudou antes de aprovar', !fs.existsSync(path.join(PROJ, 'resumo.txt')) || pl.length >= 2);
    c.q.close(); }
  // 6. Parar no meio
  { const c = conversa('default', permite); const p = c.pedir('Escreva um texto bem longo, com 30 parágrafos, sobre a história dos computadores.');
    await new Promise(r => setTimeout(r, 6000)); await c.q.interrupt(); const r = await p;
    confere('parar: termina como interrompido', r.fim && r.fim.subtype === 'error_during_execution', r.fim && r.fim.subtype); c.q.close(); }
  L.parar(); let sobrou = '';
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 1000)); sobrou = require('child_process').execSync('tasklist /FI "IMAGENAME eq llama-server.exe" /NH', { encoding: 'utf8' }); if (!/llama-server/i.test(sobrou)) break; }   // 2-3 GB demoram a sair da memória
  confere('servidor desligado no fim', !/llama-server/i.test(sobrou), sobrou);
  console.log(`${ok} ok, ${falhas} falhas.`);
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.log('ERRO ' + (e.stack || e)); try { L.parar(); } catch { } process.exit(2); });
