# Pokémon Idle

RPG idle para Windows inspirado em Kanto. Explore rotas, capture Pokémon, monte sua equipe e avance pelos ginásios e pela Liga Índigo.

## Jogar no Windows x64

- **Versão pronta (v1.0.2)** — baixe o [autoextraível](downloads/PokemonIdle-1.0.2-ExtrairAqui-x64.exe), coloque-o numa pasta própria e execute. Ele extrai o jogo nessa pasta e cria o atalho **Pokémon Idle** na Área de Trabalho. Você pode jogar sem instalar Node.js.
- **Código do repositório** — instale o [Node.js](https://nodejs.org/) com npm (24 ou 26), baixe ou clone o repositório e abra **Iniciar Pokemon Idle.exe** na pasta principal. A primeira abertura usa internet para instalar as dependências. Mantenha a janela de comandos aberta enquanto joga.

O autoextraível usa [Git LFS](https://git-lfs.com/) por causa do tamanho. Se o ZIP do código trouxer apenas um arquivo pequeno no lugar do autoextraível, baixe-o pela página do arquivo no GitHub ou use `git lfs pull` em um clone com Git LFS.

Para iniciar pelo terminal, na pasta principal:

```powershell
npm ci
npm run dev
```

## Saves

A primeira abertura pede o nome do treinador e a escolha do Pokémon inicial. A versão pronta guarda seu progresso em `%APPDATA%\Pokémon Idle\saves`. O jogo iniciado pelo repositório usa `database/pokemon-idle.db`. Em **Settings → Save backups** você pode exportar uma cópia do seu progresso.

## Testes e empacotamento

Execute `npm test` para rodar os testes. Para recompilar o inicializador no Windows, rode `./scripts/build-launcher.ps1`.

O comando `npm run release:windows` gera o ZIP local em `release/`. Para incorporar o ícone de Pokébola no executável do jogo, informe o caminho do [rcedit x64](https://github.com/electron/rcedit/releases/tag/v2.0.0) como terceiro argumento após `--`:

```powershell
npm run release:windows -- release build C:\Tools\rcedit-x64.exe
./scripts/package-installer.ps1 -PackagePath release/PokemonIdle-1.0.2-win-x64.zip -OutputPath release/PokemonIdle-1.0.2-ExtrairAqui-x64.exe
```

Os sprites de batalha são da coleção [PokéAPI/sprites](https://github.com/PokeAPI/sprites). O crédito e o aviso de direitos autorais acompanham os arquivos no repositório.
