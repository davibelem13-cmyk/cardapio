// Cardápio de exemplo usado só no modo de teste (?demo)
window.CARD_DEMO = [
  ['Prato feito de frango','Frango grelhado com arroz, feijão, salada e farofa','Pratos do dia',20,'photo-1762631383556-7fa1365898b7'],
  ['Prato feito de carne','Carne acebolada com arroz, feijão, salada e farofa','Pratos do dia',22,'photo-1676471984382-a6dd86b507e9'],
  ['Feijoada','Feijoada completa com arroz, couve, farofa e laranja','Pratos do dia',28,'photo-1628521061262-19b5cdb7eee5'],
  ['Bife acebolado com fritas','Bife acebolado, arroz, feijão e batata frita','Carnes',26,'photo-1676471980189-08de3e001215'],
  ['Bife a cavalo','Bife com ovo frito, arroz e feijão','Carnes',25,'photo-1672856399675-8c099efbe0e2'],
  ['Frango à parmegiana','Filé de frango empanado com molho e queijo, arroz e fritas','Frango',26,'photo-1762631383362-bad467f94a8d'],
  ['Peixe grelhado','Filé de peixe grelhado com legumes, arroz e salada','Peixe',27,'photo-1519708227418-c8fd9a32b7a2'],
  ['Porção de batata frita','Porção extra para acompanhar o almoço','Porções',12,'photo-1630384060421-cb20d0e0649d'],
  ['Suco de laranja','Natural, copo de 400 ml','Bebidas',7,'photo-1600271886742-f049cd451bba'],
  ['Refrigerante lata','350 ml, vários sabores','Bebidas',6,'photo-1696739696220-8d2e27465662'],
  ['Pudim de leite','Fatia do pudim da casa','Sobremesa',7,'photo-1780798465831-de1e4d58ee46']
].map(function (r, i) {
  return { id: 'demo-' + i, nome: r[0], descricao: r[1], categoria: r[2], preco: r[3],
    foto_url: 'https://images.unsplash.com/' + r[4], disponivel: true, ordem: i };
});
