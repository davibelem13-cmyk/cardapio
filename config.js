// Dados do restaurante (edite aqui)
window.CONFIG = {
  nome: 'Feijoada da Creuza',       // do cardápio antigo do restaurante
  subtitulo: 'Sabor caseiro que conquista!',
  whatsapp: '5587988581501',     // 87 98858-1501 (do cardápio antigo): DDI + DDD + número
  horario: '',                      // ainda não informado: ex.: 'Almoço: seg a sáb, 11h às 14h'
  endereco: '',                     // ex.: 'Rua tal, 123, Centro'
  taxaEntrega: 'R$ 2,00',
  acompanha: '',                    // ex.: 'arroz, feijão e salada' (aparece numa faixa; vazio esconde)
  // ordem das categorias no cardápio (as que não estiverem aqui vão no fim)
  categorias: ['Feijões', 'Arroz e massas', 'Carnes', 'Aves e peixe', 'Acompanhamentos', 'Saladas'],
  supabaseUrl: 'https://txwdnzwedtmgbrkkllwz.supabase.co',
  supabaseKey: 'sb_publishable_dXltVGAJVkThz8HwrGDOCA_kZ5Dgtjl',
  pixOnline: true,                 // Pix pago no próprio site (Mercado Pago). false = Pix combinado no WhatsApp
  loginDominio: 'cardapio.local'    // usuário "dono" vira dono@cardapio.local
};
