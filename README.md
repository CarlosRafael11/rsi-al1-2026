# Sistema de Gestão de Inventário — Cruz Vermelha

Projeto completo com **frontend e backend no mesmo servidor Strapi**, autenticação por JWT, perfis de acesso, gestão de produtos, pedidos de apoio, movimentos de stock, alertas e exportação de relatórios CSV.

## 1. Requisitos

- Node.js 20, 22 ou 24.
- npm 9 ou superior.
- Windows 10/11, Linux ou macOS.

## 2. Instalação no Windows

1. Extrair o ZIP.
2. Abrir a pasta `inventario-cruz-vermelha-final` no Visual Studio Code.
3. Abrir um terminal nessa pasta.
4. Executar:

```powershell
npm install
npm run develop
```

Também pode executar o ficheiro `INICIAR_APLICACAO.bat`. Na primeira execução, o script instala automaticamente as dependências.

## 3. Endereços

Aplicação de inventário:

```text
http://localhost:1337/index.html
```

Administração técnica do Strapi:

```text
http://localhost:1337/admin
```

A conta do `/admin` é independente das contas da aplicação. Na primeira utilização do painel do Strapi, será pedido que crie um administrador técnico.

## 4. Acesso inicial da aplicação

```text
Email: gestor@cruzvermelha.local
Palavra-passe: CruzVermelha2026!
```

A conta é criada automaticamente quando a base de dados está vazia. Antes de colocar o sistema num servidor real, altere estes valores no ficheiro `.env`.

## 5. Perfis de acesso

| Funcionalidade | Gestor | Operador | Consulta |
|---|:---:|:---:|:---:|
| Consultar dashboard, produtos, pedidos e movimentos | Sim | Sim | Sim |
| Exportar relatórios CSV | Sim | Sim | Sim |
| Criar e editar produtos | Sim | Sim | Não |
| Registar entradas, saídas e ajustes de stock | Sim | Sim | Não |
| Criar e editar pedidos de apoio | Sim | Sim | Não |
| Entregar pedidos e descontar stock | Sim | Sim | Não |
| Eliminar/desativar produtos e pedidos | Sim | Não | Não |
| Criar, editar, bloquear e atribuir perfis a utilizadores | Sim | Não | Não |

As permissões são criadas automaticamente no arranque. O frontend também oculta os menus e botões que o utilizador não pode usar, mas a validação principal é sempre efetuada no backend.

## 6. Funcionalidades concluídas

- Login seguro com JWT.
- Perfis `Gestor`, `Operador` e `Consulta`.
- Gestão de utilizadores pelo Gestor.
- Criação, edição, pesquisa e filtragem de produtos.
- SKU automático quando o campo não é preenchido.
- Controlo de stock mínimo.
- Alertas de stock baixo, produtos expirados e produtos a expirar em 30 dias.
- Entradas, saídas, ajustes e histórico auditável de stock.
- Pedidos de apoio com vários produtos e quantidades diferentes.
- Estados: Pendente, Aprovado, Em preparação, Entregue e Rejeitado.
- Verificação de stock antes da entrega.
- Desconto automático de stock ao entregar um pedido.
- Registo do responsável por cada movimento.
- Dashboard com indicadores, categorias, estados de pedidos e alertas.
- Exportação de produtos e pedidos para CSV.
- Interface responsiva para computador, tablet e telemóvel.
- Base de dados SQLite local, sem dados de demonstração.

## 7. Fluxo de teste recomendado

1. Iniciar sessão como Gestor.
2. Criar um produto com quantidade `20` e stock mínimo `5`.
3. Abrir o menu **Pedidos de apoio** e criar um pedido com `3` unidades desse produto.
4. Clicar em **Entregar**.
5. Confirmar que o produto passa de `20` para `17` unidades.
6. Abrir **Movimentos** e confirmar a saída associada ao pedido.
7. Criar um utilizador Operador e outro Consulta.
8. Iniciar sessão com cada conta para confirmar as diferenças de acesso.

## 8. Base de dados

Por omissão, a aplicação utiliza:

```text
.tmp/data.db
```

Para recomeçar com uma base vazia:

1. Parar o servidor com `Ctrl + C`.
2. Eliminar a pasta `.tmp`.
3. Executar novamente `npm run develop`.

Os perfis e o Gestor inicial serão recriados automaticamente.

## 9. Estrutura principal

```text
config/                         Configuração do Strapi e da base de dados
public/                         Frontend completo
  index.html
  styles.css
  js/api.js
  js/app.js
src/
  index.ts                      Criação automática de perfis e Gestor inicial
  api/inventory/                API privada utilizada pelo frontend
  api/product/                  Modelo de produtos
  api/request/                  Modelo de pedidos
  api/request-item/             Linhas de cada pedido
  api/stock-movement/           Histórico de stock
  extensions/users-permissions/ Campos adicionais dos utilizadores
```

## 10. Segurança para produção

O projeto está pronto para avaliação e utilização local. Para publicação num servidor real:

- alterar todas as chaves do `.env`;
- alterar a palavra-passe inicial;
- usar HTTPS;
- configurar cópias de segurança da base de dados;
- não enviar o ficheiro `.env` para repositórios públicos;
- considerar PostgreSQL ou MySQL para uma utilização com vários utilizadores em simultâneo.

## 11. Comandos úteis

```powershell
npm run develop   # desenvolvimento
npm run build     # compilar o painel administrativo
npm run start     # executar a versão compilada
```
