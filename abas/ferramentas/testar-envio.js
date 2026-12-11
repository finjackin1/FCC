'use strict';
// Hold of 2 s on every sent message (02/12): real screen in test mode (fake root), Claude replaced by spies on the IPC channels.
// Uso: node ferramentas\testar-envio.js [pasta-fotos]
const path = require('path'), fs = require('fs'), os = require('os');
const ABAS = path.join(__dirname, '..');
if (!process.versions.electron) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'fcc-env-'));
  const saida = path.resolve(process.argv[2] || path.join(ABAS, '..', 'dist', 'FCC', 'temp', 'envio'));
  fs.mkdirSync(saida, { recursive: true });
  const r = require('child_process').spawnSync(require(path.join(ABAS, 'node_modules', 'electron')), [__filename],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, timeout: 180000, env: { ...process.env, FCC_TESTE_RAIZ: raiz, FCC_TESTE_CA: '1', FCC_SAIDA: saida } });
  try { fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { }
  process.exit(r.status === null ? 1 : r.status);
}
const raiz = process.env.FCC_TESTE_RAIZ, SAIDA = process.env.FCC_SAIDA;
for (const n of ['Alfa', 'Beta']) {
  const d = path.join(raiz, 'projects', n); fs.mkdirSync(path.join(d, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), `# ${n}\n`); fs.writeFileSync(path.join(d, 'docs', 'PARADA.md'), `# PARADA ${n}\n`);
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
trocar('contas', () => [{ email: 'teste@teste.t' }, { email: 'b@teste.t' }, { email: 'c@teste.t' }]);
trocar('conta-recomendar', () => ({ rec: 'c@teste.t', sobra: 30, precisa: 40, grosseira: false, nenhuma: false, contas: [{ email: 'c@teste.t', livre: 70, lido: true }, { email: 'b@teste.t', livre: 50, lido: true }, { email: 'teste@teste.t', livre: 20, lido: true }] })); trocar('lim-uso', () => null); trocar('chat-titulo', () => '');
const S = { abrir: [], enviar: [], junto: [], fechar: [], usar: [], contaAbrir: 'teste@teste.t' };
trocar('chat-abrir', (e, o) => { S.abrir.push(o); return { sessao: 'sess-' + S.abrir.length, conta: o.conta || S.contaAbrir }; });
trocar('conta-esgotou', () => ({ email: 'b@teste.t' }));
trocar('conta-usar', (e, email) => { S.usar.push(email); CONTA.email = email; return { ok: true, conta: { ...CONTA } }; });
trocar('chat-modo', () => true); trocar('chat-junto', (e, id, txt) => { S.junto.push(txt); return { txt: 'ok' }; });
ipcMain.removeAllListeners('chat-enviar'); ipcMain.on('chat-enviar', (e, id, txt) => S.enviar.push({ id, txt }));
S.perm = []; ipcMain.removeAllListeners('chat-perm'); ipcMain.on('chat-perm', (e, id, req, r) => S.perm.push({ id, req, r }));
ipcMain.removeAllListeners('chat-fechar'); ipcMain.on('chat-fechar', (e, id) => S.fechar.push(id));
ipcMain.removeAllListeners('chat-parar'); ipcMain.on('chat-parar', () => { });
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
  await espera(2500);
  const escreve = (t) => js(`(() => { const x = document.querySelector('#txt'); x.value = ${JSON.stringify(t)}; x.dispatchEvent(new Event('input')); return true; })()`);
  const manda = () => js(`document.querySelector('[data-acao="enviar"]').click(); true`);
  const caixa = () => js(`document.querySelector('#txt')?.value ?? null`);
  const novaTela = () => js(`(() => { const g = [...document.querySelectorAll('#lado .grupo')].find(g => g.dataset.pj.endsWith('Alfa')); g.firstElementChild.click(); return true; })()`);
  const termina = async () => { const id = S.enviar[S.enviar.length - 1].id; wc.send('chat:msg', id, { type: 'result', ms: 1000, uso: { ent: 10, sai: 10, novos: 10, cache: 0 } }); await espera(300); };

  // 1. new conversation: nothing opened during the 2 s, then opens and sends once
  await novaTela(); await espera(600); await escreve('primeira mensagem'); await manda(); await espera(300);
  confere('nova: bolha aparece', (await js(`!!document.querySelector('.nova-esp .c-espera')`)) === true); await foto('1-nova-esperando');
  await espera(900); confere('nova: nada aberto em 1,2 s', S.abrir.length === 0 && S.enviar.length === 0, JSON.stringify(S));
  await espera(1300); confere('nova: abriu e mandou após 2 s', S.abrir.length === 1 && S.enviar.length === 1 && S.enviar[0].txt === 'primeira mensagem', JSON.stringify(S));
  await termina();
  // 2. existing idle conversation: waits 2 s, sends once
  const e0 = S.enviar.length; await escreve('segunda'); await manda(); await espera(300);
  confere('conversa: bolha 2 s', /2 s · clique para cancelar/.test(await js(`document.querySelector('.c-espera')?.textContent || ''`))); await foto('2-conversa-esperando');
  await espera(900); confere('conversa: nada em 1,2 s', S.enviar.length === e0);
  await espera(1200); confere('conversa: mandou após 2 s', S.enviar.length === e0 + 1 && S.enviar[e0].txt === 'segunda', JSON.stringify(S.enviar));
  await termina();
  // 3. click cancels: nothing sent, text back
  const e1 = S.enviar.length; await escreve('cancelar esta'); await manda(); await espera(500);
  await js(`document.querySelector('.c-espera').click(); true`); await espera(2200);
  confere('cancelar: nada enviado', S.enviar.length === e1, JSON.stringify(S.enviar.slice(e1)));
  confere('cancelar: texto voltou', (await caixa()) === 'cancelar esta', await caixa());
  confere('cancelar: bolha sumiu', (await js(`!!document.querySelector('.c-espera')`)) === false);
  // 4. Enter again during the 2 s: the first goes at once, the second waits
  await escreve('um'); await manda(); await espera(400); await escreve('dois'); await manda(); await espera(200);
  confere('Enter de novo: anterior vai na hora', S.enviar.length === e1 + 1 && S.enviar[e1].txt === 'um', JSON.stringify(S.enviar.slice(e1)));
  // 5. Claude working: the old 2,5 s hold is unchanged (goes as "junto")
  await espera(2500); const j0 = S.junto.length;
  await escreve('durante'); await manda(); await espera(300);
  confere('pensando: continua 2,5 s', /2,5 s · clique para editar/.test(await js(`document.querySelector('.c-espera')?.textContent || ''`)), await js(`document.querySelector('.c-espera')?.textContent || ''`));
  await espera(1900); confere('pensando: nada em 2,2 s', S.junto.length === j0);
  await espera(800); confere('pensando: foi após 2,5 s', S.junto.length === j0 + 1, JSON.stringify(S.junto));
  // 6. new conversation cancelled: no conversation, text back
  const a0 = S.abrir.length; await js(`document.querySelector('[data-acao="nova"]').click(); true`); await espera(600);
  await escreve('nova cancelada'); await manda(); await espera(400); await js(`document.querySelector('.nova-esp .c-espera').click(); true`); await espera(2300);
  confere('nova cancelada: nada aberto', S.abrir.length === a0, JSON.stringify(S.abrir.length));
  confere('nova cancelada: texto voltou', (await caixa()) === 'nova cancelada', await caixa());
  await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(300);
  await escreve('foto escuro'); await manda(); await espera(500); await foto('3-nova-escuro'); await js(`document.querySelector('.nova-esp .c-espera').click(); true`);
  await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(300);
  // 7. limit of the main account: the whole FCC switches; its chats follow, a chat of another account stays
  const id1 = S.enviar.find(x => x.txt === 'um').id;   // still "working" ('dois' went as a side question)
  await escreve('conversa parada'); await js(`document.querySelector('#txt').value = ''; true`);
  await js(`document.querySelector('[data-acao="nova"]').click(); true`); await espera(500); await escreve('parada da mesma conta'); await manda(); await espera(2600); await termina();
  const id2 = S.enviar[S.enviar.length - 1].id;
  S.contaAbrir = 'c@teste.t'; await js(`document.querySelector('[data-acao="nova"]').click(); true`); await espera(500); await escreve('outra conta'); await manda(); await espera(2600); await termina();
  const id3 = S.enviar[S.enviar.length - 1].id; S.contaAbrir = 'teste@teste.t';
  const f0 = S.fechar.length, ab0 = S.abrir.length;
  wc.send('chat:msg', id1, { type: 'limite', status: 'rejected', volta: Math.round(Date.now() / 1000) + 3600, tipo: 'five_hour' }); await espera(3500);
  const fe = S.fechar.slice(f0), ab = S.abrir.slice(ab0);
  confere('limite: FCC inteiro trocou de conta', S.usar.join() === 'b@teste.t', S.usar.join());
  confere('limite: conversas da conta fecharam (a que trabalhava e a parada)', fe.includes(id1) && fe.includes(id2), JSON.stringify(fe));
  confere('limite: conversa de outra conta ficou', !fe.includes(id3), JSON.stringify(fe));
  confere('limite: a que trabalhava reabriu na nova conta com "continue"', ab.some(o => o.id === id1 && o.conta === 'b@teste.t') && S.enviar.some(x => x.id === id1 && x.txt === 'continue'), JSON.stringify(ab));
  // 04/12: another account hitting the limit right after (inside the old 60 s gate) is still moved, to the account main.js returns
  { const ab1 = S.abrir.length; wc.send('chat:msg', id3, { type: 'limite', status: 'rejected', volta: Math.round(Date.now() / 1000) + 3600, tipo: 'five_hour' });
    wc.send('chat:msg', id3, { type: 'limite', status: 'rejected', volta: Math.round(Date.now() / 1000) + 3600, tipo: 'five_hour' }); await espera(3500);
    const ab = S.abrir.slice(ab1).filter(o => o.id === id3);
    confere('limite logo depois em outra conta: também muda (uma vez só)', ab.length === 1 && ab[0].conta === 'b@teste.t' && S.usar.join() === 'b@teste.t', JSON.stringify(ab) + ' usar=' + S.usar.join()); }
  // 8. plan in parts with notes (on the chat that moved: id1, now idle after a result)
  { await termina(); const ab = await js(`(() => { const a = [...document.querySelectorAll('#lado [data-id]')].find(x => x.dataset.id === ${JSON.stringify(String(id1))}); a?.click(); return !!a; })()`); await espera(500);
    const PLANO = '# Plano X\n\n## Resumo\n- o botão fica azul\n- some o aviso\n\n## 1. Primeiro\nExecutor: sonnet (simples)\n- faz A\n\n```\n## não é título\n```\n\n## 2. Segundo\n- faz B\n\n### 3. Terceiro\n- faz C';
    const pede = (req) => { wc.send('chat:perm', id1, { req, tool: 'ExitPlanMode', input: { plan: PLANO } }); return espera(500); };
    await pede('p1');
    confere('plano: abriu a conversa', ab);
    { const tx = await js(`[...document.querySelectorAll('.pl-parte')].map(x => x.textContent).join('|')`); confere('plano: mostra só o Resumo', /botão fica azul/.test(tx) && /some o aviso/.test(tx) && !/Primeiro|faz A|Executor/.test(tx), tx); }
    confere('plano: um botão por tópico do Resumo', await js(`document.querySelectorAll('.pl-top .pl-lapis').length`) === 2);
    await js(`document.querySelectorAll('.pl-lapis')[1].click(); true`); await espera(200);
    confere('plano: lápis abre a nota com foco', await js(`document.activeElement?.matches('textarea[data-nota]')`));
    wc.insertText('trocar B por D'); await espera(300);
    confere('plano: botão vira Enviar notas', /Enviar notas/.test(await js(`document.querySelector('.c-perm .c-btn.prim').textContent`)));
    confere('plano: foco continua na nota depois de redesenhar', await js(`document.activeElement?.matches('textarea[data-nota]')`));
    await foto('4-plano-nota'); await js(`document.querySelector('[data-acao="tema"]').click(); true`); await espera(300); await foto('5-plano-nota-escuro'); await js(`document.querySelector('[data-acao="tema"]').click(); true`);
    await js(`document.querySelector('.c-perm .c-btn.prim').click(); true`); await espera(300);
    const r1 = S.perm.find(x => x.req === 'p1');
    confere('plano: notas voltam como negação com a parte', r1 && r1.r.acao === 'negar' && /Resposta ao tópico "some o aviso": trocar B por D/.test(r1.r.msg), JSON.stringify(r1));
    await pede('p2'); await js(`document.querySelectorAll('.c-perm .c-btn.prim')[0].click(); true`); await espera(300);
    const r2 = S.perm.find(x => x.req === 'p2'); confere('plano: sem notas = aprovado', r2 && r2.r.acao === 'cadeia' && !r2.r.conta, JSON.stringify(r2));
    // recommendation line (2 accounts) + chip choosing the account that executes
    await pede('p3'); const lin = await js(`document.querySelector('.c-perm:last-of-type .pl-conta')?.textContent || document.querySelector('.pl-conta')?.textContent || ''`);
    confere('plano: linha da conta recomendada', /Quem faz: Sonnet/.test(lin) && /Conta: b/.test(lin) && /Recomendada: c \(sobra ~30% das 5 h\)/.test(await js(`document.querySelector('.pl-conta [data-acao="plConta"]').title`)), lin);
    await foto('6-plano-conta');
    await js(`document.querySelector('.pl-conta [data-acao="plConta"]').click(); true`); await espera(300);
    await js(`document.querySelector('.menu .op[data-op="c@teste.t"]').click(); true`); await espera(300);
    await js(`document.querySelector('.c-perm .c-btn.prim').click(); true`); await espera(300);
    const r3 = S.perm.find(x => x.req === 'p3'); confere('plano: aprovar leva a conta escolhida', r3 && r3.r.conta === 'c@teste.t', JSON.stringify(r3)); }
  console.log('erros console:', erros.length ? erros.join('\n') : 'nenhum');
  console.log(`\n${ok} ok, ${falhas.length} falhas${falhas.length ? ': ' + falhas.join(' | ') : ''}. Fotos: ${SAIDA}`);
  app.exit(falhas.length || erros.length ? 1 : 0);
});
