# SIGEP — Sistema de Gestão de Serviços e Produção

Aplicação web completa para gerenciamento de serviços técnicos, equipes, técnicos, visitas,
produtividade, pontuação e controle de qualidade, com banco de dados persistente (Supabase),
autenticação e regras de negócio no servidor.

## Descrição

- **Dashboard operacional** com contadores (aguardando, urgentes, alta prioridade, em andamento,
  pausados, concluídos, equipes ativas, produção acumulada, ocorrências, pontos descontados),
  visualização em **Cards ou Lista** (preferência salva por usuário no banco) e filtros por
  status, prioridade, categoria, equipe e período.
- **Serviços** com código automático (SRV-0001), cliente, categoria, endereço, descrição,
  pontuação manual, prioridade e status independentes, histórico e detalhes completos em uma tela.
- **Clientes, Equipes e Técnicos** com CRUD completo, histórico de participação e proteção de
  registros em uso (inativação em vez de exclusão).
- **Categorias e Segmentos** configuráveis; um serviço pode ter vários segmentos.
- **Visitas** por serviço/data/equipe/segmento com técnicos participantes. A primeira visita move
  o serviço de "Aguardando" para "Em andamento".
- **Produção e Pontuação** — regra central: cada equipe recebe **integralmente** os pontos do
  serviço **uma única vez** (primeira visita daquela equipe naquele serviço), garantida por
  constraint `UNIQUE(service_id, team_id)` + `ON CONFLICT DO NOTHING` em função PL/pgSQL
  (`register_visit`). Créditos são imutáveis: alterar a pontuação do serviço depois não altera
  créditos antigos. Inclui ranking, saldo, histórico de créditos e descontos.
- **Ocorrências e Qualidade** — garantia de 30 dias **por segmento**, contada da última execução
  daquele segmento. A função `identify_responsible_team` identifica a equipe responsável pelo
  histórico e reporta ambiguidades (outras equipes na janela de garantia) para conferência do
  usuário. Descontos são manuais, permanentes (sem update/delete) e com idempotência contra
  envios duplicados.
- **Relatórios** com filtros por período, equipe, técnico, serviço, categoria e segmento;
  exportação em **PDF** e **Excel/CSV**.
- **Administração** — gestão de usuários e permissões (papel admin/gestor/operador), tema
  claro/escuro e logs de auditoria.

## Tecnologias

- React 18 + TypeScript + Vite
- Tailwind CSS (tema claro/escuro)
- Supabase (PostgreSQL, Auth, Edge Functions)
- Recharts (gráficos)
- Lucide React (ícones)
- jsPDF + jspdf-autotable (exportação PDF)

## Instalação

```bash
npm install
```

## Configuração do Supabase

O projeto já está provisionado. As variáveis de ambiente necessárias (no arquivo `.env`):

- `VITE_SUPABASE_URL` — URL do projeto Supabase
- `VITE_SUPABASE_ANON_KEY` — chave pública do lado do cliente

As migrations em `supabase/migrations` criam as tabelas, RLS, funções de negócio e valores
padrão (categorias e segmentos iniciais). O primeiro usuário a entrar torna-se administrador;
os demais entram como operador e podem ser promovidos na área de Administração.

## Executar localmente

```bash
npm run dev
```

## Aplicar as migrations

As migrations são aplicadas via Supabase (ferramenta de migração do ambiente). Os arquivos em
`supabase/migrations` são versionados em ordem cronológica e reconstroem o banco do zero:

1. `20261208204551_create_core_tables.sql` — tabelas, RLS e grants
2. `20261208204610_fix_identify_responsible_team.sql` — função de responsabilidade/garantia
3. `20261208204625_profile_trigger_and_seed_defaults.sql` — trigger de perfil e dados padrão

## Build de produção

```bash
npm run build
npm run preview
```

## Verificações

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # Build de produção
```
