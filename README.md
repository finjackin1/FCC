# FCC

FCC é um programa para Windows que organiza projetos e conversas do Claude Code numa janela só. Cada pasta com um `CLAUDE.md` vira um projeto na lista da esquerda; cada conversa abre numa aba com o Claude Code rodando num terminal de verdade.

O que ele faz:

- lista os projetos e mostra, de cada um, onde o trabalho parou e o que falta testar;
- abre várias conversas do Claude Code em abas e lembra delas quando você fecha e abre de novo;
- mostra quanto da sessão e da semana já foi usado e quando o limite volta, em cada conta guardada (dá para trocar de conta sem novo login);
- tem um chat livre, fora de qualquer projeto, e uma janelinha de assistente (Ctrl+Alt+Espaço) que pode responder em voz alta;
- dá ao Claude ferramentas próprias: trocar de modelo e pensamento conforme a tarefa, registrar onde o trabalho parou, pedir uma segunda opinião, avisar no Windows quando terminar e usar um navegador que aparece no painel **Prévia**;
- abre duas conversas lado a lado (arraste um projeto ou uma conversa para a área do chat);
- mostra o plano do Claude em tópicos curtos, com um botão para responder a cada um, e sugere em qual conta executar;
- quando o limite de uma conta acaba, passa sozinho para a próxima conta que ainda tem uso;
- tem uma **IA local** opcional, que roda no seu PC sem internet (veja abaixo);
- guarda regras, skills e memórias numa pasta `perfil` ao lado do programa. Copiou a pasta, levou tudo junto para outro PC.

## Baixar e usar

1. Baixe o `.zip` mais recente na página **Releases** deste repositório.
2. Extraia onde quiser, por exemplo em `C:\`. O zip traz a pasta `FCC`. Não precisa instalar nem ser administrador.
3. Abra o `FCC.exe` de dentro dessa pasta.

Na primeira vez o programa pede o login na sua conta do Claude. Se o Claude Code ainda não estiver no PC, ele oferece instalar usando o instalador oficial da Anthropic.

Na pasta ficam só o `FCC.exe`, as licenças e a pasta `modulos`, com os arquivos do programa. Tudo que o FCC grava também fica ali dentro:

| Pasta | O que tem |
| --- | --- |
| `conta` | login da conta. Não vai junto quando você copia o perfil. |
| `perfil` | regras, skills, memórias e configurações. |
| `projects` | as pastas dos projetos. |
| `ferramentas`, `temp`, `inventario` | programas portáteis, arquivos temporários e a lista do que foi instalado neste PC. |

Algumas coisas não cabem dentro da pasta, como um programa que o Claude instalou no Windows a seu pedido. O FCC anota cada uma delas na janela **Pasta do FCC**, com o botão para desinstalar.

## IA local (opcional)

No menu de modelos há a opção **IA local**: uma IA que roda na sua placa de vídeo, sem conta e sem internet (a não ser para pesquisar na web). Ela não vem no zip. Para usar:

1. Baixe o [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) para Windows (versão Vulkan) e extraia em `ferramentas\llama.cpp`, de modo que exista `ferramentas\llama.cpp\llama-server.exe`.
2. Coloque um modelo `.gguf` em `ferramentas\modelos` (testado com Qwen3.5 4B em Q4_K_M). Com mais de um modelo na pasta, escreva o nome do arquivo escolhido em `ferramentas\modelos\escolhido.txt`.

Uma placa com 4 GB de memória livre já basta para o modelo de 4B. Ela é bem mais fraca que o Claude: serve para tarefas simples ou quando o limite acabou.

## Atualização

Uns segundos depois de abrir, o FCC confere se saiu versão nova aqui no GitHub. Se saiu, ele baixa, confere o arquivo e troca o programa na próxima vez que você fechar. As pastas `conta`, `perfil`, `projects` e `ferramentas` ficam como estão. Dá para desligar isso nas configurações.

## Remover

Na janela **Pasta do FCC** há a opção de remover o programa. Antes de apagar, o FCC fecha as conversas abertas e oferece salvar uma cópia do perfil. A pasta vai para a Lixeira, junto com os atalhos e o início automático. O que foi instalado no Windows continua lá e aparece numa lista, para você decidir o que fazer com cada item.

## Requisitos

- Windows 10 ou 11, 64 bits.
- Uma conta do Claude com acesso ao Claude Code.
- Internet para conversar com o Claude.
- Para a voz do assistente: Python instalado (o FCC baixa o resto).

## Licença

O código do FCC está sob a GNU GPL versão 3. O texto completo está em [LICENSE](LICENSE).

O pacote do programa traz componentes de terceiros, listados em [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). Um deles, a biblioteca Claude Agent SDK, é da Anthropic e não é software livre: o uso dela segue os termos da Anthropic, não a GPL. Para o FCC poder ser distribuído junto com essa biblioteca, a licença ganhou uma permissão extra (seção 7 da GPLv3), escrita em [LICENSE-EXCEPTION.txt](LICENSE-EXCEPTION.txt).

## Compilando do código-fonte

Precisa de Windows 10 ou 11 (64 bits), [Node.js](https://nodejs.org/) e Git.

```
git clone <endereço deste repositório>
cd <pasta do repositório>\abas
npm ci
node ferramentas\empacotar.js
```

O programa pronto sai em `dist\FCC`. Antes de trocar qualquer coisa, o `empacotar.js` roda o autoteste do `.exe` novo (a tela precisa abrir inteira e sem erro). Para gerar só o zip de uma versão, sem mexer em `dist\FCC`: `node ferramentas\empacotar.js --zip <arquivo.zip>`.

## Aviso

FCC é um projeto pessoal e não tem ligação com a Anthropic. Claude e Claude Code são marcas da Anthropic.
