// Cardápio de exemplo usado só no modo de teste (?demo)
window.CARD_DEMO = [
  ['Prato feito de frango','Arroz, feijão, frango grelhado, salada e farofa','Pratos do dia',22,'photo-1772693471187-6e7d364f99ee'],
  ['Bife acebolado com fritas','Bife de alcatra acebolado, arroz e batata frita','Pratos do dia',28,'photo-1676471980189-08de3e001215'],
  ['X-Burguer','Pão, hambúrguer, queijo, alface e tomate','Lanches',18,'photo-1606131731446-5568d87113aa'],
  ['Batata frita','Porção bem sequinha, serve 2 pessoas','Lanches',15,'photo-1630384060421-cb20d0e0649d'],
  ['Pizza marguerita','Molho de tomate, mussarela, tomate e manjericão','Pizzas',45,'photo-1513104890138-7c749659a591'],
  ['Pudim de leite','Fatia do pudim da casa com calda de caramelo','Sobremesas',9,'photo-1780798465831-de1e4d58ee46'],
  ['Suco de laranja','Natural, copo de 400 ml','Bebidas',8,'photo-1600271886742-f049cd451bba']
].map(function (r, i) {
  return { id: 'demo-' + i, nome: r[0], descricao: r[1], categoria: r[2], preco: r[3],
    foto_url: 'https://images.unsplash.com/' + r[4], disponivel: true, ordem: i };
});
