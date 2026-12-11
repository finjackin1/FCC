'use strict';
// "Atualizar agora" with a busy conversation (03/12): first click explains and offers "Atualizar mesmo assim"; second click forces.
// Uso: node ferramentas\testar-atualizar.js
const path = require('path'), fs = require('fs'), os = require('os');
const ABAS = path.join(__dirname, '..');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-atual-'));
  const r = require('child_process').spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 90000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1' } });
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ;
fs.mkdirSync(path.join(raiz, 'projects', 'Alfa'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'projects', 'Alfa', 'CLAUDE.md'), '# Alfa\n');
fs.mkdirSync(path.join(raiz, 'perfil', 'dados'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'inicio=claude\r\n');
fs.mkdirSync(path.join(raiz, 'home'), { recursive: true });
process.env.FCC_RAIZ = raiz; process.env.USERPROFILE = path.join(raiz, 'home'); process.env.HOME = path.join(raiz, 'home');
process.argv.push('--roteiro', 'espera:3600000');
const { app, BrowserWindow, ipcMain } = require('electron');
require(path.join(ABAS, 'main.js'));
const espera = ms => new Promise(r => setTimeout(r, ms)), pedidos = [];
ipcMain.removeHandler('atualizar-agora');
ipcMain.handle('atualizar-agora', (e, f) => { pedidos.push(f); return f ? 'ok' : { depois: [{ id: 'x', pede: true }] }; });
let falhas = 0; const confere = (n, c, i) => { console.log((c ? 'ok   ' : 'FALHA ') + n + (c ? '' : ' :: ' + i)); if (!c) falhas++; };
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 50 && !w; i++) { await espera(200); w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /ca[\\/]index\.html/.test(x.webContents.getURL())); }
  if (!w) { console.log('janela não apareceu'); app.exit(1); return; }
  await espera(2500); const js = c => w.webContents.executeJavaScript(c);
  w.webContents.send('versao-pronta'); await espera(200);
  await js(`document.querySelector('.titulo .atualizar').click()`); await espera(300);
  const a = await js(`({ t: document.querySelector('.titulo .atualizar').textContent, d: document.querySelector('.titulo .atualizar').disabled, av: document.querySelector('.aviso')?.textContent || '' })`);
  confere('1º clique: explica e deixa o botão ativo', a.t === 'Atualizar mesmo assim' && !a.d && /esperando a sua resposta/.test(a.av), JSON.stringify(a));
  await js(`document.querySelector('.titulo .atualizar').click()`); await espera(300);
  confere('2º clique força', pedidos.length === 2 && !pedidos[0] && pedidos[1] === true, JSON.stringify(pedidos));
  app.exit(falhas ? 1 : 0);
});
