'use strict';
// Prévia (02/12): expand over the FCC, open in its own window with the same session; navegador_* page follows the window.
// Uso: node ferramentas\testar-previa.js [pasta-fotos]
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const ABAS = path.join(__dirname, '..');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-prev-'));
  const saida = path.resolve(process.argv[2] || path.join(ABAS, '..', 'dist', 'FCC', 'temp', 'previa'));
  fs.mkdirSync(saida, { recursive: true });
  const r = require('child_process').spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 120000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1', FCC_SAIDA: saida } });
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ, SAIDA = process.env.FCC_SAIDA;
{ const d = path.join(raiz, 'projects', 'Alfa'); fs.mkdirSync(path.join(d, 'docs'), { recursive: true }); fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# Alfa\n'); }
fs.mkdirSync(path.join(raiz, 'perfil', 'dados'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'inicio=claude\r\n');
fs.mkdirSync(path.join(raiz, 'home'), { recursive: true });
process.env.FCC_RAIZ = raiz; process.env.USERPROFILE = path.join(raiz, 'home'); process.env.HOME = path.join(raiz, 'home');
process.env.PATH = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
process.argv.push('--roteiro', 'espera:3600000');
const { app, BrowserWindow, ipcMain, session } = require('electron');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');   // off-screen test windows keep painting
require(path.join(ABAS, 'main.js'));
const NAV = require(path.join(ABAS, 'navegador.js'));
const trocar = (canal, fn) => { try { ipcMain.removeHandler(canal); } catch { } ipcMain.handle(canal, fn); };
const CONTA = { estado: 'ok', email: 'teste@teste.t', plano: 'pro' };
trocar('conta', () => CONTA); trocar('preparar', () => ({ conta: CONTA, falhou: false })); trocar('contas', () => []); trocar('lim-uso', () => null); trocar('chat-titulo', () => '');
trocar('chat-abrir', () => ({ sessao: 's1', conta: CONTA.email })); trocar('chat-modo', () => true);
ipcMain.removeAllListeners('chat-enviar'); ipcMain.on('chat-enviar', () => { });
// page: first visit sets a cookie (the "login"); every page shows the cookie it sees
const srv = http.createServer((q, r) => { const ck = q.headers.cookie || ''; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...(q.url === '/entrar' ? { 'set-cookie': 'login=ok; Max-Age=3600; Path=/' } : {}) });
  r.end(`<title>Pag ${q.url}</title><body style="font:20px sans-serif;background:#eef"><h1 id="c">cookie: ${ck || 'nenhum'}</h1></body>`); });
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const erros = [], falhas = []; let ok = 0;
const confere = (nome, cond, info) => { if (cond) { ok++; console.log('ok   ' + nome); } else { falhas.push(nome); console.log('FALHA ' + nome + (info ? ' :: ' + info : '')); } };
app.whenReady().then(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port;
  let w; for (let i = 0; i < 50 && !w; i++) { await espera(200); w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /ca[\\/]index\.html/.test(x.webContents.getURL())); }
  if (!w) { console.log('janela ca não apareceu'); app.exit(1); return; }
  const wc = w.webContents;
  wc.on('console-message', (e, lv, msg, ln, src) => { if (lv >= 2) erros.push(msg + ' @' + path.basename(src || '') + ':' + ln); });
  const js = (c) => wc.executeJavaScript(c).catch(e => 'ERRO ' + e.message);
  const foto = async (nome, x = wc) => { const img = await x.capturePage(); fs.writeFileSync(path.join(SAIDA, nome + '.png'), img.toPNG()); return img; };
  await espera(2500);
  await js(`[...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('Alfa')).firstElementChild.click(); true`); await espera(600);
  await js(`(() => { const x = document.querySelector('#txt'); x.value = 'oi'; x.dispatchEvent(new Event('input')); document.querySelector('[data-acao="enviar"]').click(); return true; })()`); await espera(3000);
  await js(`document.querySelector('#cab [data-pn="Prévia"]').click(); true`); await espera(800);
  await js(`(() => { const u = document.querySelector('#prev-url'); u.value = '${base}/entrar'; u.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`); await espera(1500);
  const painelWc = NAV.atual(); confere('painel: página do navegador = webview', painelWc && painelWc.getType() === 'webview', painelWc && painelWc.getType());
  await painelWc.loadURL(base + '/entrar').catch(() => { }); await espera(500);
  const t0 = painelWc.getURL() + ' | ' + (await session.fromPartition('persist:previa').cookies.get({}).then(c => c.map(x => x.name + '=' + x.value).join(';'))); confere('painel: entrou (cookie gravado)', /\/entrar \| login=ok/.test(t0), t0);
  // expand
  await js(`document.querySelector('.prev-barra [data-acao="prevGrande"]').click(); true`); await espera(400);
  const r = await js(`(() => { const p = document.querySelector('.paineis').getBoundingClientRect(), v = document.querySelector('#prev-if').getBoundingClientRect(); return { w: p.width, h: p.height, vw: v.width, iw: innerWidth, ih: innerHeight }; })()`);
  confere('expandir: ocupa a área do FCC', r.w === r.iw && r.h === r.ih - 40 && r.vw > r.iw - 40, JSON.stringify(r)); await foto('1-expandida');
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await espera(50); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await espera(400);
  confere('Esc volta ao painel', (await js(`document.querySelector('.paineis').getBoundingClientRect().width`)) === 460); await foto('2-painel');
  // separate window
  await js(`(() => { const u = document.querySelector('#prev-url'); u.value = '${base}/depois'; return true; })()`);
  await js(`document.querySelector('.prev-barra [data-acao="prevJanela"]').click(); true`); await espera(2000);
  const J = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /Prévia · FCC/.test(x.getTitle()));
  confere('janela: abriu', !!J);
  if (J) {
    const txt = await J.webContents.executeJavaScript(`document.querySelector('#c').textContent`).catch(e => e.message);
    confere('janela: mesma sessão (login mantido)', txt === 'cookie: login=ok', txt);
    confere('janela: navegador_* usam a janela', NAV.atual() === J.webContents);
    const img = await foto('3-janela', NAV.atual()); confere('janela: foto da página funciona', img && img.getSize().width > 100);
    J.close(); await espera(800);
    confere('fechou: volta ao painel', NAV.atual() === painelWc);
    const img2 = await NAV.atual().capturePage(); confere('painel: foto funciona', img2.getSize().width > 100);
  }
  console.log('erros console:', erros.length ? erros.join('\n') : 'nenhum');
  console.log(`\n${ok} ok, ${falhas.length} falhas${falhas.length ? ': ' + falhas.join(' | ') : ''}. Fotos: ${SAIDA}`);
  srv.close(); app.exit(falhas.length || erros.length ? 1 : 0);
});
