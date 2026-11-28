# Extuder Desktop (Windows, portátil)

App pessoal de estudos (UFOP). Roda só no Windows 10/11, sem instalação e sem internet.
Regras e modelo de dados: documento EXTUDER_INSTRUCOES.md do projeto.

## Como funciona
- `Extuder.exe` + `extuder.db` (seus dados) + `backups/` ficam na mesma pasta.
- A cada abertura, uma cópia do `extuder.db` vai para `backups/` (ficam as últimas 10).
- Para levar para outro computador: copie a pasta inteira.
- Não coloque a pasta em "Arquivos de Programas" (o Windows não deixa gravar lá). Use Documentos, Área de Trabalho, OneDrive ou pendrive.

## Como gerar o .exe
O GitHub compila sozinho a cada envio de arquivos (arquivo `.github/workflows/gerar-exe.yml`).
Repositório: github.com/allef-ferreirac/extuder-desktop → aba **Actions** → execução mais recente (ícone verde) → **Artifacts** → **Extuder-portatil**.

## Etapas
1. [x] Esqueleto: janela, menu lateral, banco local, backup automático, períodos
2. [x] Cálculos com testes (caso obrigatório MTM122)
3. [x] Assistente "+ Nova matéria"
4. [ ] Telas Hoje, Horários, Notas, Faltas com dados reais
5. [ ] Matéria, Avaliações, Notificações (ajustes)
6. [ ] Avisos do Windows (com o app aberto)

## Estrutura (para quem for mexer no código)
- `src/lib/calculos.ts` — todas as regras de cálculo (funções puras) + `calculos.test.ts`
- `src/lib/db.ts` — esquema do banco e consultas
- `src/App.tsx` — telas
- `src-tauri/src/main.rs` — janela, pasta portátil, backup e acesso ao SQLite
