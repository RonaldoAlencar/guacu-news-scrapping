# Guaçu News Scraping

Coleta notícias de Mogi Guaçu, Mogi Mirim e da Baixa Mogiana e envia a manchete em negrito, com a foto de capa e o link para um grupo de WhatsApp pelo [Evolution Go](https://github.com/evolution-foundation/evolution-go).

Fluxo: cron 8h e 18h (America/Sao_Paulo) → scrapers → MySQL (dedupe por link) → Redis/BullMQ → WhatsApp.

## Fontes

- [O Regional](https://oregional.net/topico/mogiguacu/)
- [Portal da Cidade Mogi Mirim](https://mogimirim.portaldacidade.com/noticias)
- [Guaçu Agora](https://guacuagora.com.br/) (Playwright, por causa do Cloudflare)
- [Gazeta Guaçuana](https://www.gazetaguacuana.com.br/) (Playwright; o servidor responde 403 no fetch simples)
- [Tribuna do Guaçu](https://portaltribunadoguacu.com.br/) (só matérias locais)
- [Mogi Guaçu Acontece](https://mogiguacuacontece.com.br/)
- [O Impacto](https://oimpactomogi.com.br/tag/mogi-guacu/) (tags Mogi Guaçu e Mogi Mirim)
- [G1 Campinas e Região](https://g1.globo.com/sp/campinas-regiao/) (RSS filtrado pelas duas cidades)

## Homelab

O app **não** sobe MySQL, Redis nem Evolution. Usa os serviços que já existem no homelab:

| Serviço | Como o container acessa |
|---------|-------------------------|
| MySQL 8 (`database-mysql8`, porta 3306) | rede externa `dbnet`, host `mysql` |
| Redis (`redis`, porta 6379, sem senha) | `host.docker.internal`, `REDIS_DB=2` |
| Evolution Go (porta 4000) | `http://192.168.15.200:4000` |

O MySQL roda em outro Compose e só aceita conexões de dentro da rede `dbnet`
(o `127.0.0.1:3306` do host não é acessível pelo bridge padrão). Por isso o
Compose declara `dbnet` como rede externa e o app entra nela.

O schema (`database news`, tabela `news`) é criado/atualizado no boot. A coluna
`image_url` é adicionada automaticamente em tabelas antigas. Health check na
porta **3015** (a 3000 do homelab já está ocupada).

## Funcionamento do envio

1. Os scrapers coletam a notícia e a imagem da capa (tag `<img>` da listagem, `media:content`/`enclosure` no RSS).
2. Se a listagem não trouxer imagem, `EnrichNewsImage` abre a página da matéria e lê o `og:image` (limite de 8 páginas por fonte).
3. O worker envia a notícia como **imagem com legenda** via `/send/media` (`url` + `type: "image"`, formato do Evolution Go). Se o envio de mídia falhar, cai automaticamente para texto, para a notícia nunca se perder.
4. O título vai em negrito (o WhatsApp não permite alterar o tamanho da fonte).

### Segurança

- A URL da imagem vem de sites de terceiros e quem baixa é a Evolution, de dentro do homelab. Antes do envio, `isSafeImageUrl` só aceita host público em http(s): IP de rede local, loopback, Tailscale (100.64/10), nomes sem ponto (`mysql`, `evolution-go`) e `.local` fazem a notícia sair como texto.
- A rota `POST /webhook/evolution` fica **desligada (404)** sem `WHATSAPP_WEBHOOK_TOKEN`. Com o token, a Evolution precisa chamar `.../webhook/evolution?token=<valor>` (ou mandar o header `X-Webhook-Token`), e o corpo tem limite de 1 MB. Hoje o app não usa o webhook: a confirmação de entrega é consultada na API.
- O container roda como `pwuser` (o Chromium abre sites de terceiros com `--no-sandbox`).

## Deploy

No homelab o padrão é o mesmo da landing da Bianca: um `docker compose up -d --build`.

```bash
chmod +x deploy.sh
./deploy.sh
```

O script envia o projeto para `/mnt/hd_externo/apps/guacu-news-scrapping/` e sobe o container `guacu-news-scrapping`.

**O `.env` não vai no deploy.** Cada máquina tem o seu, e o do servidor já existe:

| Onde | `MYSQL_HOST` | `WHATSAPP_API_URL` | Observação |
|------|--------------|--------------------|------------|
| servidor | `mysql` | `http://192.168.15.200:4000` | fala com o MySQL pela rede `dbnet` |
| WSL/local | `192.168.15.200` | `http://192.168.15.200:4000` | precisa da API key da instância `bot` |

O `deploy.sh` aborta se não achar `${REMOTE}/.env` no servidor, em vez de enviar o seu.

Health: `http://192.168.15.200:3015/health`

## Desenvolvimento local

```bash
cp .example.env .env
# aponte MYSQL_* e REDIS_* para o homelab (192.168.15.200)

npm install
npm run playwright:install
npm run start:dev
```

Coleta única, só listando no terminal (sem MySQL, Redis ou WhatsApp):

```bash
npm run scrape:once
```

`npm run database:seed` **apaga** a tabela `news` e só roda com `CONFIRM_DROP=true`. Não use no MySQL do homelab.

## Variáveis de ambiente

Veja [`.example.env`](.example.env). As que o app usa de fato:

| Variável | Função |
|----------|--------|
| `WHATSAPP_API_URL` | Base da Evolution, sem barra no final |
| `WHATSAPP_INSTANCE_NAME` | Nome da instância, usado só nos logs |
| `WHATSAPP_API_KEY` | Token da instância no Evolution Go (header `apikey`) |
| `WHATSAPP_GROUP_ID` | Número ou JID do grupo |
| `MYSQL_*` | Banco de deduplicação no MySQL do homelab |
| `REDIS_*` | Fila BullMQ no Redis do homelab |
| `HEALTH_PORT` | Porta do `/health` (dentro do container: 3000) |
| `SEND_DELAY_MS` | Intervalo entre envios no WhatsApp |
| `DRY_RUN` / `RUN_ONCE` | Listar sem persistir/enviar |

No Compose, `MYSQL_HOST` vai para `mysql` (rede `dbnet`), `REDIS_HOST` para
`host.docker.internal` e `WHATSAPP_API_URL` para `http://192.168.15.200:4000`.

## Testes

```bash
npm test
```

Os testes usam fixtures HTML/RSS. Não batem na rede.
