<h1 align="center">Payflow</h1>

<p align="center">
  API de pagamentos e assinaturas para o mercado brasileiro: <b>Pix</b>, <b>cartão</b>, cobrança recorrente e webhooks assinados.<br/>
  Construída com NestJS, PostgreSQL, Redis e BullMQ.
</p>

<p align="center">
  <a href="https://github.com/augustodmo/payflow/actions/workflows/ci.yml"><img src="https://github.com/augustodmo/payflow/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white" alt="Node 22" />
  <img src="https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Redis-BullMQ-DC382D?logo=redis&logoColor=white" alt="Redis + BullMQ" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/licença-MIT-blue" alt="MIT" /></a>
</p>

---

Construí o Payflow para estudar os problemas que aparecem quando o código mexe com dinheiro: o cliente que clica duas vezes em "pagar", o webhook que precisa chegar mesmo com o servidor do lojista fora do ar, a renovação de assinatura que não pode cobrar duas vezes quando dois workers rodam ao mesmo tempo.

O adquirente e o banco são simulados, mas todo o resto funciona como em produção. O QR Code Pix é um BR Code válido, os webhooks são assinados com HMAC e as concorrências são resolvidas no banco de dados.

<p align="center">
  <img src="docs/swagger.png" alt="Documentação da API no Swagger" width="820" />
</p>

## Destaques

