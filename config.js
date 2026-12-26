// Dados do restaurante (edite aqui)
window.CONFIG = {
  nome: 'Feijoada da Creuza',       // do cardápio antigo do restaurante
  subtitulo: 'Sabor caseiro que conquista!',
  whatsapp: '5587991704414',     // provisório: celular do David (o da Creuza é 5587988581501)
  horario: '',                      // ainda não informado: ex.: 'Almoço: seg a sáb, 11h às 14h'
  endereco: '',                     // ex.: 'Rua tal, 123, Centro'
  taxaEntrega: '',                  // sem taxa por enquanto (era 'R$ 2,00')
  acompanha: '',                    // ex.: 'arroz, feijão e salada' (aparece numa faixa; vazio esconde)
  // ordem das categorias no cardápio (as que não estiverem aqui vão no fim)
  // marmitas: dois tamanhos, 2 carnes inclusas, carne a mais custa carneExtra (igual na função card-pix)
  marmitas: [{ nome: 'Pequena', preco: 20 }, { nome: 'Grande', preco: 25 }],
  carnesInclusas: 2,
  carneExtra: 5,
  catsCarne: ['Carnes', 'Aves e peixe'],   // feijoada não pode ir com estas
  categorias: ['Feijões', 'Arroz e massas', 'Carnes', 'Aves e peixe', 'Acompanhamentos', 'Saladas'],
  supabaseUrl: 'https://wlthdwjoxmsaifydoggt.supabase.co',
  supabaseKey: 'sb_publishable_2ac0ety1GToPD8NnkU-3Xg_TB7s6QYQ',
  pixOnline: true,                 // Pix pago no próprio site (Mercado Pago). false = Pix combinado no WhatsApp
  loginDominio: 'cardapio.local'    // usuário "dono" vira dono@cardapio.local
};
