
# Pokémon Idle

![Version](https://img.shields.io/badge/version-1.0.6-red)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-blue)
![Status](https://img.shields.io/badge/status-In%20Development-orange)

RPG idle para Windows inspirado na região de Kanto.
Explore rotas, capture Pokémon, fortaleça sua equipe,
desafie os líderes de ginásio e avance pela Liga Índigo.

## Funcionalidades

- 151 Pokémon da primeira geração.
- Batalhas automáticas em tempo real.
- Exploração e progressão pelas rotas de Kanto.
- Captura, treinamento e evolução de Pokémon.
- Pokémon Center e Poké Mart.
- Modo Adventure, Career e Training.
- Interface Compact e Extended.
- Gerenciamento de equipes e armazenamento.
- Launcher com sistema de atualizações.
- Backup e recuperação de saves.

## Download

Acesse a página de versões oficiais:

[GitHub Releases](https://github.com/josephmoraes/pokemon-idle/releases)

### Instalação

1. Baixe `PokemonIdleLauncher-win-x64.zip`.
2. Extraia todos os arquivos em uma pasta dedicada.
3. Execute `PokemonIdleLauncher.exe`.
4. Aguarde a instalação do jogo pelo launcher.
5. Clique em Play para iniciar sua aventura.

Não é necessário instalar Node.js, Git ou VS Code.

### Requisitos

- Windows x64.
- Microsoft Edge WebView2 Runtime.
- Conexão com a internet para a primeira instalação
  e para baixar atualizações.

O launcher inclui o instalador do WebView2 Runtime,
caso essa dependência não esteja disponível.

Após a instalação, o jogo pode ser executado offline.

## Launcher

O launcher oferece:

- Página inicial do jogo.
- Histórico de atualizações em Patch Notes.
- Verificação de novas versões.
- Download e instalação de atualizações.
- Verificação de integridade dos pacotes.
- Backup antes das atualizações.
- Recuperação da versão anterior em caso de falha.
- Acesso aos arquivos de save.

As atualizações são opcionais.

Também é possível verificar novas versões dentro
do jogo em Settings > Game & Updates.

## Saves e backups

O progresso é armazenado separadamente dos
arquivos de instalação do jogo.

O sistema possui:

- Salvamento automático.
- Backups periódicos.
- Backup antes de atualizações.
- Exportação e restauração de saves.
- Proteção contra versões incompatíveis.
- Rollback em caso de falha de inicialização.

Para exportar ou restaurar um save, acesse:

Settings > Save backups

É recomendado manter uma cópia externa do seu
progresso antes de instalar novas versões.

## Desenvolvimento

### Tecnologias

- React
- TypeScript
- Vite
- Node.js
- Express
- SQLite
- Electron
- C#
- WebView2
- HTML, CSS e JavaScript
- GitHub Actions

### Configuração

Requisitos:

- Node.js 24 ou 26.
- npm.
- Git.

Clone o repositório:

```powershell
git clone https://github.com/josephmoraes/pokemon-idle.git
cd pokemon-idle
```

Instale as dependências:

```powershell
npm ci
```

Inicie o ambiente de desenvolvimento:

```powershell
npm run dev
```

Também é possível utilizar o executável
`Iniciar Pokemon Idle.exe` na raiz do projeto.

### Branches

| Branch | Finalidade |
| --- | --- |
| main | Versões estáveis |
| develop | Desenvolvimento |
| feature/* | Funcionalidades experimentais |

### Testes

```powershell
npm test
npm run validate:data
```

### Empacotamento do jogo

```powershell
npm run release:windows
```

### Empacotamento do launcher

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-updater.ps1 -OutputPath build/launcher/PokemonIdleLauncher.exe -ArchivePath release/PokemonIdleLauncher-win-x64.zip
```

Os pacotes são disponibilizados na pasta `release/`.

O GitHub Actions é responsável pela compilação,
validação e preparação das versões oficiais.

## Roadmap

- [x] Sistema de batalhas.
- [x] Exploração de Kanto.
- [x] Captura e evolução.
- [x] Modo Career.
- [x] Sistema de saves.
- [x] Launcher de atualização.
- [x] Backup e rollback.
- [ ] Balanceamento contínuo.
- [ ] Novas funcionalidades de gameplay.
- [ ] Melhorias na progressão.

## Créditos

Os sprites de batalha são provenientes da coleção:

[PokéAPI/sprites](https://github.com/PokeAPI/sprites)

Pokémon Idle é um projeto de fã, não oficial e
sem afiliação com Nintendo, Game Freak, Creatures
ou The Pokémon Company.

Pokémon e seus respectivos personagens pertencem
aos seus respectivos detentores de direitos.