| | |
| --- | --- |
| **Idempotência** | Qualquer `POST` aceita o header `Idempotency-Key`. Uma requisição repetida devolve a resposta original, e 8 requisições simultâneas com a mesma chave geram exatamente um pagamento (há teste para isso). |
| **Outbox transacional** | A mudança de estado e o registro "preciso notificar" são gravados na mesma transação. Nenhum webhook sai de um pagamento que sofreu rollback, e nenhum se perde se o Redis cair logo depois do commit. |
| **Webhooks assinados** | Assinatura `HMAC-SHA256` com timestamp (protege contra replay) e até 8 tentativas com backoff exponencial. O histórico de cada entrega fica disponível na API. |
| **Pix de verdade** | O "copia e cola" segue o manual do BR Code do Banco Central, com CRC16 validado contra o exemplo oficial. A cobrança expira sozinha por um job agendado. |
| **Assinaturas com retentativa** | Se a renovação falhar, o sistema tenta de novo em 1, 3 e 5 dias e só então cancela. Uma assinatura do dia 31 renova em 28/29 de fevereiro e volta para 31 em março. |
| **Concorrência no banco** | `SELECT ... FOR UPDATE` evita estornar mais do que foi pago, e `FOR UPDATE SKIP LOCKED` permite vários workers renovando assinaturas em paralelo sem pegar a mesma linha. |
| **Documentos brasileiros** | CPF e CNPJ, incluindo o novo **CNPJ alfanumérico**, validados com a minha biblioteca [`@augustodmo/br-validators`](https://github.com/augustodmo/br-validators). |
| **Multi-tenant** | Cada lojista tem sua chave de API (guardada apenas como hash SHA-256). Recursos de outro lojista respondem 404, como se não existissem. |

## Arquitetura

```mermaid
flowchart LR
    client([Lojista]) -->|HTTPS + API key| api[API<br/>NestJS]
    api --> pg[(PostgreSQL)]
    api -->|enfileira| redis[(Redis<br/>BullMQ)]
    worker[Worker<br/>NestJS] --> redis
    worker --> pg
    worker -->|POST assinado| hook([Endpoint do lojista])

    subgraph worker_jobs [Jobs do worker]
      direction TB
      j1[Entrega de webhooks]
      j2[Expiração de Pix]
      j3[Renovação de assinaturas]
      j4[Relay do outbox]
    end
    worker -.- worker_jobs
```

A API e o worker usam o mesmo código e a mesma imagem Docker. Muda só o ponto de entrada (`dist/main.js` ou `dist/worker.js`), então dá para escalar os dois de forma independente.

### Idempotência

```mermaid
sequenceDiagram
    participant C as Cliente
    participant A as API
    participant DB as PostgreSQL

    C->>A: POST /v1/payments (Idempotency-Key: pedido-42)
    A->>DB: INSERT idempotency_key ... ON CONFLICT DO NOTHING
    alt chave nova
        A->>DB: cria o pagamento
        A->>DB: salva status + corpo da resposta
        A-->>C: 201 Created
    else chave já usada com o mesmo corpo
        A-->>C: resposta original + Idempotent-Replayed: true
    else mesma chave, corpo diferente
        A-->>C: 422 idempotency_key_reused
    else requisição original ainda rodando
        A-->>C: 409 idempotency_request_in_progress
    end
```

Os erros 4xx também ficam guardados. Se a primeira tentativa de assinatura voltou `402 card_declined`, repetir com a mesma chave devolve o mesmo 402 sem cobrar o cartão de novo. Os erros 5xx liberam a chave, porque o resultado é incerto e o cliente precisa poder tentar outra vez.

### Webhooks (outbox)

```mermaid
sequenceDiagram
    participant S as Serviço
    participant DB as PostgreSQL
    participant Q as BullMQ
    participant W as Worker
    participant L as Lojista

    S->>DB: BEGIN
    S->>DB: UPDATE payments SET status = 'paid'
    S->>DB: INSERT event + webhook_deliveries (pending)
    S->>DB: COMMIT
    S->>Q: enfileira entrega (jobId = id da entrega)
    W->>Q: consome
    W->>L: POST + Payflow-Signature
    alt 2xx
        W->>DB: delivery = succeeded
    else erro ou timeout
        W->>DB: registra tentativa
        Q-->>W: nova tentativa (30s, 1min, 2min, 4min...)
    end
    Note over DB,Q: Um job a cada minuto reenfileira entregas "pending" que nunca chegaram ao Redis.<br/>Como o jobId é o id da entrega, não há duplicidade.
```

### Estados

```mermaid
stateDiagram-v2
    direction LR
    state "Pagamento" as payment {
        [*] --> pending: Pix criado
        [*] --> paid: cartão aprovado
        [*] --> failed: cartão recusado
        pending --> paid: pagador paga
        pending --> expired: prazo vence
        pending --> canceled: lojista cancela
        paid --> refunded: estorno total
    }
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> trialing: plano com trial
    [*] --> active: 1ª cobrança aprovada
    trialing --> active: cobrança no fim do trial
    active --> active: renovação aprovada
    active --> past_due: renovação recusada
    past_due --> active: retentativa aprovada
    past_due --> canceled: 4ª falha
    active --> canceled: cancelamento
```

## Rodando

### Com Docker

```bash
docker compose up --build
```

Isso sobe Postgres, Redis, aplica as migrations e inicia a API e o worker. A documentação fica em **http://localhost:3000/docs**.

### Localmente

Requisitos: Node 22+, pnpm, PostgreSQL e Redis (`docker compose up postgres redis -d` resolve).

```bash
cp .env.example .env
pnpm install
pnpm db:migrate
pnpm dev          # API em http://localhost:3000
pnpm dev:worker   # em outro terminal
```

## Usando a API

```bash
# 1. Crie uma conta. A chave aparece só nesta resposta.
curl -X POST localhost:3000/v1/merchants \
  -H 'Content-Type: application/json' \
  -d '{"name":"Café do Augusto","email":"eu@exemplo.com","city":"Maringá"}'

export KEY=sk_test_...

# 2. Cadastre um endpoint de webhook (https://webhook.site serve para testar)
curl -X POST localhost:3000/v1/webhook-endpoints \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -d '{"url":"https://webhook.site/SEU-ID","events":["payment.paid"]}'

# 3. Gere uma cobrança Pix de R$ 49,90
curl -X POST localhost:3000/v1/payments \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: pedido-1042' \
  -d '{"amount":4990,"method":"pix","description":"Pedido #1042"}'

# 4. Simule o pagamento. O webhook chega em seguida.
curl -X POST localhost:3000/v1/sandbox/payments/pay_.../pay-pix -H "Authorization: Bearer $KEY"
```

Resposta do passo 3 (resumida):

```json
{
  "object": "payment",
  "id": "pay_ImzQvqkkOckr5L8VPbbR",
  "status": "pending",
  "method": "pix",
  "amount": 4990,
  "pix": {
    "copyPaste": "00020101021226760014br.gov.bcb.pix2554pix.payflow.dev/qr/v2/5mUN...520400005303986540549.905802BR5915CAFE DO AUGUSTO6007MARINGA62070503***6304A7EB",
    "expiresAt": "2026-10-23T18:29:35.406Z"
  }
}
```

O arquivo [`docs/payflow.http`](docs/payflow.http) traz o fluxo completo (cartão, estorno, assinatura e retentativas) para rodar direto do VS Code com a extensão REST Client.

### Cartões de teste

| Número | Comportamento |
| --- | --- |
| `4242 4242 4242 4242` | Aprovado |
| `4000 0000 0000 0002` | Recusado (`card_declined`) |
| `4000 0000 0000 9995` | Recusado por saldo (`insufficient_funds`) |
| `4000 0000 0000 0341` | Aprova a primeira cobrança e recusa as renovações. Serve para ver as retentativas da assinatura |

Qualquer outro número que passe no algoritmo de Luhn é aprovado. A bandeira é detectada pelo BIN: Visa, Mastercard, Amex, **Elo** e **Hipercard**.

### Verificando a assinatura de um webhook

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

// header: "t=1792778375,v1=e2f07f3a..."
function isFromPayflow(rawBody: string, header: string, secret: string) {
  const { t, v1 } = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // replay antigo

  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  const received = Buffer.from(v1, 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}
```

## Testes

```bash
pnpm test         # unitários: BR Code, Luhn, assinatura, ciclo de cobrança...
pnpm test:e2e     # ponta a ponta com PostgreSQL e Redis reais
```

São **84 testes unitários** e **48 testes e2e**, que cobrem cerca de 90% das linhas. Os e2e sobem a API e o worker completos e conversam com um servidor HTTP local fazendo o papel do lojista. Alguns dos cenários testados:

- 8 requisições simultâneas com a mesma `Idempotency-Key` geram um único pagamento;
- 5 estornos simultâneos de R$ 30 num pagamento de R$ 100: três passam, dois são recusados e o total nunca ultrapassa o valor pago;
- o webhook recebido é verificado com o secret do endpoint e falha com outro secret;
- a assinatura falha 4 vezes, e os intervalos entre tentativas são exatamente 1, 3 e 5 dias.

O CI roda lint, tipos, testes unitários, e2e (com Postgres e Redis como services do GitHub Actions) e o build da imagem Docker.

## Estrutura

```
src/
├── main.ts / worker.ts        # pontos de entrada: API e worker
├── common/
│   ├── auth/                  # guard de API key
│   ├── idempotency/           # interceptor + serviço de idempotência
│   └── http/                  # filtro de erros, paginação por cursor
├── database/                  # schema Drizzle e migrations
├── modules/
│   ├── payments/              # Pix (BR Code), cartão, estornos, máquina de estados
│   ├── subscriptions/         # assinaturas, renovação e retentativas
│   ├── webhooks/              # endpoints, assinatura HMAC, envio
│   ├── events/                # eventos e unit of work (outbox)
│   └── ...                    # merchants, customers, payment-methods, plans, sandbox
└── jobs/                      # processors do BullMQ e agendamentos
test/                          # e2e
```

As regras de negócio que não dependem de framework (`br-code.ts`, `card.ts`, `billing-cycle.ts`, `signature.ts`, `payment-status.ts`) são funções puras, testadas isoladamente.

## Decisões e limitações

Algumas escolhas foram feitas conscientemente para manter o escopo de um projeto de estudo:

- **Adquirente simulado.** Num sistema real, a autorização do cartão é uma chamada de rede. Ela não deveria acontecer dentro de uma transação do banco, e sim em duas fases (registrar a tentativa, chamar o adquirente, gravar o resultado).
- **Idempotência fora da transação do handler.** A chave e o resultado são gravados em transações separadas da operação. Uma falha entre as duas libera a chave depois de 60 segundos. A versão mais robusta usa "fases atômicas" na mesma transação.
- **Secret do webhook em texto puro.** Ele precisa ser legível para assinar os envios. Em produção ficaria cifrado (KMS ou Vault).
- **SSRF.** Em produção só são aceitas URLs HTTPS públicas, mas a proteção completa também resolveria o DNS no momento do envio.
- **Rate limit em memória.** Com várias instâncias da API, o storage do throttler iria para o Redis.

## Licença

[MIT](./LICENSE) © Augusto Eduardo
