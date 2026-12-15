# Cardápio com painel do dono

Site estático (sem build). Dados do restaurante em `config.js`.
- Cardápio: `/` (comidas disponíveis do Supabase, pedido pelo WhatsApp). Teste sem banco: `/?demo`.
- Painel: `/painel` (login Supabase + linha em `card_admins`). Teste sem banco: `/painel?demo`.
- Banco: Supabase "sites-lojas", tabelas `card_comidas` e `card_admins`, fotos no bucket `card-fotos`.
