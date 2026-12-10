# Pokémon Idle

RPG idle para Windows inspirado em Kanto. Explore rotas, capture Pokémon, monte sua equipe e avance pelos ginásios e pela Liga Índigo.

## Jogar no Windows x64

- **Versão pronta (v1.0.2)** — baixe o [autoextraível](downloads/PokemonIdle-1.0.2-ExtrairAqui-x64.exe), coloque-o numa pasta própria e execute. Ele extrai o jogo nessa pasta e cria o atalho **Pokémon Idle** na Área de Trabalho. Você pode jogar sem instalar Node.js.
- **Código do repositório** — instale o [Node.js](https://nodejs.org/) com npm (24 ou 26), baixe ou clone o repositório e abra **Iniciar Pokemon Idle.exe** na pasta principal. A primeira abertura usa internet para instalar as dependências. Mantenha a janela de comandos aberta enquanto joga.

O autoextraível usa [Git LFS](https://git-lfs.com/) por causa do tamanho. Se o ZIP do código trouxer apenas um arquivo pequeno no lugar do autoextraível, baixe-o pela página do arquivo no GitHub ou use `git lfs pull` em um clone com Git LFS.

O launcher de atualização para Windows x64 é distribuído como `PokemonIdleLauncher-win-x64.zip` nos artefatos do GitHub Actions e no pacote de uma release. Extraia todo o conteúdo para a pasta do launcher e abra `PokemonIdleLauncher.exe`. Ao migrar de um launcher anterior, extraia na mesma pasta, ao lado da subpasta `game`. Assim, o atalho e a atualização em **Settings** continuam apontando para o mesmo executável.

O ZIP traz os arquivos da interface, as DLLs x64 do WebView2 e o instalador Evergreen da Microsoft. Se o Runtime estiver ausente, o launcher pode instalar a dependência com acesso à internet. A instalação e as atualizações do jogo usam os pacotes publicados em GitHub Releases. Uma instalação existente pode ser aberta offline pelo botão **Play**. **Patch Notes** usa as notas salvas em cache ou as notas incluídas com o launcher quando o GitHub está indisponível.

Para iniciar pelo terminal, na pasta principal:

```powershell
npm ci
npm run dev
```

## Saves

A primeira abertura pede o nome do treinador e a escolha do Pokémon inicial. A versão pronta guarda seu progresso em `%APPDATA%\Pokémon Idle\saves`. O jogo iniciado pelo repositório usa `database/pokemon-idle.db`. Em **Settings → Save backups** você pode exportar uma cópia do seu progresso.

## Testes e empacotamento

Execute `npm test` para rodar os testes. Para recompilar o inicializador no Windows, rode `./scripts/build-launcher.ps1`.

Para gerar o ZIP do launcher de atualização com as dependências no Windows:

```powershell
./scripts/build-updater.ps1 -OutputPath build/launcher/PokemonIdleLauncher.exe -ArchivePath release/PokemonIdleLauncher-win-x64.zip
```

O comando `npm run release:windows` gera o ZIP local em `release/`. Para incorporar o ícone de Pokébola no executável do jogo, informe o caminho do [rcedit x64](https://github.com/electron/rcedit/releases/tag/v2.0.0) como terceiro argumento após `--`:

```powershell
npm run release:windows -- release build C:\Tools\rcedit-x64.exe
./scripts/package-installer.ps1 -PackagePath release/PokemonIdle-1.0.2-win-x64.zip -OutputPath release/PokemonIdle-1.0.2-ExtrairAqui-x64.exe
```

Os sprites de batalha são da coleção [PokéAPI/sprites](https://github.com/PokeAPI/sprites). O crédito e o aviso de direitos autorais acompanham os arquivos no repositório.
