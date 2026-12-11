'use strict';
// Tela dividida (02/12): two conversations side by side. Real screen in test mode, Claude replaced by spies on the IPC channels.
// Uso: node ferramentas\testar-lados.js [pasta-fotos]
const path = require('path'), fs = require('fs'), os = require('os');
const ABAS = path.join(__dirname, '..');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-lados-'));
  const saida = path.resolve(process.argv[2] || path.join(ABAS, '..', 'dist', 'FCC', 'temp', 'lados'));
  fs.mkdirSync(saida, { recursive: true });
  const r = require('child_process').spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 180000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1', FCC_SAIDA: saida } });
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ, SAIDA = process.env.FCC_SAIDA;
for (const n of ['Alfa', 'Beta']) { const d = path.join(raiz, 'projects', n); fs.mkdirSync(path.join(d, 'docs'), { recursive: true }); fs.writeFileSync(path.join(d, 'CLAUDE.md'), `# ${n}\n`); }
fs.mkdirSync(path.join(raiz, 'perfil', 'dados'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'perfil', 'dados', 'fcc.ini'), 'inicio=claude\r\n');
fs.mkdirSync(path.join(raiz, 'home'), { recursive: true });
process.env.FCC_RAIZ = raiz; process.env.USERPROFILE = path.join(raiz, 'home'); process.env.HOME = path.join(raiz, 'home');
process.env.PATH = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
process.argv.push('--roteiro', 'espera:3600000');
const { app, BrowserWindow, ipcMain } = require('electron');
require(path.join(ABAS, 'main.js'));
const trocar = (canal, fn) => { try { ipcMain.removeHandler(canal); } catch { } ipcMain.handle(canal, fn); };
const CONTA = { estado: 'ok', email: 'teste@teste.t', plano: 'pro' };
trocar('conta', () => CONTA); trocar('preparar', () => ({ conta: CONTA, falhou: false })); trocar('contas', () => []); trocar('lim-uso', () => null); trocar('chat-titulo', () => '');
const S = { abrir: [], enviar: [] };
trocar('chat-abrir', (e, o) => { S.abrir.push(o); return { sessao: 'sess-' + S.abrir.length, conta: CONTA.email }; }); trocar('chat-modo', () => true);
ipcMain.removeAllListeners('chat-enviar'); ipcMain.on('chat-enviar', (e, id, txt) => S.enviar.push({ id, txt }));
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const erros = [], falhas = []; let ok = 0;
const confere = (nome, cond, info) => { if (cond) { ok++; console.log('ok   ' + nome); } else { falhas.push(nome); console.log('FALHA ' + nome + (info ? ' :: ' + info : '')); } };
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 50 && !w; i++) { await espera(200); w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && /ca[\\/]index\.html/.test(x.webContents.getURL())); }
  if (!w) { console.log('janela ca não apareceu'); app.exit(1); return; }
  const wc = w.webContents; confere('janela de teste fora da tela', w.getBounds().x < -10000, JSON.stringify(w.getBounds()));
  wc.on('console-message', (e, lv, msg, ln, src) => { if (lv >= 2) erros.push(msg + ' @' + path.basename(src || '') + ':' + ln); });
  const js = (c) => wc.executeJavaScript(c).catch(e => 'ERRO ' + e.message);
  const foto = async (nome) => { const img = await wc.capturePage(); fs.writeFileSync(path.join(SAIDA, nome + '.png'), img.toPNG()); };
  const clica = async (sel, k) => { const p = await js(`(() => { const L = [...document.querySelectorAll('.lado-conv')]; const e = (${k == null ? 'document' : `L[${k}]`}).querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) return false; wc.sendInputEvent({ type: 'mouseDown', x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 }); await espera(30); wc.sendInputEvent({ type: 'mouseUp', x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 }); await espera(300); return true; };
  const escreveManda = async (txt, k) => { await clica('#txt', k); await js(`(() => { const x = [...document.querySelectorAll('.lado-conv')][${k}].querySelector('#txt'); x.value = ${JSON.stringify(txt)}; x.dispatchEvent(new Event('input')); x.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`); };
  const termina = async (id) => { wc.send('chat:msg', id, { type: 'result', ms: 1000, uso: { ent: 10, sai: 10, novos: 10, cache: 0 } }); await espera(300); };
  const visual = () => js(`(() => { const c = document.querySelector('.centro').getBoundingClientRect(); return [document.querySelectorAll('.lado-conv').length, Math.round(c.left), Math.round(c.width)].join(','); })()`);
  await espera(2500); await js(`localStorage.setItem('ca-tour-conv', 'true'); true`); await js(`document.body.classList.contains('fixa') || document.querySelector('.titulo [data-acao="barra"]').click(); true`); await espera(400);
  const antes = await visual();
  // two conversations in Alfa and Beta
  for (const [n, txt] of [['Alfa', 'conversa A'], ['Beta', 'conversa B']]) {
    await js(`[...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('${n}')).firstElementChild.click(); true`); await espera(600);
    await js(`(() => { const x = document.querySelector('#txt'); x.value = '${txt}'; x.dispatchEvent(new Event('input')); document.querySelector('[data-acao="enviar"]').click(); return true; })()`); await espera(2600);
    await termina(S.enviar[S.enviar.length - 1].id);
  }
  const idA = S.enviar.find(x => x.txt === 'conversa A').id, idB = S.enviar.find(x => x.txt === 'conversa B').id;
  confere('um lado: aparência igual (1 lado, mesma posição)', (await visual()) === antes, antes + ' → ' + await visual());
  // "Abrir ao lado" from the conversation menu
  await js(`(() => { const i = document.querySelector('#lado .item[data-acao="abrir"][data-id="${idA}"]'); const r = i.getBoundingClientRect(); i.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 30, clientY: r.top + 8 })); document.querySelector('.menu [data-op="l"]').click(); return true; })()`); await espera(700);
  const est = () => js(`[...document.querySelectorAll('.lado-conv')].map(l => (l.classList.contains('ativo') ? '*' : '') + (l.querySelector('.c-eu')?.textContent.trim() || '-')).join(' | ')`);
  confere('abrir ao lado: dois lados, A à direita e ativa', (await est()) === 'conversa B | *conversa A', await est());
  await foto('1-dois-lados-claro');
  // send on each side goes to its own conversation
  const e0 = S.enviar.length; await escreveManda('para A', 1); await espera(2600);
  confere('lado direito manda para A', S.enviar.length === e0 + 1 && S.enviar[e0].id === idA && S.enviar[e0].txt === 'para A', JSON.stringify(S.enviar.slice(e0)));
  await escreveManda('para B', 0); await espera(2600);
  confere('clicar no lado esquerdo o ativa e manda para B', S.enviar.length === e0 + 2 && S.enviar[e0 + 1].id === idB, JSON.stringify(S.enviar.slice(e0)));
  confere('lado esquerdo ativo', (await est()).startsWith('*'), await est());
  // live: a reply arriving for the inactive side shows up there
  wc.send('chat:msg', idA, { type: 'assistant', content: [{ type: 'text', text: 'resposta viva para A' }] }); await espera(400);
  confere('lado inativo atualiza ao vivo', /resposta viva para A/.test(await js(`document.querySelectorAll('.lado-conv')[1].textContent`)));
  // 03/12: everything on the inactive side is live (timer, context, box), in both directions, without stealing selection or typing
  const lado = (k, sel) => js(`[...document.querySelectorAll('.lado-conv')][${k}].querySelector('${sel}')?.textContent || ''`);
  for (const [ativo, id] of [[0, idA], [1, idB]]) { const o = 1 - ativo; await clica('#txt', ativo); await espera(150);
    const r0 = await lado(o, '#rodape .c-trab-s'); await espera(1500); const r1 = await lado(o, '#rodape .c-trab-s');
    confere('tempo corre no lado inativo ' + o, r0 && r0 !== r1, r0 + ' → ' + r1);
    wc.send('chat:ctx', id, { max: 200000, usado: 50000, pct: 25 }); wc.send('chat:modo', id, 'plan'); await espera(300);
    const cx = await lado(o, '.caixa-rod'); confere('modo da caixa muda no lado inativo ' + o, /Planejar|Plano/.test(cx), cx);
    confere('contexto aparece no lado inativo ' + o, !!(await js(`!!document.querySelectorAll('.lado-conv')[${o}].querySelector('.ctx-chip')`)));
    confere('seleção e digitação ficam no lado ativo', await js(`(() => { const l = document.querySelectorAll('.lado-conv')[${ativo}]; return l.classList.contains('ativo') && l.contains(document.activeElement); })()`));
  }
  // 06/12: sides on different accounts → chip shows each account's remaining 5 h limit instead of context; same account → context again
  { const ag = Date.now(), uso = p => ({ t: ag, sessao: { pct: p, ate: ag + 3600000 }, semana: { pct: 10, ate: ag + 86400000 * 3 } });
    trocar('contas', () => [{ email: 'teste@teste.t', uso: uso(30) }, { email: 'outra@teste.t', uso: uso(85) }]);
    wc.send('chat:passagem', idB, { fase: 2, sessao: 'sB2', conta: 'outra@teste.t' }); await espera(300); wc.send('contas-uso'); await espera(600);
    const ch = k => js(`document.querySelectorAll('.lado-conv')[${k}].querySelector('.ctx-chip')?.textContent.trim() || ''`), c0 = await ch(0), c1 = await ch(1);
    confere('contas diferentes: cada lado mostra o limite da sua conta', /outra 15%/.test(c0) && /teste 70%/.test(c1), c0 + ' | ' + c1);
    await foto('8-limite-por-conta');
    wc.send('chat:passagem', idB, { fase: 2, sessao: 'sB3', conta: 'teste@teste.t' }); await espera(400);
    confere('mesma conta: volta o contexto', /25%/.test(await ch(0)) && !/teste/.test(await ch(0)), await ch(0));
    trocar('contas', () => []); }
  await clica('#txt', 0);
  await termina(idA); await termina(idB);
  // panel in a narrow side covers that side only
  await clica('[data-acao="painel"][data-pn="Passos"]', 1); await espera(500);
  const pn = await js(`(() => { const L = [...document.querySelectorAll('.lado-conv')], p = L[1].querySelector('.paineis').getBoundingClientRect(), l = L[1].getBoundingClientRect(), p0 = L[0].querySelector('.paineis').getBoundingClientRect(); return { cobre: Math.abs(p.left - l.left) < 2 && Math.abs(p.width - l.width) < 2 && Math.abs(p.top - l.top - 48) < 2, outro: p0.width, aba: L[1].querySelector('.pn-aba.on')?.textContent }; })()`);
  confere('lado estreito: painel cobre só aquele lado (abaixo do cabeçalho), na aba certa', pn.cobre && pn.outro <= 1 && pn.aba === 'Passos', JSON.stringify(pn)); await foto('2-painel-no-lado');
  await clica('[data-acao="painel"][data-pn="Passos"]', 1); await espera(400); confere('botão do cabeçalho fecha o painel do lado', (await js(`document.querySelectorAll('.lado-conv')[1].querySelector('.paineis').classList.contains('aberto')`)) === false);
  // divider
  const d = await js(`(() => { const r = document.querySelector('.divisoria').getBoundingClientRect(), l = document.querySelector('#lados').getBoundingClientRect(); return { x: r.left + 3, y: r.top + 200, alvo: l.left + l.width * 0.35 }; })()`);
  wc.sendInputEvent({ type: 'mouseDown', x: Math.round(d.x), y: Math.round(d.y), button: 'left', clickCount: 1 });
  for (let i = 1; i <= 10; i++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(d.x + (d.alvo - d.x) * i / 10), y: Math.round(d.y), modifiers: ['leftButtonDown'] }); await espera(16); }
  wc.sendInputEvent({ type: 'mouseUp', x: Math.round(d.alvo), y: Math.round(d.y), button: 'left', clickCount: 1 }); await espera(300);
  const pc = await js(`(() => { const l = document.querySelector('#lados').getBoundingClientRect(), a = document.querySelector('.lado-conv').getBoundingClientRect(); return Math.round(a.width / l.width * 100); })()`);
  confere('divisória arrasta (~35%)', pc >= 33 && pc <= 37, pc);
  await js(`document.querySelector('.divisoria').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`); await espera(200);
  // tema escuro + tamanhos
  await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(400); await foto('3-dois-lados-escuro');
  await js(`document.querySelector('[data-acao="tema"]').click(); true`);
  for (const t of ['min', 'max']) { await js(`window.api.tamanho('${t}'); true`); await espera(900); await foto('4-tamanho-' + t); }
  // close the active side → one side again, same look as before
  await clica('[data-acao="fecharLado"]', 0); await espera(500);
  confere('fechar lado: volta a um lado com a outra conversa', (await est()) === '*conversa A', await est());
  await js(`window.api.tamanho('min'); true`); await espera(900);
  // drag from the list onto the right half (synthetic DragEvent: same handlers as the mouse)
  const solta = (id, fx) => js(`(() => { const l = document.querySelector('#lados').getBoundingClientRect(), x = l.left + l.width * ${fx}, y = l.top + 200, dt = new DataTransfer(); dt.setData('text/fcc-conv', '${id}');
    const el = document.elementFromPoint(x, y); el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    const vis = !!document.querySelector('.solta'); el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt })); return vis; })()`);
  confere('arrastar da lista: mostra onde vai cair', await solta(idB, 0.8)); await espera(700);
  confere('arrastar para a metade direita abre ao lado', (await est()) === 'conversa A | *conversa B', await est());
  // 03/12: the clicked side is the selected one and the list loads there
  const lista = async (id) => { await js(`document.querySelector('#lado .item[data-acao="abrir"][data-id="${id}"]').click(); true`); await espera(400); };
  const pjClica = async (n) => { await js(`[...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('${n}')).firstElementChild.click(); true`); await espera(500); };
  await lista(idA); confere('lista: conversa do outro lado vem para o selecionado (trocam)', (await est()) === 'conversa B | *conversa A', await est());
  await clica('#fio', 0); confere('clicar no meio do chat esquerdo seleciona', (await est()) === '*conversa B | conversa A', await est());
  await pjClica('Alfa'); confere('clicar no projeto carrega no lado selecionado', (await est()) === '*conversa A | conversa B', await est());
  await js(`(() => { const w = document.createElement('webview'); w.id = 'wvt'; w.src = 'about:blank'; w.style.cssText = 'position:absolute;left:60px;top:120px;width:200px;height:200px;z-index:50'; document.querySelectorAll('.lado-conv')[1].appendChild(w); return true; })()`); await espera(1200);
  await js(`document.querySelector('#wvt').focus(); true`); await espera(300); confere('clicar dentro da Prévia (foco) seleciona o lado dela', (await est()) === 'conversa A | *conversa B', await est()); await js(`document.querySelector('#wvt').remove(); true`);
  const faixa = await js(`[...document.querySelectorAll('.lado-conv')].map(l => getComputedStyle(l, '::after').opacity).join()`); confere('só o lado selecionado tem a faixa', faixa === '0,1', faixa); await foto('6-selecionado');
  await js(`window.cabs = [...document.querySelectorAll('.lado-conv .cab')].map(c => c.firstElementChild); true`);
  for (let n = 0; n < 5; n++) { wc.send('chat:msg', idA, { type: 'assistant', content: [{ type: 'text', text: 'parte ' + n }] }); await espera(80); } await termina(idA);
  confere('cabeçalhos não são refeitos enquanto o Claude responde', (await js(`window.cabs.every(x => x.isConnected)`)) === true);
  await lista(idA); await lista(idB); await clica('#fio', 0); await lista(idA); confere('volta: A à esquerda', (await est()) === '*conversa A | conversa B', await est());
  // 03/12: whole project, by menu and by a real mouse drag
  await clica('[data-acao="fecharLado"]', 1); await espera(500);
  const umLado = await est();
  const menuPj = (n) => js(`(() => { const i = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('${n}')).firstElementChild; const r = i.getBoundingClientRect(); i.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 30, clientY: r.top + 8 })); document.querySelector('.menu [data-op="l"]').click(); return true; })()`);
  await menuPj('Beta'); await espera(700);
  confere('menu do projeto: abrir ao lado', umLado === '*conversa A' && (await est()) === 'conversa A | *conversa B', umLado + ' → ' + await est());
  await clica('[data-acao="fecharLado"]', 1); await espera(500);
  const g = await js(`(() => { const r = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('Beta')).firstElementChild.getBoundingClientRect(), l = document.querySelector('#lados').getBoundingClientRect(); return { x: Math.round(r.left + 80), y: Math.round(r.top + 14), ax: Math.round(l.left + l.width * .8), ay: Math.round(l.top + 200) }; })()`);
  const ordem = () => js(`[...document.querySelectorAll('#lado .grupo')].map(g => g.dataset.pj).join()`), o0 = await ordem();
  wc.sendInputEvent({ type: 'mouseDown', x: g.x, y: g.y, button: 'left', clickCount: 1 }); await espera(300);
  for (let i = 1; i <= 10; i++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(g.x + (g.ax - g.x) * i / 10), y: Math.round(g.y + (g.ay - g.y) * i / 10), modifiers: ['leftButtonDown'] }); await espera(25); }
  await espera(200); confere('arrastar projeto: mostra "Abrir ao lado"', (await js(`document.querySelector('.solta')?.textContent || ''`)) === 'Abrir ao lado'); await foto('5-arrasta-projeto');
  wc.sendInputEvent({ type: 'mouseUp', x: g.ax, y: g.ay, button: 'left', clickCount: 1 }); await espera(1200);
  confere('soltar projeto abre ao lado e não muda a ordem', (await est()) === 'conversa A | *conversa B' && (await ordem()) === o0 && !(await js(`!!document.querySelector('.solta, .arr-voa')`)), await est());
  await menuPj('Beta'); await espera(700);
  confere('projeto já na tela: o chat em uso vai para o outro lado (trocam)', (await est()) === '*conversa B | conversa A', await est());
  await clica('[data-acao="fecharLado"]', 1); await espera(500); await menuPj('Beta'); await espera(700);
  confere('um lado só: o chat em uso vai para o lado novo, o outro fica no início', (await est()) === '- | *conversa B', await est());
  await clica('.centro', 0); await pjClica('Alfa'); confere('clicar no lado vazio e escolher projeto carrega nele', (await est()) === '*conversa A | conversa B', await est());
  console.log('erros console:', erros.length ? erros.join('\n') : 'nenhum');
  console.log(`\n${ok} ok, ${falhas.length} falhas${falhas.length ? ': ' + falhas.join(' | ') : ''}. Fotos: ${SAIDA}`);
  app.exit(falhas.length || erros.length ? 1 : 0);
});
