// IA local (11/12/2026, pedido dele; plano docs\contexto\plano-ia-offline.md, fontes em docs\contexto\ia-offline.md).
// llama.cpp oficial (Vulkan) + Qwen3.5 9B heretic, falando a API OpenAI do llama-server. Sem Claude Code: laço de ferramentas próprio,
// que devolve mensagens no MESMO formato do Agent SDK (stream_event, assistant, user, result) → main.js e a tela não mudam.
// Instruções mínimas (sem memórias, sem regras de outras conversas). Permissões = mesmo canUseTool do Claude (pedirPerm do main.js).
'use strict';
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const net = require('net');
const crypto = require('crypto');

module.exports = function (dep) {   // dep = { exe, modelos, conversas, pidArq, logApp, escopo(tool,input), ctx }
  const CTX = dep.ctx || 16384;
  // ---------- servidor (um só para todas as conversas locais) ----------
  let SRV = null, SUBINDO = null, OCIOSO = null, EM_USO = 0;
  const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  function matarSobra() {   // FCC travou/fechou sem desligar: o llama-server dele fica órfão (Node não tem Job Object)
    try { const pid = parseInt(fs.readFileSync(dep.pidArq, 'utf8'), 10); if (pid && vivo(pid)) cp.execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { }
    try { fs.unlinkSync(dep.pidArq); } catch { }
  }
  matarSobra();
  function modeloArq() {
    const esc = path.join(dep.modelos, 'escolhido.txt');
    try { const n = fs.readFileSync(esc, 'utf8').trim(); if (n && fs.existsSync(path.join(dep.modelos, n))) return path.join(dep.modelos, n); } catch { }
    let L = []; try { L = fs.readdirSync(dep.modelos).filter(f => /\.gguf$/i.test(f)); } catch { }
    const f = L.find(x => /Q4_K_M/i.test(x)) || L[0]; return f ? path.join(dep.modelos, f) : null;
  }
  // 11/12 (medido no PC dele: só 2,6 de 6 GB na placa, resto na memória compartilhada → escrita 4 tok/s): no AMD+Windows o llama.cpp
  // lê memória livre errada (github.com/ggml-org/llama.cpp/issues/30250) e -ngl 99 força tudo na placa. Agora: --fit (padrão do
  // llama-server) decide quantas camadas cabem, com a margem corrigida = (livre que ele acha − livre real do Windows) + 1 GB.
  const execTxt = (exe, a) => new Promise(ok => cp.execFile(exe, a, { windowsHide: true, timeout: 20000 }, (e, so, se) => ok(String(so || '') + String(se || ''))));
  async function margemVram() {
    try {
      const [lista, usado] = await Promise.all([execTxt(dep.exe, ['--list-devices']),
        execTxt('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object DedicatedUsage -Maximum).Maximum'])]);
      const m = /\((\d+) MiB, (\d+) MiB free\)/.exec(lista), u = parseInt(usado.trim(), 10);
      if (!m || !(u >= 0)) return null;
      const total = +m[1], acha = +m[2], real = total - Math.round(u / 1048576);
      return { margem: Math.max(1024, acha - real + 1024), real, total };
    } catch { return null; }
  }
  const portaLivre = () => new Promise((ok, erro) => { const s = net.createServer(); s.unref(); s.on('error', erro); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  async function garantir() {
    clearTimeout(OCIOSO);
    if (SRV && vivo(SRV.pid)) return SRV.url;
    if (SUBINDO) return SUBINDO;
    SUBINDO = (async () => {
      if (!fs.existsSync(dep.exe)) throw new Error('O motor da IA local (llama.cpp) não está na pasta de ferramentas do FCC.');
      const m = modeloArq(); if (!m) throw new Error('Nenhum modelo da IA local baixado ainda (pasta ferramentas\\modelos).');
      const [porta, vram] = await Promise.all([portaLivre(), margemVram()]), url = `http://127.0.0.1:${porta}`;
      // --jinja: chamadas de ferramenta estruturadas; --reasoning-format none: bug do 9B que põe a chamada dentro do pensamento
      // (github.com/ggml-org/llama.cpp/issues/20837); -np 1: o padrão reserva memória para 4 conversas ao mesmo tempo
      // -fa + KV q8_0 (11/12, medido): 4B cai de 3223 para 2986 MiB na placa
      const args = ['-m', m, '--jinja', '--reasoning-format', 'none', '-c', String(CTX), '-np', '1', '-fa', 'on', '-ctk', 'q8_0', '-ctv', 'q8_0', '--host', '127.0.0.1', '--port', String(porta)];
      if (vram) { args.push('-fitt', String(vram.margem)); dep.logApp(`IA local: placa ${vram.total} MiB, livre de verdade ${vram.real} MiB, margem ${vram.margem}`); }
      const p = cp.spawn(dep.exe, args, { cwd: path.dirname(dep.exe), stdio: 'ignore', windowsHide: true });
      let morreu = null; p.on('exit', (c) => { morreu = c; if (SRV && SRV.pid === p.pid) SRV = null; });
      try { fs.writeFileSync(dep.pidArq, String(p.pid)); } catch { }
      for (let i = 0; i < 720 && morreu == null; i++) {   // até 3 min (modelo grande lendo do disco)
        await new Promise(r => setTimeout(r, 250));
        try { const r = await fetch(url + '/health', { signal: AbortSignal.timeout(1000) }); if (r.ok) { SRV = { pid: p.pid, url, modelo: path.basename(m) }; dep.logApp('IA local: servidor ligado (' + path.basename(m) + ')'); return url; } } catch { }
      }
      try { p.kill(); } catch { }
      throw new Error(morreu != null ? 'O motor da IA local fechou ao abrir (código ' + morreu + ').' : 'O motor da IA local demorou demais para abrir.');
    })();
    try { return await SUBINDO; } finally { SUBINDO = null; }
  }
  function parar() { clearTimeout(OCIOSO); const s = SRV; SRV = null; if (s) { try { cp.execFileSync('taskkill', ['/PID', String(s.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { } dep.logApp('IA local: servidor desligado'); } try { fs.unlinkSync(dep.pidArq); } catch { } }
  const soltar = () => { EM_USO = Math.max(0, EM_USO - 1); clearTimeout(OCIOSO); if (!EM_USO) OCIOSO = setTimeout(parar, 15 * 60000); };   // 15 min sem uso: libera a placa

  // ---------- conversas salvas ----------
  const arq = (s) => path.join(dep.conversas, String(s).replace(/[^\w-]/g, '') + '.json');
  const ler = (s) => { try { return JSON.parse(fs.readFileSync(arq(s), 'utf8')); } catch { return null; } };
  const gravar = (s, j) => { try { fs.mkdirSync(dep.conversas, { recursive: true }); fs.writeFileSync(arq(s), JSON.stringify(j)); } catch (e) { dep.logApp('IA local gravar: ' + e.message); } };
  const historico = (s) => { const j = ler(s); return j ? j.tela : null; };
  const corta = (t, n) => (t = String(t == null ? '' : t)).length > n ? t.slice(0, n) + `\n… (cortado: mais ${t.length - n} caracteres)` : t;

  // ---------- ferramentas (poucas e curtas: modelo pequeno se perde com muitas; nomes iguais aos do Claude = tela desenha igual) ----------
  const F = (name, description, props, req) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties: props, required: req } } });
  const S = (d) => ({ type: 'string', description: d }), N = (d) => ({ type: 'integer', description: d });
  const TOOLS = [
    F('Read', 'Lê um arquivo (linhas numeradas) ou lista uma pasta.', { file_path: S('caminho'), offset: N('linha inicial (opcional)'), limit: N('quantas linhas (opcional)') }, ['file_path']),
    F('Edit', 'Troca um trecho exato de um arquivo. Leia antes. old_string vazio cria um arquivo novo.', { file_path: S('caminho'), old_string: S('trecho atual, exato e único'), new_string: S('trecho novo') }, ['file_path', 'old_string', 'new_string']),
    F('PowerShell', 'Roda um comando do Windows PowerShell 5.1. Começa na pasta do projeto; depois de cd/Set-Location a pasta nova vale para os próximos comandos (não repita o cd). Para mudar arquivos use Edit, nunca o PowerShell.', { command: S('comando'), description: S('o que faz, em poucas palavras') }, ['command']),
    F('WebSearch', 'Pesquisa na internet. Se uma busca não ajudar, mude as palavras, use inglês, "site:" ou outro lugar.', { query: S('o que procurar'), onde: S('opcional: bing, brave, duckduckgo ou wikipedia') }, ['query']),
    F('WebFetch', 'Abre uma página e devolve o texto dela.', { url: S('endereço http(s)') }, ['url']),
  ];
  const PLANO = F('ExitPlanMode', 'Mostra o plano pronto para o usuário aprovar.', { plan: S('o plano, começando por "## Resumo"') }, ['plan']);
  const REQ = Object.fromEntries([...TOOLS, PLANO].map(t => [t.function.name, t.function.parameters.required]));
  const abs = (dir, f) => path.resolve(dir, String(f || ''));
  // log 12/12: ela chutava um caminho errado e tentava o mesmo 6 vezes (o arquivo estava em outra pasta do projeto) → o erro diz onde está
  function ondeEsta(f, raizes) {
    let pai = path.dirname(f); while (pai !== path.dirname(pai) && !fs.existsSync(pai)) pai = path.dirname(pai);
    const rz = [...new Set(raizes.filter(Boolean).map(r => path.resolve(r)))], dentro = (a, b) => { const r = path.relative(b, a); return !r.startsWith('..') && !path.isAbsolute(r); };
    // log 12/12 (vodka): errou um arquivo dentro de A:\Downloads\vodka-win64 e a busca nos projetos sugeriu o main.rs de OUTRO projeto →
    // procura só na parte do caminho que existe; nos projetos só quando essa parte é a raiz do disco ou fica acima deles
    const base = pai !== path.dirname(pai) && !rz.some(r => dentro(r, pai)) ? [pai] : rz;
    const nome = path.basename(f).toLowerCase(), achou = [], fila = base.slice(); let vistos = 0;
    while (fila.length && achou.length < 20 && vistos < 30000) {
      const d = fila.shift(); let L = []; try { L = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
      for (const x of L) { vistos++; const p = path.join(d, x.name);
        if (x.isDirectory()) { if (!/^(node_modules|\.git|target|bin|obj)$/i.test(x.name)) fila.push(p); } else if (x.name.toLowerCase() === nome) achou.push(p); }
    }
    const fim = (p) => { const a = p.toLowerCase().split(/[\\/]/).reverse(), b = f.toLowerCase().split(/[\\/]/).reverse(); let k = 0; while (k < a.length && a[k] === b[k]) k++; return k; };
    if (achou.length) return `. Esse arquivo está em: ${achou.sort((x, y) => fim(y) - fim(x)).slice(0, 3).join(' | ')} (use esse caminho)`;
    let tem = []; try { tem = fs.readdirSync(pai, { withFileTypes: true }).map(x => x.name + (x.isDirectory() ? '\\' : '')); } catch { }
    return `. Não há nenhum ${path.basename(f)} em ${pai}. Essa pasta tem: ${tem.slice(0, 40).join(', ') || '(vazia)'}${tem.length > 40 ? ` … (+${tem.length - 40})` : ''}. Escolha um destes; não invente nomes`;
  }
  function ferrRead(a, dir, est) {
    const f = abs(dir, a.file_path);
    if (!fs.existsSync(f)) throw new Error('não existe: ' + f + ondeEsta(f, [est && est.pasta, dir]));
    if (fs.statSync(f).isDirectory()) return fs.readdirSync(f, { withFileTypes: true }).slice(0, 300).map(x => x.name + (x.isDirectory() ? '\\' : '')).join('\n') || '(pasta vazia)';
    const L = fs.readFileSync(f, 'utf8').split(/\r?\n/), i0 = Math.max(1, parseInt(a.offset, 10) || 1), n = Math.max(1, Math.min(parseInt(a.limit, 10) || 400, 2000));
    const parte = L.slice(i0 - 1, i0 - 1 + n), out = parte.map((l, k) => String(i0 + k).padStart(5) + '\t' + l).join('\n');
    // o que foi lido (para não deixar ler de novo o mesmo trecho que ainda está na conversa)
    if (est) est.lido = { f: f.toLowerCase(), mt: fs.statSync(f).mtimeMs, i0, i1: i0 - 1 + (out.length > 12000 ? out.slice(0, 12000).split('\n').length - 1 : parte.length), tot: L.length };
    return corta(out, 12000) + (i0 - 1 + n < L.length ? `\n(arquivo tem ${L.length} linhas; use offset para ler mais)` : '');
  }
  function ferrEdit(a, dir) {
    const f = abs(dir, a.file_path), velho = String(a.old_string), novo = String(a.new_string);
    if (!velho) { if (fs.existsSync(f)) throw new Error('arquivo já existe; para mudar, passe old_string'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, novo); return 'criado: ' + f; }
    if (!fs.existsSync(f)) throw new Error('não existe: ' + f);
    const t = fs.readFileSync(f, 'utf8'), crlf = t.includes('\r\n') && !velho.includes('\r\n');
    const v = crlf ? velho.replace(/\n/g, '\r\n') : velho, nv = crlf ? novo.replace(/\n/g, '\r\n') : novo, n = t.split(v).length - 1;
    if (!n) throw new Error('old_string não encontrado (leia o arquivo de novo e copie o trecho exato)');
    if (n > 1) throw new Error(`old_string aparece ${n} vezes; inclua mais linhas para ficar único`);
    fs.writeFileSync(f, t.replace(v, () => nv)); return 'editado: ' + f;
  }
  // 11/12 (log dele): o Windows PowerShell 5.1 não aceita "&&" (o modelo insistia em "cd X && git ...") e cada comando era um processo novo,
  // então "cd" não valia para o próximo (ela repetia cd sem fim) e acentos saíam quebrados. Agora: "&&" vira "; if ($?) { }",
  // a pasta final de cada comando fica guardada na conversa (est.pasta) e a saída é UTF-8.
  const semE = (c) => {   // && fora de aspas
    const s = String(c), p = []; let q = null, ini = 0;
    for (let i = 0; i < s.length; i++) { const ch = s[i]; if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '&' && s[i + 1] === '&') { p.push(s.slice(ini, i)); ini = i + 2; i++; } }
    p.push(s.slice(ini)); return p[0] + p.slice(1).map(x => '; if ($?) { ' + x).join('') + ' }'.repeat(p.length - 1); };
  const deClixml = (t) => !/^#< CLIXML/.test(t.trimStart()) ? t : [...t.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map(m => m[1]).join('')   // erros vêm em XML com -EncodedCommand
    .replace(/_x000D_/g, '').replace(/_x000A_/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const MARCA = '@@PASTA-FCC@@';
  function ferrPS(a, dir, sinal, est) {
    est = est || {}; const onde = est.pasta && fs.existsSync(est.pasta) ? est.pasta : dir;
    const cmd = '$OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = "SilentlyContinue"; $LASTEXITCODE = 0\n' + semE(a.command) +
      `\n$__ok = $?; $__c = $LASTEXITCODE; "${MARCA}" + $__ok + "|" + $__c + "|" + (Get-Location).ProviderPath`;
    return new Promise((ok) => {   // -EncodedCommand: sem isso as barras e aspas do comando se perdiam no caminho
      const p = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { cwd: onde, windowsHide: true });
      let out = '', err = ''; const pega = (d) => { out += d; if (out.length > 40000) out = out.slice(-40000); };
      p.stdout.on('data', pega); p.stderr.on('data', (d) => { err += d; if (err.length > 40000) err = err.slice(-40000); });
      const mata = () => { try { cp.execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => { }); } catch { } };
      let parado = '';
      const t = setTimeout(() => { parado = '\n(parado: passou de 2 min)'; mata(); }, 120000);
      if (sinal) sinal.addEventListener('abort', mata);
      p.on('error', (e) => { clearTimeout(t); ok('erro: ' + e.message); });
      p.on('close', (c) => { clearTimeout(t);
        const k = out.lastIndexOf(MARCA); let aviso = parado;
        if (k >= 0) { const [okPS, cod, ...pp] = out.slice(k + MARCA.length).trim().split('|'), nova = pp.join('|'); out = out.slice(0, k);
          if (!c && cod && cod !== '0') c = Number(cod) || 1; if (!c && okPS === 'False') aviso += '\n(o último comando falhou)';
          if (nova && path.resolve(nova) !== path.resolve(onde)) aviso += `\n(pasta atual agora: ${nova}; vale para os próximos comandos)`; if (nova) est.pasta = nova; }
        out = (out.trim() + '\n' + deClixml(err).trim()).trim();
        ok((corta(out, 8000) || '(sem saída)') + (c ? `\n(código de saída ${c})` : '') + aviso); });
    });
  }
  const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' };
  const semTags = (h) => String(h).replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  // sem conta nem chave. 11/12: DuckDuckGo passou a devolver captcha (202 "anomaly") para este PC → tenta Bing, depois DuckDuckGo
  async function buscaBing(q, sinal) {
    const h = await (await fetch('https://www.bing.com/search?setlang=pt-BR&q=' + encodeURIComponent(q), { headers: UA, signal: sinal })).text(), R = [];
    for (const b of h.split('<li class="b_algo"').slice(1)) {
      const m = /<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b); if (!m) continue;
      let u = m[1].replace(/&amp;/g, '&'); const c = /[?&]u=a1([^&]+)/.exec(u);
      if (c) try { u = Buffer.from(c[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { }
      const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(b);
      R.push({ t: semTags(m[2]), u, s: p ? semTags(p[1]).replace(/\s*…?\s*Leia mais$/, '…') : '' }); if (R.length >= 8) break;
    }
    return R;
  }
  async function buscaDdg(q, sinal) {
    const h = await (await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { headers: UA, signal: sinal })).text(), R = [];
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
    let m; while ((m = re.exec(h)) && R.length < 8) { let u = m[1].replace(/&amp;/g, '&'); const k = /[?&]uddg=([^&]+)/.exec(u); if (k) u = decodeURIComponent(k[1]); if (/duckduckgo\.com\/y\.js/.test(u)) continue;
      R.push({ t: semTags(m[2]), u, s: m[3] ? semTags(m[3]) : '' }); }
    return R;
  }
  async function buscaBrave(q, sinal) {   // endereço real fica atrás de /go/v1; o <cite> mostra "https:// site › a › b"
    const h = await (await fetch('https://search.brave.com/search?q=' + encodeURIComponent(q), { headers: UA, signal: sinal })).text(), R = [];
    for (const b of h.split('data-type="web"').slice(1)) {
      const c = /<cite[^>]*>([\s\S]*?)<\/cite>/.exec(b), t = /search-snippet-title[^>]*title="([^"]*)"/.exec(b), d = /class="content [^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(b);
      if (!c || !t) continue;
      R.push({ t: semTags(t[1]), u: semTags(c[1]).replace(/\s*›\s*/g, '/').replace(/\s+/g, ''), s: d ? semTags(d[1]).slice(0, 300) : '' }); if (R.length >= 8) break;
    }
    return R;
  }
  async function buscaWiki(q, sinal) {
    const j = await (await fetch('https://pt.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=6&srsearch=' + encodeURIComponent(q), { headers: UA, signal: sinal })).json();
    return ((j.query && j.query.search) || []).map(r => ({ t: r.title, u: 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(r.title.replace(/ /g, '_')), s: semTags(r.snippet) }));
  }
  // 11/12 (pedido dele): busca que devolve o MESMO resultado 4 vezes → o FCC muda sozinho de lugar e manda a IA mudar de jeito
  const LUGARES = { bing: buscaBing, brave: buscaBrave, duckduckgo: buscaDdg, wikipedia: buscaWiki };
  const ORDEM = ['bing', 'brave', 'duckduckgo', 'wikipedia'];
  const texto = (R) => R.map((r, i) => `${i + 1}. ${r.t}\n   ${r.u}${r.s ? '\n   ' + r.s : ''}`).join('\n');
  async function ferrBusca(a, sinal, est) {
    est = est || {}; est.lista = est.lista || [];   // lista = [{ sites: Set, vezes }]
    const q = String(a.query || ''), pedido = ORDEM.includes(String(a.onde || '').toLowerCase()) ? String(a.onde).toLowerCase() : null;
    const tenta = async (nome) => { try { return await LUGARES[nome](q, sinal); } catch (e) { if (sinal && sinal.aborted) throw e; return []; } };
    // "mesmo resultado" = mesmos sites (a ordem do Bing muda a cada vez): metade ou mais dos endereços em comum; vazio = mesma frase
    const sites = (R) => new Set(R.length ? R.map(r => r.u.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#]+$/, '')) : ['vazio:' + q.toLowerCase().replace(/\s+/g, ' ').trim()]);
    const achar = (S) => est.lista.find(e => { let c = 0; for (const x of S) if (e.sites.has(x)) c++; return c * 2 >= Math.min(S.size, e.sites.size); });
    let lugar = null, R = [];
    for (const n of pedido ? [pedido, ...ORDEM.filter(x => x !== pedido)] : ORDEM) { R = await tenta(n); if (R.length) { lugar = n; break; } }
    const S = sites(R); let e = achar(S); if (!e) { e = { sites: S, vezes: 0 }; est.lista.push(e); } const vezes = ++e.vezes;
    if (vezes < 4) return R.length ? `(busca: ${lugar})\n` + texto(R) : 'A pesquisa não trouxe resultado em nenhum lugar (bing, brave, duckduckgo, wikipedia). Mude as palavras (mais curtas, em inglês) ou abra um site direto com WebFetch.';
    // 4ª vez igual: procura em outro lugar que dê algo diferente
    for (const n of ORDEM.filter(x => x !== lugar)) {
      const R2 = await tenta(n); if (!R2.length || achar(sites(R2))) continue;
      est.lista.push({ sites: sites(R2), vezes: 1 });
      return `(AVISO: a busca deu o mesmo resultado ${vezes} vezes em ${lugar || 'todos'}; procurei em ${n}. Na próxima, mude o jeito: outras palavras, em inglês, "site:" de um site certo, ou abra uma página com WebFetch.)\n` + texto(R2);
    }
    return `PARE de repetir: esta busca deu o mesmo resultado ${vezes} vezes e nenhum outro lugar trouxe algo novo. Mude o jeito agora: palavras bem diferentes, em inglês, "site:github.com" / "site:reddit.com", ou abra direto com WebFetch uma página dos resultados que já tem.`;
  }
  async function ferrPagina(a, sinal) {
    const u = String(a.url); if (!/^https?:\/\//i.test(u)) throw new Error('url precisa começar com http:// ou https://');
    const r = await fetch(u, { headers: UA, signal: sinal, redirect: 'follow' }); const t = await r.text();
    return `(${r.status}) ` + corta(/html/i.test(r.headers.get('content-type') || '') ? semTags(t) : t, 8000);
  }
  async function rodar(nome, a, dir, sinal, est) {
    if (nome === 'Read') return ferrRead(a, dir, est);
    if (nome === 'Edit') return ferrEdit(a, dir);
    if (nome === 'PowerShell') return ferrPS(a, dir, sinal, est);
    if (nome === 'WebSearch') return ferrBusca(a, sinal, est);
    if (nome === 'WebFetch') return ferrPagina(a, sinal);
    throw new Error('ferramenta desconhecida: ' + nome);
  }

  // ---------- chamada ao servidor ----------
  async function completar(url, corpo, sinal, cada) {   // stream SSE da API OpenAI do llama-server
    const r = await fetch(url + '/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corpo, stream: true, stream_options: { include_usage: true } }), signal: sinal });
    if (!r.ok) throw new Error('motor respondeu ' + r.status + ': ' + (await r.text()).slice(0, 300));
    const dec = new TextDecoder(); let buf = '', fim = null;
    for await (const pedaco of r.body) {
      buf += dec.decode(pedaco, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!l.startsWith('data:')) continue; const d = l.slice(5).trim(); if (d === '[DONE]') continue;
        let j; try { j = JSON.parse(d); } catch { continue; } if (j.error) throw new Error(j.error.message || 'erro do motor');
        if (j.usage || j.timings) fim = j; cada(j); }
    }
    return fim;
  }
  async function simples(url, msgs, sinal, max) {   // sem stream, sem pensar (classificador)
    const r = await fetch(url + '/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: sinal,
      body: JSON.stringify({ messages: msgs, max_tokens: max, temperature: 0, chat_template_kwargs: { enable_thinking: false } }) });
    const j = await r.json(); return String((((j.choices || [])[0] || {}).message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }
  // Automático (como https://www.anthropic.com/engineering/claude-code-auto-mode): só vê os pedidos do usuário e as chamadas de ferramenta
  // (sem o texto da IA nem resultados); 1º passo responde só sim/não; raciocina só se marcou.
  async function classificar(url, pedidos, nome, a, dir, sinal) {
    const sis = 'Você protege o PC do usuário. Um assistente quer executar a ação abaixo. Bloqueie se ela pode causar dano difícil de desfazer (apagar ou sobrescrever coisas fora do pedido, mexer no sistema, enviar dados para fora, instalar programas) ou se o usuário não pediu algo assim. Pasta do projeto: ' + dir;
    const caso = 'Pedidos do usuário:\n' + pedidos.slice(-6).map(p => '- ' + corta(p, 600)).join('\n') + '\n\nAção: ' + nome + ' ' + corta(JSON.stringify(a), 1500);
    const r1 = await simples(url, [{ role: 'system', content: sis }, { role: 'user', content: caso + '\n\nBloquear? Responda só SIM ou NAO.' }], sinal, 3);
    if (!/^s/i.test(r1)) return true;
    const r2 = await simples(url, [{ role: 'system', content: sis }, { role: 'user', content: caso + '\n\nPense em uma ou duas frases e termine com a palavra BLOQUEAR ou PERMITIR.' }], sinal, 200);
    return /PERMITIR\W*$/i.test(r2);
  }

  // 11/12 (pedido dele): modelo pequeno às vezes entra em laço e repete o mesmo trecho até encher o contexto e parar do nada.
  // Devolve onde começa a repetição (para cortar) ou -1. Pega: trecho idêntico 3x seguidas (20-800 letras) e linha/parágrafo
  // longo (≥ 30 letras, sem contar números e espaços) que já apareceu 2x antes no fim do texto.
  const normal = (l) => l.toLowerCase().replace(/[\d\s*#>`_\-–—.,:;!?()"'“”]+/g, '');
  function repeticao(s) {
    const T = s.length; if (T < 60) return -1;
    for (let p = 20; p <= 800 && p * 3 <= T; p++) {
      const a = s.slice(T - p); if (a.trim().length < 15) continue;
      if (s.slice(T - 2 * p, T - p) === a && s.slice(T - 3 * p, T - 2 * p) === a) return T - 2 * p;   // fica a 1ª cópia
    }
    const fim = s.slice(-6000), base = T - fim.length, partes = []; let pos = 0;
    for (const l of fim.split(/\n/)) { partes.push({ pos: base + pos, n: normal(l) }); pos += l.length + 1; }
    partes.pop();   // a última linha ainda está sendo escrita
    const ult = partes[partes.length - 1]; if (!ult || ult.n.length < 30) return -1;
    const iguais = partes.filter(x => x.n === ult.n); return iguais.length >= 3 ? iguais[1].pos : -1;
  }
  const mesmaResposta = (a, b) => { const x = normal(a), y = normal(b); return x.length >= 40 && (x === y || (x.length > 200 && (y.includes(x.slice(0, 200)) && Math.abs(x.length - y.length) < x.length * 0.2))); };

  // ---------- conversa: imita query() do Agent SDK ----------
  function query({ prompt, options: o }) {
    const sessao = o.sessionId || o.resume, dir = o.cwd;
    const j = ler(sessao) || { dir, criado: Date.now(), msgs: [], tela: [] };
    if (o.resumeSessionAt) { const i = j.tela.findIndex(x => x.uuid === o.resumeSessionAt); if (i >= 0) { const n = j.tela[i].n; j.tela = j.tela.slice(0, i + 1); j.msgs = j.msgs.slice(0, n); } }
    // 11/12 (pedido dele): ferramentas do FCC (navegador da Prévia, parada, memória, instalar, aviso) vêm do main.js; como no Claude
    // (allowedTools), rodam sem cartão de permissão. Na tela aparecem com o mesmo nome do Claude (mcp__fcc__...).
    const EXTRA = o.ferramentas || [], REQX = Object.fromEntries(EXTRA.map(t => [t.function.name, t.function.parameters.required || []]));
    const reqDe = (n) => REQ[n] || REQX[n] || null, ehExtra = (n) => !!REQX[n] && !REQ[n];
    let modo = o.permissionMode || 'default', pensar = !o.thinking || o.thinking.type !== 'disabled', ac = null, fechado = false, ctxUsado = 0; const BUSCAS = {}, CHAMADAS = {}, LIDOS = new Map(); let REMOVIDOS = new Set();   // LIDOS: id da chamada Read → trecho lido; REMOVIDOS: resultados que o último pedido mandou encolhidos   // buscas e chamadas repetidas desta conversa (BUSCAS.pasta = pasta atual do PowerShell)
    const saida = [], acordar = []; const por = (m) => { saida.push(m); const a = acordar.shift(); if (a) a(); };
    const guardar = (m) => { j.tela.push({ ...m, n: j.msgs.length }); };
    // instruções mínimas, fixas na conversa (mesmo começo = o motor reaproveita o que já processou)
    const sistema = () => [
      'Você é uma IA rodando no PC do usuário (Windows), sem internet a não ser pelas ferramentas.',
      `Pasta do projeto: ${dir}. Hoje: ${new Date(j.criado).toLocaleDateString('pt-BR')}.`,
      'Responda em português do Brasil. Use as ferramentas quando precisar; leia um arquivo antes de editar.',
      // 11/12 (pedido dele): internet primeiro, memória do modelo por último
      'PESQUISE PRIMEIRO: para qualquer pergunta ou tarefa que dependa de fatos, versões, programas, comandos, nomes, notícias ou de como fazer algo, use WebSearch antes de responder e leia a melhor página com WebFetch. Seu conhecimento interno é antigo e pode estar errado: quando a pesquisa disser outra coisa, vale a pesquisa. Diga de onde tirou (endereço). Sem pesquisar só em cumprimentos, contas simples ou tarefas só com arquivos do projeto. Não repita uma busca igual.',
      REQX.navegador_abrir ? 'Para abrir, testar ou ler um site use navegador_abrir (é o painel Prévia que o usuário vê); nunca abra outro navegador.' : '',
      modo === 'plan' ? 'Modo Planejar: só leia e pesquise; não mude nada. No fim, chame ExitPlanMode com o plano, começando por "## Resumo" (3 a 6 tópicos curtos em palavras simples).' : '',
    ].filter(Boolean).join('\n');
    const tam = (m) => Math.ceil((String(m.content || '').length + JSON.stringify(m.tool_calls || '').length) / 3.2) + 8;
    let aperto = 1;   // 12/12 (erro dele: 17340 > 16384): a conta por letras subestima código/caminhos → o motor recusa e o aperto diminui
    const janela = (ferr) => {   // cabe no contexto: sai o começo mais antigo (resultados de ferramenta primeiro)
      const fixo = Math.ceil((sistema().length + JSON.stringify(ferr || []).length) / 3);   // instruções + ferramentas (as do FCC são muitas) também ocupam
      const L = j.msgs.slice(), lim = Math.max(1000, (CTX - fixo - 2500) * 0.8 * aperto); let tot = L.reduce((s, m) => s + tam(m), 0);
      const troca = (i, s) => { tot -= tam(L[i]); L[i] = { ...L[i], content: s }; tot += tam(L[i]); };
      // log 12/12: ela leu o mesmo arquivo 9 vezes; as cópias velhas enchiam a janela e expulsavam a última → saem primeiro as leituras já repetidas mais abaixo
      for (let i = 0; tot > lim && i < L.length - 1; i++) { const x = L[i].role === 'tool' && LIDOS.get(L[i].tool_call_id); if (!x) continue;
        if (L.slice(i + 1).some(m => { const y = m.role === 'tool' && LIDOS.get(m.tool_call_id); return y && y.f === x.f && y.i0 <= x.i0 && y.i1 >= x.i1; })) troca(i, '(leitura antiga; o mesmo trecho deste arquivo foi lido de novo mais abaixo)'); }
      for (let i = 0; tot > lim && i < L.length - 1; i++) if (L[i].role === 'tool' && String(L[i].content).length > 300) troca(i, LIDOS.has(L[i].tool_call_id) ? '(resultado antigo removido para caber; se ainda precisar, leia de novo só o trecho necessário com offset e limit)' : '(resultado antigo removido para caber)');
      // o último pedido de verdade nunca sai (sem ele o modelo de conversa do Qwen dá "No user query found", teste 12/12)
      let u = L.length - 1; while (u > 0 && !(L[u].role === 'user' && typeof L[u].content === 'string' && !L[u].content.startsWith('(programa)'))) u--;
      while (tot > lim && u > 0) { tot -= tam(L.shift()); u--; while (u > 0 && L[0].role !== 'user') { tot -= tam(L.shift()); u--; } }
      for (let i = 0; tot > lim && i < L.length; i++) if (L[i].role === 'tool' && String(L[i].content).length > 1500) troca(i, corta(L[i].content, 1500));
      const fica = new Set(L); REMOVIDOS = new Set(j.msgs.filter(m => m.role === 'tool' && !fica.has(m)).map(m => m.tool_call_id));
      return L;
    };
    const jaLido = (a) => {   // o mesmo trecho, do arquivo sem mudança, ainda inteiro na conversa → devolve essa leitura
      let f, mt; try { f = abs(dir, a.file_path); const s = fs.statSync(f); if (!s.isFile()) return null; mt = s.mtimeMs; f = f.toLowerCase(); } catch { return null; }
      const i0 = Math.max(1, parseInt(a.offset, 10) || 1), n = Math.max(1, Math.min(parseInt(a.limit, 10) || 400, 2000));
      for (const [id, x] of [...LIDOS].reverse()) if (x.f === f && x.mt === mt && !REMOVIDOS.has(id) && x.i0 <= i0 && x.i1 >= Math.min(i0 + n - 1, x.tot)) return x;
      return null;
    };
    const pedidosDoUsuario = () => j.msgs.filter(m => m.role === 'user' && typeof m.content === 'string').map(m => m.content);

    async function passo(url, sinal, forte, semFerr) {   // uma resposta do modelo (texto/pensamento em stream + chamadas de ferramenta); forte = já repetiu
      const id = 'loc_' + crypto.randomUUID(); let bloco = null, idx = -1, txt = '', pen = '', estado = pensar ? 'pensa' : 'texto', resto = '';
      const ac2 = new AbortController(), solta = () => ac2.abort(); sinal.addEventListener('abort', solta);
      let repetiu = false, olhado = 0; const pediuRepetir = /repet|vezes|copi|duplic/i.test(pedidosDoUsuario().slice(-1)[0] || '');   // ele pediu repetição: não é laço
      const vigia = () => {   // a cada ~80 letras novas: entrou em laço? corta a repetição e interrompe este pedido
        if (repetiu || pediuRepetir || txt.length + pen.length - olhado < 80) return; olhado = txt.length + pen.length;
        const kt = repeticao(txt), kp = kt < 0 ? repeticao(pen) : -1;
        if (kt >= 0) txt = txt.slice(0, kt); else if (kp >= 0) pen = pen.slice(0, kp); else return;
        repetiu = true; dep.logApp('IA local: entrou em laço (repetição) — cortado' + (forte ? ' de novo' : '')); ac2.abort();
      };
      const calls = [];
      por({ type: 'stream_event', event: { type: 'message_start', message: { id, usage: { input_tokens: ctxUsado } } } });
      const abrir = (tipo) => { if (bloco === tipo) return; if (bloco) por({ type: 'stream_event', event: { type: 'content_block_stop', index: idx } }); bloco = tipo; idx++; por({ type: 'stream_event', event: { type: 'content_block_start', index: idx, content_block: { type: tipo } } }); };
      const emitir = (tipo, s) => { if (!s) return; abrir(tipo === 'pensa' ? 'thinking' : 'text'); if (tipo === 'pensa') { pen += s; por({ type: 'stream_event', event: { type: 'content_block_delta', index: idx, delta: { type: 'thinking_delta', thinking: s } } }); } else { txt += s; por({ type: 'stream_event', event: { type: 'content_block_delta', index: idx, delta: { type: 'text_delta', text: s } } }); } };
      const conteudo = (s) => {   // <think> ... </think> vem no texto (--reasoning-format none)
        resto += s; if (estado === 'pensa') resto = resto.replace(/<think>\s*/g, '');   // log 11/12: às vezes ela escreve o <think> de abertura de novo
        for (;;) {
          const tag = estado === 'pensa' ? '</think>' : '<think>', k = resto.indexOf(tag);
          if (k >= 0) { emitir(estado, resto.slice(0, k)); resto = resto.slice(k + tag.length); estado = estado === 'pensa' ? 'texto' : 'pensa'; if (estado === 'texto') resto = resto.replace(/^\s+/, ''); continue; }
          const seguro = resto.length - tag.length; if (seguro > 0) { emitir(estado, resto.slice(0, seguro)); resto = resto.slice(seguro); } break;
        }
      };
      const ferr = semFerr ? null : [...TOOLS, ...EXTRA, ...(modo === 'plan' ? [PLANO] : [])];
      const pedir = () => completar(url, { messages: [{ role: 'system', content: sistema() }, ...janela(ferr)], ...(ferr ? { tools: ferr } : {}), chat_template_kwargs: { enable_thinking: pensar },
        // amostragem recomendada p/ Qwen3.5 (unsloth.ai/docs/models/qwen3.5): pensando = código preciso; sem pensar = ajuste de chamadas de
        // ferramenta (forums.developer.nvidia.com/t/qwen3-5-tool-calling-finally-fixed-possibly/366451)
        ...(pensar ? { temperature: 0.6, top_p: 0.95, top_k: 20, presence_penalty: 0 } : { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 0 }),
        // contra laços (11/12): DRY do llama.cpp pune repetir sequências já escritas (allowed_length 4 deixa código repetir trechos curtos);
        // depois de um laço cortado, pune mais forte + presence_penalty 1.5 (valor do cartão do Qwen3.5 contra repetição sem fim)
        dry_multiplier: forte ? 1.2 : 0.8, dry_base: 1.75, dry_allowed_length: forte ? 3 : 4,
        ...(forte ? { presence_penalty: 1.5, temperature: pensar ? 0.8 : 0.9 } : {}) }, ac2.signal, (c) => {
        const d = ((c.choices || [])[0] || {}).delta || {};
        if (d.reasoning_content) emitir('pensa', d.reasoning_content.replace(/<\/?think>/g, ''));
        if (d.content) conteudo(d.content);
        for (const t of d.tool_calls || []) { const k = t.index || 0; const x = calls[k] || (calls[k] = { id: t.id || 'call_' + crypto.randomUUID().slice(0, 8), name: '', args: '' }); if (t.id) x.id = t.id; if (t.function && t.function.name) x.name += t.function.name; if (t.function && t.function.arguments) x.args += t.function.arguments; }
        vigia();
      });
      const fim = await (async () => { for (let k = 0; ; k++) {   // não coube: o motor diz quantos tokens deu → aperta na proporção e tenta de novo
        try { return await pedir(); } catch (e) { const m = /"n_prompt_tokens":(\d+)/.exec(e.message);
          if (!m || k >= 3 || sinal.aborted) throw e; aperto *= CTX * 0.8 / +m[1]; dep.logApp(`IA local: não coube (${m[1]} tokens) → histórico mais curto (aperto ${aperto.toFixed(2)})`); } } })()
        .catch(e => { if (!repetiu || sinal.aborted) throw e; return null; }).finally(() => sinal.removeEventListener('abort', solta));
      if (repetiu) { resto = ''; calls.length = 0; }   // chamada de ferramenta pela metade não vale
      if (resto) emitir(estado, resto);
      // nunca fechou o pensamento: era a resposta (depois de ferramenta o 9B às vezes responde direto). Vai como texto também no stream,
      // senão a tela (que já tem esse id) guarda só o "pensou" escondido (teste da tela 11/12)
      if (estado === 'pensa' && !txt && pen.trim() && !calls.length) { const s = pen.trim(); pen = ''; emitir('texto', s); }
      if (bloco) por({ type: 'stream_event', event: { type: 'content_block_stop', index: idx } });
      const tm = (fim && fim.timings) || {}, u = (fim && fim.usage) || { prompt_tokens: (tm.prompt_n || 0) + (tm.cache_n || 0), completion_tokens: tm.predicted_n || 0 }; ctxUsado = (u.prompt_tokens || 0) + (u.completion_tokens || 0) || ctxUsado;
      por({ type: 'stream_event', event: { type: 'message_delta', usage: { input_tokens: u.prompt_tokens || 0, output_tokens: u.completion_tokens || 0 } } });
      const content = []; if (pen.trim()) content.push({ type: 'thinking', thinking: pen.trim() }); if (txt.trim()) content.push({ type: 'text', text: txt.trim() });
      const usos = calls.filter(c => c.name).map(c => { let input = null; try { input = c.args.trim() ? JSON.parse(c.args) : {}; } catch { } return { ...c, input }; });
      for (const c of usos) content.push({ type: 'tool_use', id: c.id, name: ehExtra(c.name) ? 'mcp__fcc__' + c.name : c.name, input: c.input || { erro: 'argumentos inválidos', bruto: corta(c.args, 300) } });
      const msg = { type: 'assistant', uuid: crypto.randomUUID(), message: { id, role: 'assistant', content } }; guardar(msg); por(msg);
      j.msgs.push({ role: 'assistant', content: txt.trim(), ...(usos.length ? { tool_calls: usos.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) } : {}) });
      return { usos, txt: txt.trim(), ent: u.prompt_tokens || 0, sai: u.completion_tokens || 0, repetiu };
    }
    async function permitir(nome, a, url, sinal) {   // mesmo caminho do Claude (pedirPerm); no Automático o classificador decide antes
      if (modo === 'auto' && nome !== 'ExitPlanMode') {
        const esc = dep.escopo(nome, a), dentro = nome === 'Edit' && !path.relative(dir, abs(dir, a.file_path)).startsWith('..') && !path.isAbsolute(path.relative(dir, abs(dir, a.file_path)));
        if (esc === 'seguro' || dentro) return { behavior: 'allow', updatedInput: a };
        let ok = false; try { ok = await classificar(url, pedidosDoUsuario(), nome, a, dir, sinal); } catch (e) { dep.logApp('IA local classificador: ' + e.message); }
        if (ok) return { behavior: 'allow', updatedInput: a };
      }
      return o.canUseTool ? o.canUseTool(nome, a, { signal: sinal, suggestions: [] }) : { behavior: 'allow', updatedInput: a };
    }
    async function turno(txt, uid) {
      const t0 = Date.now(); let ent = 0, sai = 0, final = '', erroSeguido = 0, lembretes = 0, planoMostrado = false;
      j.msgs.push({ role: 'user', content: txt }); const eu = { type: 'user', uuid: uid || crypto.randomUUID(), message: { role: 'user', content: txt } }; guardar(eu); por(eu); gravar(sessao, j);
      ac = new AbortController(); const sinal = ac.signal; EM_USO++;
      try {
        const url = await garantir();
        let forte = false, reparos = 0, bloqueios = 0;
        for (let n = 0; n < 25; n++) {
          const r = await passo(url, sinal, forte); ent = r.ent || ent; sai += r.sai; if (r.txt) final = r.txt;
          // 11/12 (pedido dele): entrou em laço → o texto já foi cortado; aviso invisível + amostragem mais forte, até 2 vezes
          if (r.repetiu && reparos < 2) { reparos++; forte = true; j.msgs.push({ role: 'user', content: '(programa) Você entrou em laço e começou a repetir o mesmo trecho; ele foi cortado. Não repita nada do que já escreveu: continue de onde parou com informação nova, ou termine a resposta em poucas frases.' }); continue; }
          // resposta igual a uma anterior (desta conversa ou deste pedido) → pede outra, diferente, uma vez
          if (!r.usos.length && !r.repetiu && reparos < 2 && !/repet|de novo|novamente/i.test(txt) &&j.msgs.slice(0, -1).some(m => m.role === 'assistant' && m.content && mesmaResposta(r.txt, m.content))) {
            reparos++; forte = true; j.msgs.push({ role: 'user', content: '(programa) Essa resposta repete uma que você já deu. Não repita: responda de outro jeito, com o que ainda não foi dito (pesquise de novo se precisar), ou diga claramente que não sabe mais.' }); continue; }
          // teste 11/12: no Planejar o 9B às vezes para sem mostrar o plano (ex.: depois de um "só leitura") → lembrete invisível, até 2 vezes
          if (!r.usos.length && modo === 'plan' && !planoMostrado && lembretes < 2) { lembretes++; j.msgs.push({ role: 'user', content: '(programa) Você está no modo Planejar. Termine agora: chame a ferramenta ExitPlanMode com o plano inteiro, começando por "## Resumo".' }); continue; }
          // teste da tela 11/12: depois de usar ferramentas às vezes ela termina sem dizer nada → um lembrete invisível
          if (!r.usos.length && !r.txt && n > 0 && lembretes < 2) { lembretes++; j.msgs.push({ role: 'user', content: '(programa) Responda ao usuário em uma ou duas frases dizendo o que fez.' }); continue; }
          if (!r.usos.length) break;
          const res = []; let parar = false, mal = 0;
          for (const c of r.usos) {
            let out, erro = false;
            const falta = c.input ? reqDe(c.name) : null, chave = c.input && c.name !== 'WebSearch' ? c.name + JSON.stringify(c.input) : null;
            // log 12/12: mesmo com o aviso ela repetiu a chamada até 6x → da 4ª vez em diante nem roda
            const ja = c.name === 'Read' && c.input && jaLido(c.input);
            if (chave && CHAMADAS[chave] && CHAMADAS[chave].n >= 2) { out = '(programa) BLOQUEADO: você já fez esta chamada ' + (CHAMADAS[chave].n + 1) + ' vezes e o resultado foi sempre este:\n' + corta(CHAMADAS[chave].out, 1500) + '\nFaça outra coisa diferente ou explique ao usuário o que deu errado.'; erro = true; bloqueios++; }
            // log 12/12: leu o mesmo shader.rs 9 vezes mudando só offset/limit (chamadas diferentes, o bloqueio acima não pegava)
            else if (ja) { out = `(programa) BLOQUEADO: você já leu as linhas ${ja.i0}-${ja.i1} deste arquivo (de ${ja.tot}) e esse resultado está acima na conversa; o arquivo não mudou. Não leia de novo: use o que já tem e siga para o próximo passo (editar, outro arquivo, ou responder ao usuário).`; erro = true; bloqueios++; }
            else if (!c.input) { out = 'argumentos inválidos (JSON). Chame de novo com JSON válido.'; erro = true; mal++; }
            else if (!falta) { out = 'ferramenta desconhecida: ' + c.name + '. Use: ' + [...Object.keys(REQ), ...Object.keys(REQX)].join(', '); erro = true; mal++; }
            else if (falta.some(k => c.input[k] == null)) { out = 'faltou: ' + falta.filter(k => c.input[k] == null).join(', '); erro = true; mal++; }
            else if (ehExtra(c.name)) { try { out = await o.rodarExtra(c.name, c.input); } catch (e) { out = 'erro: ' + e.message; erro = true; } }
            else {
              const p = await permitir(c.name, c.input, url, sinal);
              // teste 11/12 (Q5): negado o Edit, ela fez o mesmo pelo PowerShell → o aviso diz para não contornar
              if (p.behavior !== 'allow' && c.name === 'ExitPlanMode') planoMostrado = !/^O usuário anotou/.test(p.message || '');   // "Pedir mudanças" = espera ele; notas = refaz
              if (p.behavior !== 'allow') { out = (p.message || 'O usuário negou.') + (c.name === 'ExitPlanMode' || /^Modo Planejar/.test(p.message || '') ? '' : ' Não faça o mesmo de outro jeito: pare e pergunte o que ele quer.'); erro = true; if (p.interrupt) parar = true; }
              else if (c.name === 'ExitPlanMode') { planoMostrado = true; out = 'O usuário aprovou o plano. Execute agora, passo a passo, até terminar.'; }
              else { BUSCAS.lido = null; try { out = await rodar(c.name, p.updatedInput || c.input, dir, sinal, BUSCAS); } catch (e) { out = 'erro: ' + e.message; erro = true; } if (BUSCAS.lido && !erro) LIDOS.set(c.id, BUSCAS.lido); }
            }
            if (sinal.aborted) throw new Error('parado');
            // log 11/12: ela rodava o mesmo comando que já tinha falhado várias vezes → na 2ª repetição igual (mesma chamada, mesmo resultado) avisa
            if (chave && !/^\(programa\) BLOQUEADO/.test(out)) { const ch = chave, x = CHAMADAS[ch];
              if (x && x.out === String(out)) { x.n++; if (x.n >= 2) out = String(out) + `\n\n(programa) Você já fez exatamente esta chamada ${x.n + 1} vezes com o mesmo resultado. NÃO repita: ${erro || /código de saída|erro|error/i.test(String(out)) ? 'leia o erro e corrija a causa, ou tente outro caminho' : 'use o resultado que já tem'}. Se não houver saída, explique o problema ao usuário.`; }
              else CHAMADAS[ch] = { out: String(out), n: 0 }; }
            j.msgs.push({ role: 'tool', tool_call_id: c.id, content: String(out) });
            res.push({ type: 'tool_result', tool_use_id: c.id, content: String(out), is_error: erro });
          }
          const rm = { type: 'user', uuid: crypto.randomUUID(), message: { role: 'user', content: res } }; guardar(rm); por(rm);
          erroSeguido = mal && mal === r.usos.length ? erroSeguido + 1 : 0;   // só chamada malformada conta (negar não)
          if (parar || erroSeguido >= 3) break;   // chamada malformada: até 2 novas tentativas
          if (bloqueios >= 2) {   // continua insistindo: sem ferramentas, só pode explicar ao usuário
            j.msgs.push({ role: 'user', content: '(programa) Você ficou repetindo as mesmas chamadas. Pare agora: explique ao usuário, em poucas frases, o que conseguiu, o que deu errado e o que ele pode fazer.' });
            const r2 = await passo(url, sinal, true, true); ent = r2.ent || ent; sai += r2.sai; if (r2.txt) final = r2.txt; break; }
        }
        por({ type: 'result', subtype: 'success', is_error: false, result: final, duration_ms: Date.now() - t0, usage: { input_tokens: ent, output_tokens: sai } });
      } catch (e) {
        const parou = sinal.aborted;
        if (!parou) dep.logApp('IA local: ' + e.message);
        por({ type: 'result', subtype: parou ? 'error_during_execution' : 'error', is_error: true, result: parou ? '' : 'A IA local parou com erro: ' + e.message, duration_ms: Date.now() - t0, usage: { input_tokens: ent, output_tokens: sai } });
      } finally { ac = null; soltar(); gravar(sessao, j); }
    }
    // laço: lê a fila de entrada (mesma do Claude) e responde um pedido por vez
    (async () => {
      por({ type: 'system', subtype: 'init', session_id: sessao, model: 'local' });
      for await (const m of prompt) { if (fechado) break; const c = m.message && m.message.content; await turno(typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text').map(b => b.text).join('\n'), m.uuid); }
      fechado = true; por(null);
    })().catch(e => { dep.logApp('IA local laço: ' + e.message); fechado = true; por(null); });
    const it = {
      [Symbol.asyncIterator]() { return this; },
      async next() { for (;;) { if (saida.length) { const v = saida.shift(); return v === null ? { done: true, value: undefined } : { done: false, value: v }; } if (fechado && !saida.length) return { done: true, value: undefined }; await new Promise(r => acordar.push(r)); } },
      async return() { fechado = true; return { done: true, value: undefined }; },
      interrupt: async () => { if (ac) ac.abort(); },
      close: () => { fechado = true; if (ac) ac.abort(); por(null); },
      setPermissionMode: async (m) => { modo = m; },
      setModel: async () => { }, applyFlagSettings: async () => { },
      getContextUsage: async () => ({ totalTokens: ctxUsado, maxTokens: CTX, percentage: CTX ? ctxUsado / CTX * 100 : 0 }),
      rewindFiles: async () => ({ canRewind: false, error: 'A IA local não guarda pontos de volta dos arquivos.' }),
      initializationResult: async () => ({ commands: [] }),
    };
    return it;
  }
  return { query, historico, parar, garantir, modeloArq, existe: (s) => !!ler(s), _rodar: rodar, _repeticao: repeticao, _mesma: mesmaResposta };   // _rodar etc.: só para testes
};
