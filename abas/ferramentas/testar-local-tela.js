'use strict';
// IA local na tela de verdade (11/12): main.js real (abrirLocal + local.js + llama-server), só as contas são falsas. Janela fora da tela.
// Uso: node ferramentas\testar-local-tela.js [pasta-fotos]
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');
const ABAS = path.join(__dirname, '..'), FERR = path.join(ABAS, '..', 'dist', 'FCC', 'ferramentas');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-loc-'));
  const saida = path.resolve(process.argv[2] || path.join(ABAS, '..', 'dist', 'FCC', 'temp', 'local-tela'));
  fs.mkdirSync(saida, { recursive: true }); fs.mkdirSync(path.join(raiz, 'ferramentas'), { recursive: true });
  for (const n of ['llama.cpp', 'modelos']) cp.execSync(`mklink /J "${path.join(raiz, 'ferramentas', n)}" "${path.join(FERR, n)}"`, { shell: 'cmd.exe', stdio: 'ignore' });
  const r = cp.spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 1800000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1', FCC_SAIDA: saida } });
  { let s = ''; for (let i = 0; i < 20; i++) { s = cp.execSync('tasklist /FI "IMAGENAME eq llama-server.exe" /NH', { encoding: 'utf8' }); if (!/llama-server/i.test(s)) break; cp.execSync('ping -n 2 127.0.0.1', { stdio: 'ignore' }); }
    console.log(/llama-server/i.test(s) ? 'FALHA servidor sobrou depois de fechar o FCC' : 'ok   servidor fechou junto com o FCC'); }
  for (const n of ['llama.cpp', 'modelos']) try { fs.rmdirSync(path.join(raiz, 'ferramentas', n)); } catch { }   // junção: apaga só o atalho
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ, SAIDA = process.env.FCC_SAIDA, PROJ = path.join(raiz, 'projects', 'Alfa');
fs.mkdirSync(path.join(PROJ, 'docs'), { recursive: true }); fs.writeFileSync(path.join(PROJ, 'CLAUDE.md'), '# Alfa\n'); fs.writeFileSync(path.join(PROJ, 'docs', 'PARADA.md'), '# PARADA Alfa\n');
fs.writeFileSync(path.join(PROJ, 'nota.txt'), 'cor favorita: azul\n');
fs.mkdirSync(path.join(raiz, 'perfil', 'dados'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'inicio=claude\r\nperm=default\r\n');
fs.mkdirSync(path.join(raiz, 'home'), { recursive: true });
process.env.FCC_RAIZ = raiz; process.env.USERPROFILE = path.join(raiz, 'home'); process.env.HOME = path.join(raiz, 'home');
process.argv.push('--roteiro', 'espera:3600000');
const { app, BrowserWindow, ipcMain } = require('electron');
require(path.join(ABAS, 'main.js'));
const trocar = (canal, fn) => { try { ipcMain.removeHandler(canal); } catch { } ipcMain.handle(canal, fn); };
const CONTA = { estado: 'ok', email: 'teste@teste.t', plano: 'pro' };
trocar('conta', () => CONTA); trocar('preparar', () => ({ conta: CONTA, falhou: false })); trocar('contas', () => [{ email: 'teste@teste.t' }]);
trocar('lim-uso', () => null); trocar('chat-titulo', () => '');
const ABRIU = []; { const orig = ipcMain._invokeHandlers && ipcMain._invokeHandlers.get && ipcMain._invokeHandlers.get('chat-abrir'); if (orig) trocar('chat-abrir', (e, o) => { ABRIU.push(o.modelo); return orig(e, o); }); }
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const erros = []; let ok = 0, falhas = 0;
const confere = (nome, cond, info) => { if (cond) { ok++; console.log('ok   ' + nome); } else { falhas++; console.log('FALHA ' + nome + (info ? ' :: ' + String(info).slice(0, 500) : '')); } };
process.on('unhandledRejection', (e) => { console.log('FALHA erro no teste: ' + (e && e.message)); app.exit(1); });   // never hang until the timeout
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 50 && !w; i++) { await espera(200); w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /ca[\\/]index\.html/.test(x.webContents.getURL())); }
  if (!w) { console.log('janela ca não apareceu'); app.exit(1); return; }
  const wc = w.webContents;
  wc.on('console-message', (e, lv, msg, ln, src) => { if (lv >= 2) erros.push(msg + ' @' + path.basename(src || '') + ':' + ln); });
  const js = (c) => wc.executeJavaScript(c).catch(e => 'ERRO ' + e.message);
  const foto = async (nome) => { const img = await wc.capturePage(); fs.writeFileSync(path.join(SAIDA, nome + '.png'), img.toPNG()); };
  const ate = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(cond)) return true; await espera(500); } return false; };
  await espera(2500);
  const escreve = (t) => js(`(() => { const x = document.querySelector('#txt'); x.value = ${JSON.stringify(t)}; x.dispatchEvent(new Event('input')); return true; })()`);
  const manda = () => js(`document.querySelector('[data-acao="enviar"]').click(); true`);
  // 1. tela nova de Alfa, escolhe IA local no seletor
  await js(`(() => { const g = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('Alfa')); g.firstElementChild.click(); return true; })()`); await espera(600);
  await js(`document.querySelector('[data-acao="modelo"]').click(); true`); await espera(300);
  confere('seletor tem "IA local"', await js(`!!document.querySelector('[data-op="mlocal"]')`));
  await js(`document.querySelector('[data-op="mlocal"]').click(); true`); await espera(300);
  confere('chip mostra IA local', /IA local/.test(await js(`document.querySelector('[data-acao="modelo"]').textContent`)), await js(`document.querySelector('[data-acao="modelo"]').textContent`));
  // SO=ferr: só a parte 3 (ferramentas do FCC), para rodar rápido
  const so = process.env.SO || '';
  if (!so) {   // SO=parada: só o salvar_parada
  // 2. pedido com edição: cartão "A IA local quer..." → permitir → arquivo muda
  await escreve('Troque "azul" por "verde" no arquivo nota.txt.'); await manda();
  const veio = await ate(`!!document.querySelector('.c-perm')`, 240000);
  confere('cartão de permissão apareceu', veio);
  const tt = await js(`document.querySelector('.c-perm .tt')?.textContent || ''`) + ' ' + await js(`document.querySelector('.c-perm')?.textContent.slice(0, 300) || ''`);
  confere('cartão é de edição (não comando)', /editar|Edit/i.test(tt) && !/comando/i.test(tt), tt); confere('cartão diz "A IA local"', /A IA local/.test(tt), tt); await foto('1-cartao');
  await js(`document.querySelector('.c-perm .c-btn.prim').click(); true`);
  const fim = await (async () => { for (let i = 0; i < 600; i++) { if (/verde/.test(fs.readFileSync(path.join(PROJ, 'nota.txt'), 'utf8'))) return true; await espera(500); } return false; })();
  confere('arquivo editado pela tela', fim, fs.readFileSync(path.join(PROJ, 'nota.txt'), 'utf8'));
  await ate(`!!document.querySelector('.c-fim')`, 600000); await espera(1000);
  await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Pular')?.click(); true`); await espera(400); await foto('2-resposta');
  const ult = await js(`(() => { const L = [...document.querySelectorAll('.c-feito, .c-ia')]; const k = L.findIndex(x => x.classList.contains('c-feito')); return L.slice(k + 1).map(x => x.textContent.trim()).join(' | '); })()`);
  confere('respondeu com texto depois da edição', ult.length > 3, ult);
  }
  // 3. (11/12) ferramentas do FCC: navegador da Prévia (sem cartão) e salvar_parada
  const http = require('http'); let pedidos = 0;
  const fins = () => js(`document.querySelectorAll('.c-fim').length`);
  if (so !== 'parada') {
  const srv = http.createServer((q, r) => { pedidos++; r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end('<title>Pagina Teste FCC</title><h1>Palavra secreta: girassol</h1>'); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const porta = srv.address().port;
  const f0 = await fins();
  await escreve(`Abra http://127.0.0.1:${porta} no navegador do FCC e me diga a palavra secreta da página.`); await manda();
  await ate(`document.querySelectorAll('.c-fim').length > ${f0}`, 600000); await espera(1000); await foto('3-navegador');
  const txt3 = await js(`[...document.querySelectorAll('.c-ia')].map(x => x.textContent).join(' ')`);
  confere('navegador do FCC abriu a página', pedidos > 0, 'pedidos=' + pedidos);
  confere('leu a palavra secreta', /girassol/i.test(txt3), txt3.slice(-300));
  confere('Prévia aberta na tela', await js(`!!document.querySelector('#prev-if, webview')`));
  srv.close();
  }
  const f1 = await fins();
  await escreve('Use a ferramenta salvar_parada: em andamento "teste", feito "trocou a cor", próximo "nada".'); await manda();
  await ate(`document.querySelectorAll('.c-fim').length > ${f1}`, 600000); await espera(500);
  const par = fs.readFileSync(path.join(PROJ, 'docs', 'PARADA.md'), 'utf8');
  confere('salvar_parada gravou', /trocou a cor/i.test(par), par);
  confere('sem chip de conta',!(await js(`!!document.querySelector('[data-acao="contaChat"]')`)));
  confere('sem erros de JS na tela', !erros.length, erros.join(' | '));
  const sobra = () => cp.execSync('tasklist /FI "IMAGENAME eq llama-server.exe" /NH', { encoding: 'utf8' });
  confere('servidor ligado durante o uso', /llama-server/i.test(sobra()));
  console.log(`${ok} ok, ${falhas} falhas. Fotos: ${SAIDA}`);
  app.quit(); await espera(500);
});
