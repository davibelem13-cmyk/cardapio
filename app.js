(function () {
  'use strict';
  var C = window.CONFIG || {};
  var DEMO = /[?&]demo\b/.test(location.search);
  var $ = function (s) { return document.querySelector(s); };
  var comidas = [];
  var sacola = lerSacola();

  // ---------- utilidades ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function reais(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); }
  function foto(url, w) {
    if (!url) return '';
    if (/^https:\/\/images\.unsplash\.com\//.test(url) && url.indexOf('?') < 0) {
      return url + '?w=' + w + '&h=' + w + '&fit=crop&auto=format&q=70';
    }
    return url;
  }
  function urlSegura(u) { return /^https:\/\//.test(u || '') ? u : ''; }
  var PRATO_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="24" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 12v8a3 3 0 0 0 6 0v-8M8 12v26M43 12c-3 0-5 4-5 9h5v17" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';

  function lerSacola() {
    try { return JSON.parse(localStorage.getItem('card_sacola') || '{}') || {}; } catch (e) { return {}; }
  }
  function salvarSacola() { try { localStorage.setItem('card_sacola', JSON.stringify(sacola)); } catch (e) {} }

  // ---------- textos do topo ----------
  document.title = (C.nome || 'Cardápio') + ' · Cardápio';
  $('#nome').textContent = C.nome || 'Cardápio';
  $('#subtitulo').textContent = C.subtitulo || '';
  $('#horario').textContent = C.horario || '';
  $('#taxa').textContent = C.taxaEntrega ? 'Taxa de entrega ' + C.taxaEntrega : '';
  var hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#hoje').textContent = 'Cardápio de hoje · ' + hoje.charAt(0).toUpperCase() + hoje.slice(1);
  if (C.acompanha) $('#acompanha').innerHTML = '<b>Todo prato do almoço acompanha:</b> ' + esc(C.acompanha);
  else $('#acompanha').hidden = true;
  if (!C.horario) $('#horario').hidden = true;
  $('#rodape-nome').textContent = C.nome || '';
  $('#rodape-end').textContent = C.endereco || '';
  $('#rodape-hor').textContent = C.horario || '';

  // ---------- carregar cardápio ----------
  function carregar() {
    if (DEMO) {
      var d;
      try { d = JSON.parse(localStorage.getItem('card_demo') || 'null'); } catch (e) {}
      return Promise.resolve((d || window.CARD_DEMO || []).filter(function (c) { return c.disponivel; }));
    }
    var url = C.supabaseUrl + '/rest/v1/card_comidas?select=id,nome,descricao,categoria,preco,foto_url' +
      '&disponivel=eq.true&order=ordem.asc,nome.asc';
    return fetch(url, { headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + C.supabaseKey } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (l) { try { localStorage.setItem('card_cache', JSON.stringify(l)); } catch (e) {} return l; })
      .catch(function () {
        try { return JSON.parse(localStorage.getItem('card_cache') || '[]'); } catch (e) { return []; }
      });
  }

  function ordemCats(lista) {
    var cats = [];
    lista.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    var base = C.categorias || [];
    return cats.sort(function (a, b) {
      var ia = base.indexOf(a), ib = base.indexOf(b);
      if (ia < 0) ia = 999; if (ib < 0) ib = 999;
      return ia - ib || a.localeCompare(b, 'pt');
    });
  }
  function idCat(n) { return 'cat-' + n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-'); }

  function desenhar() {
    var main = $('#cardapio');
    if (!comidas.length) {
      main.innerHTML = '<p class="vazio">O cardápio ainda está sendo preparado. Volte daqui a pouco!</p>';
      $('#abas').hidden = true;
      return;
    }
    var cats = ordemCats(comidas);
    $('#abas').innerHTML = cats.map(function (c, i) {
      return '<a href="#' + idCat(c) + '"' + (i === 0 ? ' class="ativa"' : '') + '>' + esc(c) + '</a>';
    }).join('');
    main.innerHTML = cats.map(function (cat) {
      var itens = comidas.filter(function (c) { return c.categoria === cat; });
      return '<section class="cat" id="' + idCat(cat) + '"><h2>' + esc(cat) + '</h2><ul class="lista">' +
        itens.map(cartao).join('') + '</ul></section>';
    }).join('');
    observarAbas();
  }

  // toque na aba: rola suave até a seção, descontando a faixa fixa das abas
  document.addEventListener('click', function (e) {
    var a = e.target.closest('.abas a'); if (!a) return;
    var alvo = document.getElementById(a.getAttribute('href').slice(1)); if (!alvo) return;
    e.preventDefault();
    var y = alvo.getBoundingClientRect().top + window.pageYOffset - $('#abas').offsetHeight - 4;
    var reduzir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: y, behavior: reduzir ? 'auto' : 'smooth' });
  });

  function cartao(c) {
    var f = urlSegura(foto(c.foto_url, 300));
    return '<li class="prato" data-id="' + esc(c.id) + '">' +
      (f ? '<img class="prato-foto" src="' + esc(f) + '" alt="' + esc(c.nome) + '" loading="lazy" width="118" height="118">'
         : '<div class="prato-sem">' + PRATO_SVG + '</div>') +
      '<div class="prato-info"><h3>' + esc(c.nome) + '</h3>' +
      (c.descricao ? '<p>' + esc(c.descricao) + '</p>' : '') +
      '<div class="prato-pe"><span class="preco">' + (c.preco != null ? reais(c.preco) : '') + '</span>' +
      '<span class="acao">' + botao(c.id) + '</span></div></div></li>';
  }
  function botao(id) {
    var q = sacola[id] || 0;
    if (!q) return '<button class="add" type="button" data-add="' + esc(id) + '">Adicionar</button>';
    return '<span class="qtd"><button type="button" data-menos="' + esc(id) + '" aria-label="Tirar um">−</button>' +
      '<span>' + q + '</span><button type="button" data-mais="' + esc(id) + '" aria-label="Pôr mais um">+</button></span>';
  }

  // ---------- sacola ----------
  function mudar(id, d) {
    var q = (sacola[id] || 0) + d;
    if (q <= 0) delete sacola[id]; else sacola[id] = Math.min(q, 99);
    salvarSacola();
    document.querySelectorAll('.prato[data-id="' + CSS.escape(id) + '"] .acao').forEach(function (el) { el.innerHTML = botao(id); });
    atualizarBarra(d > 0);
    if (!$('#folha').hidden) desenharFolha();
  }
  function itensSacola() {
    return Object.keys(sacola).map(function (id) {
      var c = comidas.find(function (x) { return String(x.id) === id; });
      return c ? { c: c, q: sacola[id] } : null;
    }).filter(Boolean);
  }
  function totais() {
    var it = itensSacola(), n = 0, t = 0, semPreco = false;
    it.forEach(function (x) { n += x.q; if (x.c.preco != null) t += x.q * x.c.preco; else semPreco = true; });
    return { it: it, n: n, t: t, semPreco: semPreco };
  }
  function atualizarBarra(pulo) {
    var s = totais(), b = $('#barra');
    b.hidden = s.n === 0;
    $('#barra-qtd').textContent = s.n;
    $('#barra-total').textContent = s.t ? reais(s.t) : '';
    if (pulo) { b.classList.remove('pulo'); void b.offsetWidth; b.classList.add('pulo'); }
  }
  function desenharFolha() {
    var s = totais();
    if (!s.n) { fecharFolha(); return; }
    $('#itens').innerHTML = s.it.map(function (x) {
      var f = urlSegura(foto(x.c.foto_url, 120));
      return '<li>' + (f ? '<img src="' + esc(f) + '" alt="">' : '<span class="mini-sem"></span>') +
        '<span class="nm">' + esc(x.c.nome) + '<small>' + (x.c.preco != null ? reais(x.c.preco) + ' cada' : 'preço a combinar') + '</small></span>' +
        '<span class="qtd"><button type="button" data-menos="' + esc(x.c.id) + '" aria-label="Tirar um">−</button><span>' + x.q +
        '</span><button type="button" data-mais="' + esc(x.c.id) + '" aria-label="Pôr mais um">+</button></span></li>';
    }).join('');
    $('#total').textContent = reais(s.t) + (s.semPreco ? ' + itens a combinar' : '');
  }
  var ultimoFoco = null;
  function abrirFolha() {
    ultimoFoco = document.activeElement;
    desenharFolha();
    $('#fundo').hidden = false; $('#folha').hidden = false; $('#barra').classList.add('escondida');
    document.body.style.overflow = 'hidden';
    $('#fechar').focus();
  }
  function fecharFolha() {
    $('#fundo').hidden = true; $('#folha').hidden = true; $('#barra').classList.remove('escondida');
    document.body.style.overflow = '';
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }

  // foto que não carrega vira o desenho de prato
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.closest('.itens')) { t.style.visibility = 'hidden'; return; }
    if (t && t.classList && t.classList.contains('prato-foto')) {
      var d = document.createElement('div'); d.className = 'prato-sem'; d.innerHTML = PRATO_SVG; t.replaceWith(d);
    }
  }, true);

  // ---------- eventos ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add],[data-mais],[data-menos]');
    if (!t) return;
    var id = t.getAttribute('data-add') || t.getAttribute('data-mais');
    if (id) mudar(id, 1); else mudar(t.getAttribute('data-menos'), -1);
  });
  $('#barra').addEventListener('click', abrirFolha);
  $('#fechar').addEventListener('click', fecharFolha);
  $('#fundo').addEventListener('click', fecharFolha);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#folha').hidden) fecharFolha(); });

  var form = $('#form');
  try {
    var salvo = JSON.parse(localStorage.getItem('card_cliente') || '{}');
    if (salvo.nome) form.nome.value = salvo.nome;
    if (salvo.endereco) form.endereco.value = salvo.endereco;
  } catch (e) {}
  form.addEventListener('change', function () {
    $('#campo-end').hidden = form.receber.value !== 'Entrega';
    $('#campo-troco').hidden = form.pag.value !== 'Dinheiro';
  });

  // guarda o pedido para o painel (não atrapalha o WhatsApp se falhar)
  function salvarPedido(p) {
    try {
      if (DEMO) {
        var l = JSON.parse(localStorage.getItem('card_demo_pedidos') || '[]');
        p.id = 'd' + Date.now(); p.criado_em = new Date().toISOString(); p.numero = l.length + 1; p.impresso = false; p.total_parcial = p.parcial;
        l.unshift(p); localStorage.setItem('card_demo_pedidos', JSON.stringify(l)); return;
      }
      fetch(C.supabaseUrl + '/rest/v1/rpc/card_criar_pedido', {
        method: 'POST', keepalive: true,
        headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + C.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p: p })
      }).catch(function () {});
    } catch (e) {}
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var s = totais(), erro = $('#erro');
    var nome = form.nome.value.trim(), end = form.endereco.value.trim();
    var entrega = form.receber.value === 'Entrega';
    if (!s.n) { erro.textContent = 'Seu pedido está vazio.'; return; }
    if (!nome) { erro.textContent = 'Escreva seu nome.'; form.nome.focus(); return; }
    if (entrega && !end) { erro.textContent = 'Escreva o endereço de entrega.'; form.endereco.focus(); return; }
    erro.textContent = '';
    var L = ['Olá! Quero fazer um pedido:', ''];
    s.it.forEach(function (x) {
      L.push(x.q + 'x ' + x.c.nome + (x.c.preco != null ? ' — ' + reais(x.q * x.c.preco) : ''));
    });
    L.push('', '*Total: ' + reais(s.t) + (s.semPreco ? ' + itens a combinar' : '') + '*');
    if (entrega && C.taxaEntrega) L.push('(taxa de entrega: ' + C.taxaEntrega + ')');
    L.push('', 'Nome: ' + nome);
    L.push(entrega ? 'Entregar em: ' + end : 'Vou buscar no local');
    var pag = form.pag.value;
    if (pag === 'Dinheiro' && form.troco.value.trim()) pag += ' (troco para R$ ' + form.troco.value.trim() + ')';
    L.push('Pagamento: ' + pag);
    if (form.obs.value.trim()) L.push('Obs.: ' + form.obs.value.trim());
    try { localStorage.setItem('card_cliente', JSON.stringify({ nome: nome, endereco: end })); } catch (er) {}
    salvarPedido({
      cliente: nome, tipo: entrega ? 'Entrega' : 'Retirada', endereco: entrega ? end : '',
      pagamento: pag, obs: form.obs.value.trim(), taxa: entrega ? (C.taxaEntrega || '') : '',
      total: s.t, parcial: s.semPreco,
      itens: s.it.map(function (x) { return { q: x.q, nome: x.c.nome, preco: x.c.preco }; })
    });
    var link = 'https://wa.me/' + String(C.whatsapp || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(L.join('\n'));
    window.open(link, '_blank', 'noopener') || (location.href = link);
  });

  // ---------- aba ativa ao rolar ----------
  function observarAbas() {
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) {
        if (!en.isIntersecting) return;
        document.querySelectorAll('.abas a').forEach(function (a) {
          var on = a.getAttribute('href') === '#' + en.target.id;
          a.classList.toggle('ativa', on);
          // centraliza a aba só na faixa das abas (scrollIntoView puxava a página inteira)
          if (on) { var nav = a.parentNode; nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' }); }
        });
      });
    }, { rootMargin: '-80px 0px -70% 0px' });
    document.querySelectorAll('.cat').forEach(function (s) { io.observe(s); });
  }

  carregar().then(function (l) {
    comidas = l || [];
    // tira da sacola o que não está mais disponível
    Object.keys(sacola).forEach(function (id) {
      if (!comidas.some(function (c) { return String(c.id) === id; })) delete sacola[id];
    });
    salvarSacola();
    desenhar();
    atualizarBarra(false);
  });
})();
