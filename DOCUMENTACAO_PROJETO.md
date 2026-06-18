# Documentação do Projeto

## Sistema de Gestão de Inventário da Cruz Vermelha

### Objetivo

A plataforma centraliza o registo e o controlo de bens recebidos pela Cruz Vermelha, os pedidos de apoio realizados para beneficiários, as entregas efetuadas e todos os movimentos de stock. O sistema reduz erros manuais, impede entregas sem stock suficiente e garante que cada utilizador só acede às operações autorizadas pelo seu perfil.

### Utilizadores

- **Gestor:** administra utilizadores e perfis, consulta todos os dados, gere produtos e pedidos, efetua movimentos, elimina registos sem histórico e exporta relatórios.
- **Operador:** executa as tarefas operacionais de inventário e pedidos, mas não administra utilizadores nem elimina registos.
- **Consulta:** visualiza informação e exporta relatórios, sem poder alterar dados.

### Arquitetura

```text
Browser
  └── Frontend HTML/CSS/JavaScript
        └── API REST privada /api/inventory/*
              ├── Autenticação JWT e perfis
              ├── Regras de negócio
              └── Strapi 5
                    └── SQLite
```

O frontend é servido pelo próprio Strapi, evitando problemas de CORS e simplificando a execução do trabalho.

### Entidades

#### Produto

- nome;
- SKU;
- categoria;
- unidade;
- quantidade atual;
- stock mínimo;
- localização;
- estado de conservação;
- datas de receção e validade;
- doador;
- código de barras;
- notas;
- estado ativo/inativo.

#### Pedido de apoio

- referência automática;
- beneficiário e contacto;
- data;
- prioridade;
- estado;
- data de entrega;
- notas;
- itens associados.

#### Item de pedido

Associa um produto ao pedido e guarda a quantidade pedida e a quantidade efetivamente entregue.

#### Movimento de stock

Regista o tipo, quantidade, stock anterior, stock final, motivo, data, produto, pedido associado e utilizador responsável.

### Regras de negócio

1. A quantidade de um produto nunca pode ficar negativa.
2. Alterações de quantidade são feitas por movimentos de stock e não por edição direta.
3. Um pedido tem pelo menos um produto.
4. O mesmo produto não pode aparecer duas vezes no mesmo pedido.
5. Um pedido rejeitado não pode ser entregue.
6. Um pedido entregue não pode voltar a ser editado ou eliminado.
7. Antes da entrega, o backend verifica o stock de todos os itens.
8. A entrega desconta o stock, atualiza os itens, cria movimentos e marca o pedido como entregue.
9. Produtos com histórico são desativados em vez de eliminados.
10. O utilizador Gestor não pode bloquear a própria conta nem retirar o próprio perfil de Gestor.

### Endpoints principais

| Método | Endpoint | Descrição |
|---|---|---|
| POST | `/api/auth/local` | Login |
| GET | `/api/inventory/me` | Utilizador autenticado |
| GET | `/api/inventory/dashboard` | Indicadores e alertas |
| GET/POST | `/api/inventory/products` | Listar/criar produtos |
| GET/PUT/DELETE | `/api/inventory/products/:id` | Consultar/editar/eliminar produto |
| POST | `/api/inventory/products/:id/stock` | Movimento de stock |
| GET/POST | `/api/inventory/requests` | Listar/criar pedidos |
| GET/PUT/DELETE | `/api/inventory/requests/:id` | Consultar/editar/eliminar pedido |
| POST | `/api/inventory/requests/:id/deliver` | Entregar pedido |
| GET | `/api/inventory/movements` | Histórico de stock |
| GET/POST | `/api/inventory/users` | Listar/criar utilizadores |
| PUT | `/api/inventory/users/:id` | Editar perfil, bloqueio ou palavra-passe |
| GET | `/api/inventory/reports/products.csv` | Relatório do inventário |
| GET | `/api/inventory/reports/requests.csv` | Relatório de pedidos |

### Requisitos não funcionais

- interface simples, moderna e responsiva;
- aplicação em português;
- validação no frontend e no backend;
- autenticação e autorização por perfil;
- histórico de operações para auditoria;
- respostas paginadas;
- pesquisa e filtros;
- ausência de dados falsos na base inicial;
- execução nos browsers atuais;
- possibilidade de migração futura de SQLite para MySQL ou PostgreSQL.

### Testes executados

- autenticação do Gestor inicial;
- consulta do perfil autenticado;
- criação de produto;
- criação de pedido com item;
- entrega do pedido;
- desconto correto do stock;
- criação automática do movimento de saída;
- criação de utilizadores Operador e Consulta;
- confirmação de acesso permitido a consultas;
- confirmação de bloqueio HTTP 403 nas operações não autorizadas.
