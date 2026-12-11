'use strict';
// Arrastar projetos na barra lateral: tela real em modo teste (raiz falsa), mouse e teclado por sendInputEvent.
// Uso: node ferramentas\testar-arraste.js [pasta-fotos]
const path = require('path'), fs = require('fs'), os = require('os');
const ABAS = path.join(__dirname, '..');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-arr-'));
  const saida = path.resolve(process.argv[2] || path.join(ABAS, '..', 'dist', 'FCC', 'temp', 'arraste'));
  fs.mkdirSync(saida, { recursive: true });
  const r = require('child_process').spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 240000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1', FCC_SAIDA: saida } });
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ, SAIDA = process.env.FCC_SAIDA;
for (const n of ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta']) {
  const d = path.join(raiz, 'projects', n); fs.mkdirSync(path.join(d, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), `# ${n}: projeto de teste\n`); fs.writeFileSync(path.join(d, 'docs', 'PARADA.md'), `# PARADA ${n}\nParado: x\n`);
}
fs.mkdirSync(path.join(raiz, 'perfil', 'dados'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'inicio=claude\r\n');
fs.mkdirSync(path.join(raiz, 'home'), { recursive: true });
process.env.FCC_RAIZ = raiz; process.env.USERPROFILE = path.join(raiz, 'home'); process.env.HOME = path.join(raiz, 'home');
process.env.PATH = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
process.argv.push('--roteiro', 'espera:3600000');
const { app, BrowserWindow, ipcMain } = require('electron');
require(path.join(ABAS, 'main.js'));
const trocar = (canal, fn) => { try { ipcMain.removeHandler(canal); } catch { } ipcMain.handle(canal, fn); };
const CONTA = { estado: 'ok', email: 'teste@teste.t', plano: 'pro' };
trocar('conta', () => CONTA); trocar('preparar', () => ({ conta: CONTA, falhou: false }));
trocar('contas', () => []); trocar('lim-uso', () => null); trocar('chat-titulo', () => '');
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const erros = [], falhas = []; let ok = 0;
const confere = (nome, cond, info) => { if (cond) { ok++; console.log('ok   ' + nome); } else { falhas.push(nome); console.log('FALHA ' + nome + (info ? ' :: ' + info : '')); } };
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 50 && !w; i++) { await espera(200); w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /ca[\\/]index\.html/.test(x.webContents.getURL())); }
  if (!w) { console.log('janela ca não apareceu'); app.exit(1); return; }
  const wc = w.webContents;
  wc.on('console-message', (e, lv, msg, ln, src) => { if (lv >= 2) erros.push(msg + ' @' + path.basename(src || '') + ':' + ln); });
  const js = (c) => wc.executeJavaScript(c).catch(e => 'ERRO ' + e.message);
  const foto = async (nome) => { const img = await wc.capturePage(); fs.writeFileSync(path.join(SAIDA, nome + '.png'), img.toPNG()); };
  const prepara = async () => {
    await espera(2500);
    await js(`document.body.classList.contains('fixa') || document.querySelector('.titulo [data-acao="barra"]').click()`); await espera(500);
    await js(`window.__esc = 0; window.__cliques = 0; document.addEventListener('keydown', e => { if (e.key === 'Escape') window.__esc++; });
      document.addEventListener('click', e => { if (e.target.closest('#lado .grupo > .item')) window.__cliques++; }); true`);
  };
  await prepara();
  const ordem = () => js(`[...document.querySelectorAll('#lado .secao[data-sec="pj"] .grupo')].map(g => g.dataset.pj.split(/[\\\\/]/).pop()).join(',')`);
  const caixa = (n) => js(`(() => { const g = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('\\\\${n}')); const r = g.getBoundingClientRect(), i = g.firstElementChild.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2, ix: i.left + 60, iy: i.top + 16, left: r.left, right: r.right }; })()`);
  const ev = (type, x, y, extra = {}) => wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const tecla = async (k) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); await espera(30); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); };
  // press at the item centre (card centre = mouse y), glide to (x, y), optionally release
  // x/y may be a function (n = target name): it is measured after the lift, since the list shrinks when the card goes up
  async function arrasta(de, x, y, { soltar = true, antes } = {}) {
    let cx = de.ix, cy = de.iy; ev('mouseMove', cx, cy); await espera(40); ev('mouseDown', cx, cy); await espera(30);
    if (typeof x === 'function') { cy += 6; ev('mouseMove', cx, cy, { modifiers: ['leftButtonDown'] }); await espera(350);
      const k = await js(`(() => { const r = document.querySelector('.arr-voa > .item').getBoundingClientRect(); return (r.top + r.bottom) / 2 - ${cy}; })()`);   // card centre - mouse
      [x, y] = await x(k); }
    const n = Math.max(6, Math.ceil(Math.hypot(x - cx, y - cy) / 4));
    for (let i = 1; i <= n; i++) { ev('mouseMove', cx + (x - cx) * i / n, cy + (y - cy) * i / n, { modifiers: ['leftButtonDown'] }); await espera(16); }
    await espera(250); if (antes) await antes();
    if (soltar) { ev('mouseUp', x, y); await espera(900); }
  }
  // per-frame sampler: visible position of the dragged project (flying copy, else the item) and of every other project row
  const amostrar = (nome) => js(`window.__am = []; window.__amOn = true; (function f() { if (!window.__amOn) return;
    const v = document.querySelector('.arr-voa > .item'), q = {}; for (const g of document.querySelectorAll('#lado .grupo')) { const r = g.firstElementChild.getBoundingClientRect(); q[g.dataset.pj.split(/[\\\\/]/).pop()] = { y: r.top, h: r.height, vis: !g.firstElementChild.classList.contains('arr-some') }; }
    window.__am.push({ voa: v ? v.getBoundingClientRect().top : null, q }); requestAnimationFrame(f); })(); true`);
  async function saltos(nome, quem) {
    const A = await js(`window.__amOn = false; window.__am`); let pior = 0, ondeP = '', troca = null;
    const pos = (f, n) => n === quem ? (f.voa != null ? f.voa : f.q[n] && f.q[n].vis ? f.q[n].y : null) : f.q[n] && f.q[n].y;
    for (let i = 1; i < A.length; i++) for (const n of Object.keys(A[i].q)) {
      const a = pos(A[i - 1], n), b = pos(A[i], n); if (a == null || b == null) continue;
      const d = Math.abs(b - a); if (d > pior) { pior = d; ondeP = n + ' quadro ' + i; }
      if (n === quem && A[i - 1].voa != null && A[i].voa == null) troca = d;
    }
    confere(`${nome}: nenhum salto entre quadros (${A.length} quadros, maior ${pior.toFixed(1)} px em ${ondeP})`, pior < 14, ondeP);
    if (troca != null) confere(`${nome}: cópia → item sem pulo (${troca.toFixed(1)} px)`, troca < 1.5);
  }
  const base = await ordem(); console.log('ordem inicial', base);
  const L = () => ordem().then(s => s.split(','));
  let o = base.split(',');
  // 1. between two (boundary of o[2]/o[3]) -> lands before o[3]
  { const a = o[0], c = await caixa(o[3]); await amostrar(); await arrasta(await caixa(a), c.ix, c.top, { antes: () => foto('1-no-ar') }); await saltos('entre dois', a);
    const n = await L(); confere('entre dois', n.indexOf(a) === n.indexOf(o[3]) - 1, n.join(',')); o = n; }
  await foto('2-depois');
  // 2. upper half of a target -> before it
  { const a = o[5], t = o[1], c = await caixa(t); await arrasta(await caixa(a), c.ix, c.mid - 6); const n = await L(); confere('metade de cima', n.indexOf(a) === n.indexOf(t) - 1, n.join(',')); o = n; }
  // 3. lower half -> after it
  { const a = o[0], t = o[3], c = await caixa(t); await arrasta(await caixa(a), c.ix, c.mid + 6); const n = await L(); confere('metade de baixo', n.indexOf(a) === n.indexOf(t) + 1, n.join(',')); o = n; }
  // 4. exact middle: draw fixed both ways
  for (const [rnd, lado] of [[0.1, 'antes'], [0.9, 'depois']]) {
    await js(`Math.random = () => ${rnd}; true`); const a = o[0], t = o[2];
    await arrasta(await caixa(a), async k => { const c = await caixa(t), y = c.mid - k; if (Math.abs(y - Math.round(y)) >= .5) console.log('aviso: meio não é inteiro', y); return [c.ix, y]; }, 0, { antes: async () => confere('meio exato: linha some', (await js(`getComputedStyle(document.querySelector('.arr-linha')).opacity`)) === '0') });
    const n = await L(); confere('meio exato sorteio ' + lado, lado === 'antes' ? n.indexOf(a) === n.indexOf(t) - 1 : n.indexOf(a) === n.indexOf(t) + 1, n.join(',')); o = n;
  }
  // 5. above the first / below the last
  { const a = o[3], c = await caixa(o[0]); await arrasta(await caixa(a), c.ix, c.top - 12); let n = await L(); confere('para o início', n[0] === a, n.join(',')); o = n;
    const b = o[1], z = await caixa(o[5]); await arrasta(await caixa(b), z.ix, z.bottom + 14); n = await L(); confere('para o fim', n[5] === b, n.join(',')); o = n; }
  // 6. Esc while dragging: back home, Esc never reaches the page handlers (Claude is not stopped), click swallowed after release
  { const a = o[1], c = await caixa(o[4]); const e0 = await js('window.__esc'), k0 = await js('window.__cliques'); await amostrar();
    await arrasta(await caixa(a), c.ix, c.mid + 8, { soltar: false }); await foto('3-antes-esc'); await tecla('Escape'); await espera(120); await foto('4-esc-voando'); await espera(600);
    ev('mouseUp', c.ix, c.mid + 8); await espera(400); await saltos('Esc', a);
    const n = await L(); confere('Esc volta ao lugar', n.join(',') === o.join(','), n.join(','));
    confere('Esc não chega aos outros atalhos (não para o Claude)', (await js('window.__esc')) === e0);
    confere('clique engolido depois do Esc', (await js('window.__cliques')) === k0);
    confere('nada sobrou na tela', (await js(`document.querySelectorAll('.arr-voa, .arr-linha, .arr-fant, .arr-vaga, .arr-some').length`)) === 0); }
  // 7. released outside the sidebar -> back
  { const a = o[2], c = await caixa(o[4]); await amostrar(); await arrasta(await caixa(a), c.right + 200, c.mid); await saltos('fora da barra', a); const n = await L(); confere('fora da barra volta', n.join(',') === o.join(','), n.join(',')); }
  // 8. open project: folds while carried, reopens after; with a forced redraw in the middle
  { const a = o[1], s = await caixa(a); ev('mouseDown', s.left + 18, s.iy); ev('mouseUp', s.left + 18, s.iy); await espera(500);   // the arrow opens it
    confere('projeto aberto antes', await js(`[...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('\\\\${a}')).classList.contains('aberto')`));
    await amostrar();
    await arrasta(await caixa(a), async k => { const c = await caixa(o[4]); return [c.ix, c.mid + 6 - k]; }, 0, { antes: async () => { confere('recolheu ao pegar', !(await js(`document.querySelector('.arr-vaga').closest('.grupo').classList.contains('aberto')`)));
      await js(`const b = document.querySelector('#busca'); b.dispatchEvent(new Event('input')); true`); await foto('5-aberto-no-ar'); } });
    await espera(400); await saltos('projeto aberto + redesenho', a);
    const n = await L(); confere('aberto cai no lugar', n.indexOf(a) === n.indexOf(o[4]) + 1, n.join(',')); o = n;
    confere('reabriu ao soltar', await js(`[...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('\\\\${a}')).classList.contains('aberto')`)); }
  // 9. single click still opens the project
  { const a = o[3], s = await caixa(a); ev('mouseMove', s.ix, s.iy); ev('mouseDown', s.ix, s.iy); await espera(60); ev('mouseUp', s.ix, s.iy); await espera(600);
    const t = await js(`document.querySelector('.caixa [data-acao="escolherPasta"]')?.textContent || ''`); confere('clique simples abre o projeto', t.includes(a), t);
    confere('menu Onde na ordem dele', (await js(`(() => { document.querySelector('.caixa [data-acao="escolherPasta"]').click(); const r = [...document.querySelectorAll('.menu .op[data-op] .nome')].map(x => x.firstChild.textContent).filter(Boolean).slice(0, 6).join(','); document.querySelector('.caixa [data-acao="escolherPasta"]').click(); return r; })()`)) === o.join(','), o.join(',')); }
  // 10. dark theme photos
  await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(400);
  { const a = o[0], c = await caixa(o[3]); await arrasta(await caixa(a), c.ix, c.mid + 6, { antes: () => foto('6-escuro-no-ar') }); o = await L(); await foto('7-escuro-depois'); }
  await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(300);
  // 11. saved: ini and after reloading the screen
  const ini = fs.readFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'utf8'), lin = (ini.match(/^ordem=(.*)$/m) || [])[1] || '';
  confere('ordem gravada no fcc.ini', lin.split('|').map(x => x.split(/[\\/]/).pop()).join(',') === o.join(','), lin);
  wc.reload(); await prepara(); confere('ordem continua ao reabrir', (await ordem()) === o.join(','), await ordem());
  // 12. rename keeps the position
  { const i = 2, a = o[i], s = await caixa(a); await js(`(() => { const it = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('\\\\${a}')).firstElementChild; const r = it.getBoundingClientRect(); it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 40, clientY: r.top + 10 })); document.querySelector('.menu [data-op="r"]').click(); })(); true`);
    await espera(300); await js(`document.querySelector('#renp').value = '${a}Novo'; document.querySelector('[data-acao="renProjOk"]').click(); true`); await espera(1500);
    const n = await L(); confere('renomear mantém a posição', n[i] === a + 'Novo', n.join(',')); }
  // 13. search active: no drag
  { await js(`const b = document.querySelector('#busca'); b.value = 'a'; b.dispatchEvent(new Event('input')); true`); await espera(300); const n0 = await ordem(), g = (await L())[0], c = await caixa(g);
    await arrasta(c, c.ix, c.bottom + 60); confere('com busca não arrasta', (await ordem()) === n0 && (await js(`document.querySelectorAll('.arr-voa').length`)) === 0); }
  // 14. like his hand: hold still (no move before the lift), floating sidebar, list redrawn every 100 ms
  { await js(`(() => { const b = document.querySelector('#busca'); b.value = ''; b.dispatchEvent(new Event('input')); return true; })()`); await espera(300);
    const segura = async (nome) => { const n0 = await L(), g = n0[0], c = await caixa(g); ev('mouseMove', c.ix, c.iy); await espera(40); ev('mouseDown', c.ix, c.iy); await espera(450);
      confere(nome + ': segurar parado levanta', (await js(`document.querySelectorAll('.arr-voa').length`)) === 1, JSON.stringify(await js('window.__arr.ver()')));
      const z = await caixa(n0[3]), n = 12; for (let i = 1; i <= n; i++) { ev('mouseMove', c.ix, c.iy + (z.mid + 6 - c.iy) * i / n, { modifiers: ['leftButtonDown'] }); await espera(16); }
      await espera(250); ev('mouseUp', c.ix, z.mid + 6); await espera(900); const n1 = await L(); confere(nome + ': mudou de lugar', n1.indexOf(g) === n1.indexOf(n0[3]) + 1, n1.join(',')); };
    await segura('parado');
    await js(`window.__rd = setInterval(() => { window.__arr.refazLado(); }, 100); true`); await segura('redesenhando'); await js(`clearInterval(window.__rd); true`);
    await js(`document.querySelector('.titulo [data-acao="barra"]').click(); true`); await espera(400);
    const b = await js(`(() => { const r = document.querySelector('.borda').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    ev('mouseMove', b.x + 1, b.y); await espera(40); ev('mouseMove', b.x, b.y); await espera(600);
    confere('barra flutuante apareceu', await js(`document.querySelector('#lado').classList.contains('mostra')`));
    await segura('barra flutuante');
    await js(`document.querySelector('.titulo [data-acao="barra"]').click(); true`); await espera(400); }
  console.log('erros console:', erros.length ? erros.join('\n') : 'nenhum');
  console.log(`\n${ok} ok, ${falhas.length} falhas${falhas.length ? ': ' + falhas.join(' | ') : ''}. Fotos: ${SAIDA}`);
  app.exit(falhas.length || erros.length ? 1 : 0);
});
