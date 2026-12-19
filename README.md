# Cardápio com painel do dono

Site estático (sem build). Dados do restaurante em `config.js`.
- Cardápio: `/` (comidas disponíveis do Supabase, pedido pelo WhatsApp). Teste sem banco: `/?demo`.
- Painel: `/painel` (login Supabase + linha em `card_admins`). Teste sem banco: `/painel?demo`.
- Banco: Supabase "sites-lojas", tabelas `card_comidas` e `card_admins`, fotos no bucket `card-fotos`.

## Pix pelo Mercado Pago
- Com `pixOnline: true` no `config.js`, quem escolhe Pix paga no próprio site: aparece o QR code e o copia e cola, o site confere o pagamento e só então libera o envio no WhatsApp com "Pix PAGO".
- Só funciona quando todos os pratos do pedido têm preço. Pedido com prato "a combinar" segue o Pix combinado no WhatsApp.
- O servidor é a função `card-pix` do Supabase (`supabase/functions/card-pix`). O preço é sempre conferido no banco.
- A cobrança fica na tabela `card_pix`; o pedido só entra em `card_pedidos` (e no painel) depois de pago.
- Segredos da função (Supabase > Edge Functions > Secrets): `MP_ACCESS_TOKEN` (token da conta Mercado Pago da dona), `MP_TESTE=1` só nos testes.
- Aviso automático do Mercado Pago (opcional): no painel do Mercado Pago, Webhooks, tópico Order, URL `https://txwdnzwedtmgbrkkllwz.supabase.co/functions/v1/card-pix?aviso=1`.
- Teste sem banco: `/?demo` simula o Pix e aprova em alguns segundos.
