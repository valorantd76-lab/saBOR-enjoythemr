# Plataforma Financeira SaaS

Sistema financeiro multiusuário com dois ambientes:

- **Painel SUPER ADMIN**: indicadores da plataforma, gestão de clientes (convite ou senha temporária, edição, redefinição de senha, suspensão, reativação e exclusão), planos e assinaturas, configurações da marca e auditoria.
- **Área do cliente**: dashboard, receitas e despesas, contas bancárias e transferências, cartões de crédito (faturas, parcelas e pagamentos), contas a pagar e a receber (com recorrência), categorias, orçamentos, metas, relatórios com exportação em PDF/Excel/CSV e perfil.

Stack: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, RLS) · Zod · React Hook Form · Recharts · Vitest · Playwright. Hospedagem: Vercel.

---

## Sumário

1. [Arquitetura e segurança](#arquitetura-e-segurança)
2. [Rodar localmente](#rodar-localmente)
3. [Criar o primeiro SUPER ADMIN](#criar-o-primeiro-super-admin)
4. [Testes](#testes)
5. [Deploy em produção (Supabase + Vercel)](#deploy-em-produção-supabase--vercel)
6. [Estrutura do projeto](#estrutura-do-projeto)
7. [Regras financeiras](#regras-financeiras)
8. [Limitações conhecidas](#limitações-conhecidas)

---

## Arquitetura e segurança

```
Navegador ──(cookies httpOnly)──▶ Next.js (Vercel)
                                   ├─ proxy.ts: renova a sessão, bloqueia rotas sem login
                                   ├─ Server Components / Server Actions / Route Handlers
                                   │    └─ validação Zod + checagem de papel em toda ação
                                   └─ Supabase
                                        ├─ Postgres com RLS (isolamento por cliente)
                                        ├─ Funções transacionais (cartão, faturas, contas)
                                        ├─ Auth (GoTrue): senhas com hash bcrypt
                                        └─ Storage privado (anexos por pasta do usuário)
```

- **Todo acesso ao Supabase acontece no servidor.** O navegador nunca fala direto com o banco; a sessão fica em cookies `httpOnly`.
- **A chave `SUPABASE_SERVICE_ROLE_KEY` só existe no servidor** (`src/server/supabase/admin.ts`, marcado `server-only`), usada apenas para a API administrativa de autenticação (criar, convidar, banir e excluir usuários) e para o controle de tentativas de login.
- **Isolamento no banco (RLS)**: cada tabela financeira só é legível e gravável pelo dono (`owner_id = auth.uid()`), e somente se o cliente estiver ativo e com assinatura não suspensa. Chaves estrangeiras compostas `(id, owner_id)` impedem referenciar registros de outro cliente.
- **O administrador não tem acesso aos dados financeiros.** Não há política de leitura para o admin nas tabelas financeiras. O acesso excepcional exige uma **autorização do próprio cliente** (Meu perfil → Privacidade), com motivo e prazo máximo configurável (padrão 24 h, até 168 h), revogável a qualquer momento, **somente leitura** e **registrada na auditoria** a cada visualização.
- **Auditoria imutável** de todas as ações administrativas (autor, data/hora, IP, alvo e detalhes). Não há políticas de alteração/exclusão em `audit_logs`.
- **Senhas**: nunca armazenadas pela aplicação; o Supabase Auth guarda apenas o hash. Senhas temporárias são geradas com `crypto.randomInt` (16 caracteres), exibidas uma única vez e exigem troca no primeiro acesso (aplicada no banco e no servidor).
- **Cadastro público desativado**: só o admin cria contas.
- **Limite de tentativas de login**: 5 falhas por e-mail ou 20 por IP em 15 minutos. Mensagens genéricas (não revelam se o e-mail existe).
- **Colunas protegidas por gatilho**: papel, status e e-mail do perfil não podem ser alterados pela API; tabelas de fatura/compras só mudam pelas funções de negócio.
- **Cabeçalhos de segurança**: CSP restritiva, HSTS, `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **Exportações** protegidas contra injeção de fórmulas em planilhas.
- Argumentos de Server Actions **não** são registrados nos logs do servidor de desenvolvimento.

---

## Rodar localmente

O projeto inclui um stack Supabase completo em Docker (Postgres, Auth, REST, Storage, Mailpit para e-mails e um gateway na porta 54321). Nada depende de serviços externos.

**Pré-requisitos**: Node.js ≥ 20.9, npm, Docker com Docker Compose.

```bash
npm install
npm run local:init      # gera segredos aleatórios em supabase/docker/.env e .env.local
npm run local:up        # sobe o Supabase local (Docker)
npm run db:migrate      # aplica supabase/migrations
npm run setup:admin -- --email voce@exemplo.com --name "Seu Nome" --password
npm run dev             # http://localhost:3000
```

| Serviço local | Endereço |
| --- | --- |
| Aplicação | http://localhost:3000 |
| API Supabase (gateway) | http://localhost:54321 |
| Postgres | `postgresql://postgres:<senha gerada>@localhost:54322/postgres` |
| Mailpit (e-mails de convite e redefinição) | http://localhost:54324 |

Outros comandos: `npm run local:down` (para o stack), `npm run db:reset` (apaga e recria o banco **local**; recusa URLs que não sejam locais).

Depois de entrar como SUPER ADMIN, crie clientes em **Gerenciar clientes → Novo cliente**. Os e-mails de convite chegam no Mailpit.

---

## Criar o primeiro SUPER ADMIN

Não existe nenhuma credencial padrão no código. O primeiro administrador é criado por um script que roda na sua máquina com a chave de serviço (lida do `.env.local`, nunca enviada ao navegador):

```bash
# Recomendado: convite por e-mail (você define a senha pelo link)
npm run setup:admin -- --email voce@empresa.com --name "Seu Nome"

# Alternativa: definir a senha agora (prompt oculto; mínimo de 12 caracteres)
npm run setup:admin -- --email voce@empresa.com --name "Seu Nome" --password
```

O script recusa criar um segundo SUPER ADMIN, a menos que você passe `--force`. Ele chama a função `promote_to_super_admin`, que só pode ser executada pelo `service_role` e grava o evento na auditoria.

Alternativa sem o script (produção): crie o usuário em *Supabase → Authentication → Users → Add user* e execute no *SQL Editor*:

```sql
select public.promote_to_super_admin('voce@empresa.com');
```

---

## Testes

| Comando | O que cobre | Requer |
| --- | --- | --- |
| `npm test` | Unitários: dinheiro em centavos, parcelamento, datas, regras de fatura, períodos, validações, CSV/XLSX/PDF | nada |
| `npm run test:integration` | Banco real: RLS e isolamento entre clientes, acesso de suporte, proteção de colunas, receitas/despesas, transferências, cartões, faturas, parcelas, contas recorrentes, relatórios, limites de plano, criação de clientes | stack local + migrações |
| `npm run test:e2e` | Navegador (Playwright): login, logout, rotas protegidas, recuperação de senha por e-mail, troca de senha, admin cria cliente (convite e senha temporária com troca obrigatória), suspensão/reativação/exclusão, auditoria, privacidade dos dados com e sem autorização, planos e configurações, fluxo financeiro completo, exportações, isolamento entre clientes e layout móvel sem rolagem horizontal | stack local + migrações (o servidor `next dev` é iniciado automaticamente) |
| `npm run typecheck` / `npm run lint` | Tipos e lint | nada |

Os testes de integração e E2E criam usuários temporários e os removem ao final. **Não os execute contra um banco de produção.**

---

## Deploy em produção (Supabase + Vercel)

### 1. Supabase

1. Crie um projeto em <https://supabase.com>.
2. **Aplique as migrações** (com a connection string do banco em `DATABASE_URL`):
   ```bash
   DATABASE_URL="postgresql://postgres:SENHA@db.SEU-PROJETO.supabase.co:5432/postgres" npm run db:migrate
   ```
   (Ou, com o Supabase CLI: `supabase link` e `supabase db push` — as migrações estão em `supabase/migrations`.)
3. **Authentication → Sign In / Providers → Email**: mantenha *Email* habilitado e **desative "Allow new users to sign up"** (só o admin cria contas).
4. **Authentication → URL Configuration**:
   - *Site URL*: `https://seu-dominio.vercel.app`
   - *Redirect URLs*: `https://seu-dominio.vercel.app/**`
5. **Authentication → Emails → Templates** (recomendado; funciona em qualquer navegador):
   - *Invite user*: link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/definir-senha`
   - *Reset password*: link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/definir-senha`

   Modelos prontos em `supabase/docker/volumes/templates/`. Com os templates padrão o sistema também funciona (rotas `/auth/callback` e `/definir-senha`), mas os links com `token_hash` são mais robustos.
6. **SMTP próprio** (*Project Settings → Authentication → SMTP Settings*): o SMTP embutido do Supabase tem limite baixo de envios e é só para testes. Configure um provedor (Resend, SendGrid, Amazon SES, Postmark…) para convites e redefinições em produção.
7. Anote em *Project Settings → API*: Project URL, chave `anon`/publishable e chave `service_role`.

### 2. Vercel

1. Importe o repositório na Vercel (framework detectado: Next.js).
2. Em *Settings → Environment Variables*, cadastre (Production e Preview):

   | Variável | Valor |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL do Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon/publishable |
   | `SUPABASE_SERVICE_ROLE_KEY` | chave service_role (**segredo**; nunca com prefixo `NEXT_PUBLIC_`) |
   | `NEXT_PUBLIC_SITE_URL` | `https://seu-dominio.vercel.app` |

3. Faça o deploy e, em seguida, [crie o primeiro SUPER ADMIN](#criar-o-primeiro-super-admin) apontando o `.env.local` para o projeto de produção (ou pelo SQL Editor).
4. Entre em `/login`, ajuste a marca em **Configurações** e cadastre os clientes.

Veja `.env.example` para a lista completa de variáveis.

---

## Estrutura do projeto

```
src/
  app/                 rotas (App Router)
    (auth)/            login, esqueci-senha, definir-senha, trocar-senha, conta-suspensa
    app/               área do cliente (dashboard, lançamentos, contas, cartões, pagar/receber,
                       categorias, orçamentos, metas, relatórios, perfil)
    admin/             painel SUPER ADMIN (visão geral, clientes, planos, configurações,
                       auditoria, perfil, visualização de suporte)
    api/export         exportação PDF / Excel / CSV
    api/anexos/[id]    download de anexos (via RLS)
    auth/              callbacks dos links de e-mail
  components/          UI (botões, tabelas responsivas, diálogos), layout e gráficos
  features/            telas por domínio (formulários e listas)
  lib/                 dinheiro, datas, regras de fatura, períodos, validações (Zod), exportação
  server/              cliente Supabase do servidor, sessão/autorização, Server Actions,
                       consultas, auditoria, relatórios
  proxy.ts             renovação de sessão e proteção de rotas
supabase/
  migrations/          esquema, regras financeiras, RLS, gatilhos, storage
  docker/              stack Supabase local (compose, gateway, templates de e-mail)
scripts/               local-init, db-migrate, db-reset, create-admin
tests/                 unit/, integration/, e2e/
```

---

## Regras financeiras

- **Valores em centavos inteiros** (`bigint`) em todo o sistema; parcelas dividem o total sem perda (o centavo restante vai para as primeiras parcelas).
- **Saldo atual** considera apenas lançamentos efetivados com data até hoje (no fuso do cliente). Lançamentos futuros e pendentes entram apenas no **saldo previsto**.
- **Transferências** movimentam as duas contas e **não** contam como receita nem despesa.
- **Cartão de crédito**: a compra gera as parcelas como despesas nas faturas (pelo dia de fechamento, com ajuste para meses curtos). O **pagamento da fatura** reduz o saldo da conta, mas **não** cria nova despesa (sem duplicidade). Limite disponível = limite − parcelas não pagas.
- **Contas a pagar/receber**: ao pagar, gera o lançamento correspondente; o estorno o remove. Recorrência (semanal, mensal ou anual) gera as próximas ocorrências automaticamente; contas vencidas são destacadas e aparecem nas notificações.
- **Categorias** podem ser desativadas sem afetar o histórico.
- Operações de várias etapas (compra parcelada, pagamento de fatura, pagamento de conta) rodam em **funções transacionais** no banco.
- **Limites de plano** (contas, cartões, lançamentos/mês, metas) são aplicados pelo banco.

---

## Limitações conhecidas

- **Pagamentos**: planos e assinaturas são geridos manualmente pelo admin. Os campos para integração com gateway (`gateway_*`) existem, mas **nenhum gateway está integrado** e nenhum pagamento é simulado.
- **Lembretes** de vencimento são exibidos dentro do sistema (sino de notificações e dashboard). Não há envio de lembretes por e-mail/push.
- **Anexos**: até 10 MB por arquivo (PDF, PNG, JPEG, WebP, TXT e CSV), em bucket privado. O acesso de suporte não inclui anexos.
- O admin altera dados de cadastro do cliente, mas não o e-mail de acesso.
