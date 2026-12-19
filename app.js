(function () {
  'use strict';
  var C = window.CONFIG || {};
  var DEMO = /[?&]demo\b/.test(location.search);
  var $ = function (s) { return document.querySelector(s); };
  var comidas = [], busca = '', aberto = null, detId = null, detQtd = 1;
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
    if (/^https:\/\/images\.unsplash\.com\//.test(url) && url.indexOf('?') < 0) return url + '?w=' + w + '&h=' + w + '&fit=crop&auto=format&q=70';
    return url;
  }
  function urlSegura(u) { return /^https:\/\//.test(u || '') ? u : ''; }
  function sem(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var PRATO_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="24" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 12v8a3 3 0 0 0 6 0v-8M8 12v26M43 12c-3 0-5 4-5 9h5v17" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
  var tToast;
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('ver'); clearTimeout(tToast); tToast = setTimeout(function () { t.classList.remove('ver'); }, 2000); }
  function lerSacola() { try { return JSON.parse(localStorage.getItem('card_sacola') || '{}') || {}; } catch (e) { return {}; } }
  function salvarSacola() { try { localStorage.setItem('card_sacola', JSON.stringify(sacola)); } catch (e) {} }
  var reduzir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- textos ----------
  document.title = (C.nome || 'Cardápio') + ' · Cardápio do almoço';
  $('#nome').textContent = C.nome || 'Cardápio';
  $('#subtitulo').textContent = C.subtitulo || '';
  var hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#hoje').textContent = 'Almoço de ' + hoje;
  var info = [];
  if (C.horario) info.push(C.horario);
  info.push('Entrega e retirada');
  if (C.taxaEntrega) info.push('Taxa de entrega ' + C.taxaEntrega);
  $('#hero-info').innerHTML = info.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('');
  $('#rodape-nome').textContent = C.nome || '';
  $('#rodape-end').textContent = C.endereco || '';
  $('#rodape-hor').textContent = C.horario || '';
  var zap = String(C.whatsapp || '').replace(/\D/g, '');
  if (zap) $('#rodape-zap').href = 'https://wa.me/' + zap; else $('#rodape-zap').hidden = true;

  // ---------- carregar ----------
  function carregar() {
    if (DEMO) {
      var d; try { d = JSON.parse(localStorage.getItem('card_demo') || 'null'); } catch (e) {}
      return Promise.resolve((d || window.CARD_DEMO || []).filter(function (c) { return c.disponivel; }));
    }
    var url = C.supabaseUrl + '/rest/v1/card_comidas?select=id,nome,descricao,categoria,preco,foto_url&disponivel=eq.true&order=ordem.asc,nome.asc';
    return fetch(url, { headers: { apikey: C.supabaseKey, Authorization: 'Bearer ' + C.supabaseKey } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (l) { try { localStorage.setItem('card_cache', JSON.stringify(l)); } catch (e) {} return l; })
      .catch(function () { try { return JSON.parse(localStorage.getItem('card_cache') || '[]'); } catch (e) { return []; } });
  }
  function ordemCats(lista) {
    var cats = [], base = C.categorias || [];
    lista.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    return cats.sort(function (a, b) {
      var ia = base.indexOf(a), ib = base.indexOf(b);
      if (ia < 0) ia = 999; if (ib < 0) ib = 999;
      return ia - ib || a.localeCompare(b, 'pt');
    });
  }
  function idCat(n) { return 'cat-' + sem(n).replace(/[^a-z0-9]+/g, '-'); }
  function achar(id) { return comidas.find(function (x) { return String(x.id) === String(id); }); }

  // ---------- desenho do cardápio ----------
  function desenhar() {
    var main = $('#cardapio');
    if (!comidas.length) {
      main.innerHTML = '<p class="vazio"><b>O almoço está sendo preparado</b>Os pratos de hoje aparecem aqui daqui a pouco.</p>';
      $('#trilho').hidden = true; return;
    }
    $('#trilho').hidden = false;
    var lista = comidas.filter(function (c) { return !busca || sem(c.nome + ' ' + (c.descricao || '') + ' ' + c.categoria).indexOf(busca) >= 0; });
    var cats = ordemCats(lista);
    $('#abas').innerHTML = cats.map(function (c, i) {
      return '<a href="#' + idCat(c) + '"' + (i === 0 ? ' class="ativa"' : '') + '>' + esc(c) + '</a>';
    }).join('');
    if (!lista.length) { main.innerHTML = '<p class="vazio"><b>Nada com esse nome hoje</b>Tente outra palavra ou veja o cardápio completo.</p>'; return; }
    main.innerHTML = cats.map(function (cat) {
      var itens = lista.filter(function (c) { return c.categoria === cat; });
      return '<section class="cat" id="' + idCat(cat) + '"><div class="cat-cab"><h2>' + esc(cat) + '</h2><span>' +
        itens.length + (itens.length > 1 ? ' opções' : ' opção') + '</span></div><ul class="lista">' + itens.map(linha).join('') + '</ul></section>';
    }).join('');
    observarAbas();
  }
  function linha(c) {
    var f = urlSegura(foto(c.foto_url, 200));
    return '<li class="prato" data-id="' + esc(c.id) + '" tabindex="0" role="button" aria-label="Ver ' + esc(c.nome) + '">' +
      (f ? '<img class="prato-foto" src="' + esc(f) + '" alt="" loading="lazy" width="84" height="84">' : '<div class="prato-sem">' + PRATO_SVG + '</div>') +
      '<div class="prato-info"><h3>' + esc(c.nome) + '</h3>' + (c.descricao ? '<p>' + esc(c.descricao) + '</p>' : '') +
      (c.preco != null ? '<span class="preco">' + reais(c.preco) + '</span>' : '<span class="preco combinar">Preço a combinar</span>') +
      '</div><div class="acao">' + botao(c.id) + '</div></li>';
  }
  function botao(id) {
    var q = sacola[id] || 0;
    if (!q) return '<button class="mais" type="button" data-add="' + esc(id) + '" aria-label="Adicionar">+</button>';
    return '<div class="mini-passo"><button type="button" data-menos="' + esc(id) + '" aria-label="Tirar um">−</button><span>' + q +
      '</span><button type="button" data-mais="' + esc(id) + '" aria-label="Pôr mais um">+</button></div>';
  }

  // ---------- sacola ----------
  function mudar(id, d, quieto) {
    var q = (sacola[id] || 0) + d;
    if (q <= 0) delete sacola[id]; else sacola[id] = Math.min(q, 99);
    salvarSacola();
    document.querySelectorAll('.prato[data-id="' + CSS.escape(String(id)) + '"]').forEach(function (el) {
      el.querySelector('.acao').innerHTML = botao(id);
      if (d > 0 && !reduzir) { el.classList.remove('pulsa'); void el.offsetWidth; el.classList.add('pulsa'); }
    });
    atualizarBarra(d > 0);
    if (!$('#folha').hidden) desenharFolha();
    if (d > 0 && !quieto) { var c = achar(id); if (c) toast(c.nome + ' no pedido'); }
  }
  function itensSacola() {
    return Object.keys(sacola).map(function (id) { var c = achar(id); return c ? { c: c, q: sacola[id] } : null; }).filter(Boolean);
  }
  function totais() {
    var it = itensSacola(), n = 0, t = 0, semPreco = false;
    it.forEach(function (x) { n += x.q; if (x.c.preco != null) t += x.q * x.c.preco; else semPreco = true; });
    return { it: it, n: n, t: t, semPreco: semPreco };
  }
  function taxaNum() { var m = /([\d.,]+)/.exec(C.taxaEntrega || ''); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) || 0 : 0; }
  function atualizarBarra(pulo) {
    var s = totais(), b = $('#barra');
    b.hidden = s.n === 0;
    $('#barra-qtd').textContent = s.n;
    $('#barra-total').textContent = s.t ? reais(s.t) : '';
    if (pulo && !reduzir) { b.classList.remove('pulo'); void b.offsetWidth; b.classList.add('pulo'); }
  }

  // ---------- folhas (detalhe, pedido, enviado) ----------
  var ultimoFoco = null;
  function abrir(id) {
    if (aberto) $('#' + aberto).hidden = true;
    else ultimoFoco = document.activeElement;
    aberto = id;
    $('#fundo').hidden = false; $('#' + id).hidden = false; $('#barra').classList.add('escondida');
    document.body.style.overflow = 'hidden';
    var f = $('#' + id).querySelector('[data-fechar]'); if (f) f.focus();
  }
  function fechar(forca) {
    if (!aberto) return;
    if (aberto === 'pix' && forca !== true) return; // a tela do Pix só fecha pelos botões dela
    $('#' + aberto).hidden = true; aberto = null;
    $('#fundo').hidden = true; $('#barra').classList.remove('escondida');
    document.body.style.overflow = '';
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }
  function abrirDetalhe(id) {
    var c = achar(id); if (!c) return;
    detId = id; detQtd = 1;
    var f = urlSegura(foto(c.foto_url, 800));
    $('#det-foto').innerHTML = f ? '<img src="' + esc(f) + '" alt="' + esc(c.nome) + '">' : PRATO_SVG;
    $('#det-cat').textContent = c.categoria;
    $('#det-nome').textContent = c.nome;
    $('#det-desc').textContent = c.descricao || '';
    $('#det-desc').hidden = !c.descricao;
    $('#det-preco').textContent = c.preco != null ? reais(c.preco) : 'Preço a combinar no WhatsApp';
    pintarDet();
    abrir('detalhe');
  }
  function pintarDet() {
    var c = achar(detId); $('#det-qtd').textContent = detQtd;
    $('#det-add').innerHTML = 'Adicionar' + (c && c.preco != null ? ' · <b>' + reais(c.preco * detQtd) + '</b>' : '');
  }
  $('#det-menos').addEventListener('click', function () { detQtd = Math.max(1, detQtd - 1); pintarDet(); });
  $('#det-mais').addEventListener('click', function () { detQtd = Math.min(99, detQtd + 1); pintarDet(); });
  $('#det-add').addEventListener('click', function () {
    var c = achar(detId); mudar(detId, detQtd, true); fechar();
    if (c) toast(detQtd + 'x ' + c.nome + ' no pedido');
  });

  function desenharFolha() {
    var s = totais();
    if (!s.n) { fechar(); return; }
    $('#itens').innerHTML = s.it.map(function (x) {
      var f = urlSegura(foto(x.c.foto_url, 120));
      return '<li>' + (f ? '<img src="' + esc(f) + '" alt="">' : '<span class="mini-sem"></span>') +
        '<span class="nm">' + esc(x.c.nome) + '<small>' + (x.c.preco != null ? reais(x.c.preco) + ' cada' : 'preço a combinar') + '</small></span>' +
        '<div class="passo"><button type="button" data-menos="' + esc(x.c.id) + '" aria-label="Tirar um">−</button><output>' + x.q +
        '</output><button type="button" data-mais="' + esc(x.c.id) + '" aria-label="Pôr mais um">+</button></div></li>';
    }).join('');
    var entrega = form.receber.value === 'Entrega', taxa = entrega ? taxaNum() : 0;
    var h = '<dt>Pratos</dt><dd>' + reais(s.t) + (s.semPreco ? ' + a combinar' : '') + '</dd>';
    if (entrega && C.taxaEntrega) h += '<dt>Taxa de entrega</dt><dd>' + esc(C.taxaEntrega) + '</dd>';
    h += '<dt class="tot">Total</dt><dd class="tot">' + reais(s.t + taxa) + (s.semPreco ? ' +' : '') + '</dd>';
    $('#conta').innerHTML = h;
    if (typeof atualizarPag === 'function') atualizarPag();
  }

  // ---------- eventos ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add],[data-mais],[data-menos]');
    if (t) {
      e.stopPropagation();
      var id = t.getAttribute('data-add') || t.getAttribute('data-mais');
      if (id) mudar(id, 1); else mudar(t.getAttribute('data-menos'), -1);
      return;
    }
    if (e.target.closest('[data-fechar]')) { fechar(); return; }
    var p = e.target.closest('.prato'); if (p) abrirDetalhe(p.getAttribute('data-id'));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') fechar();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('prato')) { e.preventDefault(); abrirDetalhe(e.target.getAttribute('data-id')); }
  });
  $('#fundo').addEventListener('click', fechar);
  $('#barra').addEventListener('click', function () { desenharFolha(); abrir('folha'); });

  // busca
  $('#busca-btn').addEventListener('click', function () {
    var b = $('#busca'), ab = b.hidden;
    b.hidden = !ab; this.setAttribute('aria-expanded', String(ab));
    if (ab) $('#busca-campo').focus(); else { $('#busca-campo').value = ''; busca = ''; desenhar(); }
  });
  $('#busca-campo').addEventListener('input', function () { busca = sem(this.value.trim()); desenhar(); });

  // abas: rola até a seção sem mexer na página pela faixa de abas
  document.addEventListener('click', function (e) {
    var a = e.target.closest('.abas a'); if (!a) return;
    var alvo = document.getElementById(a.getAttribute('href').slice(1)); if (!alvo) return;
    e.preventDefault();
    var y = alvo.getBoundingClientRect().top + window.pageYOffset - $('#trilho').offsetHeight - 2;
    window.scrollTo({ top: y, behavior: reduzir ? 'auto' : 'smooth' });
  });
  function observarAbas() {
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) {
        if (!en.isIntersecting) return;
        document.querySelectorAll('.abas a').forEach(function (a) {
          var on = a.getAttribute('href') === '#' + en.target.id;
          a.classList.toggle('ativa', on);
          // NÃO usar scrollIntoView aqui: puxava a página inteira
          if (on) { var nav = a.parentNode; nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: reduzir ? 'auto' : 'smooth' }); }
        });
      });
    }, { rootMargin: '-130px 0px -65% 0px' });
    document.querySelectorAll('.cat').forEach(function (s) { io.observe(s); });
  }

  // ---------- formulário ----------
  var form = $('#form');
  try {
    var salvo = JSON.parse(localStorage.getItem('card_cliente') || '{}');
    if (salvo.nome) form.nome.value = salvo.nome;
    if (salvo.endereco) form.endereco.value = salvo.endereco;
  } catch (e) {}
  form.addEventListener('change', function () {
    $('#campo-end').hidden = form.receber.value !== 'Entrega';
    $('#campo-troco').hidden = form.pag.value !== 'Dinheiro';
    desenharFolha();
    atualizarPag();
  });

  // ---------- Pix pelo Mercado Pago ----------
  var FUNC_PIX = C.supabaseUrl + '/functions/v1/card-pix';
  var PIX = null, tPix = null, pixCorrendo = false;
  function pixOnline(s) { return !!C.pixOnline && form.pag.value === 'Pix' && !s.semPreco && s.t > 0; }
  function atualizarPag() {
    var s = totais(), d = $('#pag-dica'), on = pixOnline(s);
    if (form.pag.value === 'Pix' && C.pixOnline) {
      d.hidden = false;
      d.textContent = on ? 'Você paga o Pix aqui no site e o pedido vai pago pro WhatsApp.'
        : 'Como tem prato com preço a combinar, o Pix é combinado no WhatsApp.';
    } else d.hidden = true;
    $('#btn-enviar-txt').textContent = on ? 'Pagar com Pix · ' + reais(s.t + (form.receber.value === 'Entrega' ? taxaNum() : 0)) : 'Enviar pedido no WhatsApp';
  }
  function pixGuardar() { try { if (PIX) localStorage.setItem('card_pix', JSON.stringify(PIX)); else localStorage.removeItem('card_pix'); } catch (e) {} }
  function chamarPix(corpo) {
    return fetch(FUNC_PIX, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey },
      body: JSON.stringify(corpo)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw d; return d; }); });
  }
  var ERROS_PIX = {
    sem_preco: 'Tem prato sem preço no pedido. Escolha outra forma de pagamento ou combine no WhatsApp.',
    indisponivel: 'Algum prato acabou de sair do cardápio. Atualize a página e confira o pedido.',
    muitos: 'Muita gente pagando agora. Tente de novo em um minuto.'
  };
  function criarPix(dados, linhas) {
    var btn = $('#btn-enviar'), erro = $('#erro');
    btn.disabled = true; erro.textContent = 'Gerando o Pix…';
    var pr = DEMO ? new Promise(function (ok) { setTimeout(function () { ok({ id: 'demo', token: 'demo', valor: dados.valor, qr_code: '00020126580014br.gov.bcb.pix0136pix-de-demonstracao5204000053039865802BR6304DEMO', qr_code_base64: '' }); }, 600); })
      : chamarPix({ acao: 'criar', pedido: dados.envio });
    pr.then(function (d) {
      erro.textContent = '';
      PIX = { id: d.id, token: d.token, valor: d.valor, qr: d.qr_code, img: d.qr_code_base64, linhas: linhas, demo: DEMO ? dados.demo : null, criado: Date.now() };
      pixGuardar(); mostrarPix(); vigiarPix();
    }).catch(function (d) {
      erro.textContent = (d && ERROS_PIX[d.erro]) || 'Não consegui gerar o Pix agora. Tente de novo ou escolha outra forma de pagamento.';
    }).then(function () { btn.disabled = false; });
  }
  function mostrarPix() {
    $('#pix-pagar').hidden = false; $('#pix-pago').hidden = true;
    $('#pix-valor').textContent = reais(PIX.valor);
    var img = $('#pix-qr');
    if (PIX.img && /^[A-Za-z0-9+/=]+$/.test(PIX.img)) img.src = 'data:image/png;base64,' + PIX.img; else img.removeAttribute('src');
    $('#pix-codigo').value = PIX.qr || '';
    var e = $('#pix-espera'); e.classList.remove('ruim'); e.lastChild.textContent = 'Esperando o pagamento…';
    abrir('pix');
  }
  function checarPix() {
    if (!PIX || pixCorrendo) return Promise.resolve();
    if (PIX.demo) return Promise.resolve(Date.now() - PIX.criado > 6000 ? pixPago(null) : null);
    pixCorrendo = true;
    return chamarPix({ acao: 'status', id: PIX.id, token: PIX.token }).then(function (d) {
      if (d.status === 'pago') pixPago(d.numero);
      else if (d.status === 'expirado' || d.status === 'falhou') pixRuim('Esse Pix expirou. Volte e gere outro.');
    }).catch(function (d) {
      if (d && d.erro === 'nao_achei') { PIX = null; pixGuardar(); pixRuim('Não achei esse Pix. Volte e gere outro.'); }
    }).then(function () { pixCorrendo = false; });
  }
  function vigiarPix() {
    clearInterval(tPix);
    tPix = setInterval(function () {
      if (!PIX) { clearInterval(tPix); return; }
      if (Date.now() - PIX.criado > 35 * 60000) { clearInterval(tPix); pixRuim('Esse Pix expirou. Volte e gere outro.'); return; }
      if (!document.hidden) checarPix();
    }, 4000);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && PIX) checarPix(); });
  function pixRuim(msg) { var e = $('#pix-espera'); e.classList.add('ruim'); e.lastChild.textContent = msg; clearInterval(tPix); }
  function pixPago(numero) {
    if (!PIX) return;
    clearInterval(tPix);
    var L = PIX.linhas.slice();
    L.push('Pagamento: Pix PAGO pelo site ✅' + (numero ? ' (pedido #' + numero + ')' : ''));
    if (PIX.demo) salvarPedido(PIX.demo);
    var link = 'https://wa.me/' + zap + '?text=' + encodeURIComponent(L.join('\n'));
    PIX = null; pixGuardar();
    sacola = {}; salvarSacola(); atualizarBarra(false); desenhar();
    $('#pix-zap').href = link;
    $('#pix-pago-txt').textContent = 'Recebemos seu Pix' + (numero ? ' do pedido #' + numero : '') + '. Agora envie o pedido no WhatsApp para a gente começar a preparar.';
    $('#pix-pagar').hidden = true; $('#pix-pago').hidden = false;
    if (aberto !== 'pix') abrir('pix');
    $('#pix-zap').focus();
  }
  $('#pix-copiar').addEventListener('click', function () {
    var t = $('#pix-codigo');
    var ok = function () { toast('Código Pix copiado'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(ok, function () { t.select(); document.execCommand('copy'); ok(); });
    else { t.select(); document.execCommand('copy'); ok(); }
  });
  $('#pix-voltar').addEventListener('click', function () {
    // confere uma última vez antes de largar (vai que já pagou)
    checarPix().then(function () {
      if (!$('#pix-pago').hidden) return;
      clearInterval(tPix); PIX = null; pixGuardar();
      fechar(true); desenharFolha(); abrir('folha');
    });
  });
  $('#pix-zap').addEventListener('click', function () { setTimeout(function () { fechar(true); }, 300); });
  $('#pix-fim').addEventListener('click', function () { fechar(true); });

  // guarda o pedido para o painel (se falhar, o WhatsApp segue normal)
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
    var nome = form.nome.value.trim(), end = form.endereco.value.trim(), entrega = form.receber.value === 'Entrega';
    if (!s.n) { erro.textContent = 'Seu pedido está vazio.'; return; }
    if (!nome) { erro.textContent = 'Escreva seu nome.'; form.nome.focus(); return; }
    if (entrega && !end) { erro.textContent = 'Escreva o endereço de entrega.'; form.endereco.focus(); return; }
    erro.textContent = '';
    var L = ['Olá! Quero fazer um pedido:', ''];
    s.it.forEach(function (x) { L.push(x.q + 'x ' + x.c.nome + (x.c.preco != null ? ' — ' + reais(x.q * x.c.preco) : '')); });
    L.push('', '*Total: ' + reais(s.t) + (s.semPreco ? ' + itens a combinar' : '') + '*');
    if (entrega && C.taxaEntrega) L.push('(taxa de entrega: ' + C.taxaEntrega + ')');
    L.push('', 'Nome: ' + nome);
    L.push(entrega ? 'Entregar em: ' + end : 'Vou buscar no local');
    var pag = form.pag.value;
    if (pixOnline(s)) {
      try { localStorage.setItem('card_cliente', JSON.stringify({ nome: nome, endereco: end })); } catch (er) {}
      if (form.obs.value.trim()) L.push('Obs.: ' + form.obs.value.trim());
      criarPix({
        valor: s.t + (entrega ? taxaNum() : 0),
        envio: { cliente: nome, tipo: entrega ? 'Entrega' : 'Retirada', endereco: entrega ? end : '', obs: form.obs.value.trim(),
          itens: s.it.map(function (x) { return { id: x.c.id, q: x.q }; }) },
        demo: { cliente: nome, tipo: entrega ? 'Entrega' : 'Retirada', endereco: entrega ? end : '', pagamento: 'Pix pago no site', obs: form.obs.value.trim(),
          taxa: entrega ? (C.taxaEntrega || '') : '', total: s.t, parcial: false, itens: s.it.map(function (x) { return { q: x.q, nome: x.c.nome, preco: x.c.preco }; }) }
      }, L);
      return;
    }
    if (pag === 'Pix' && C.pixOnline) pag = 'Pix (combinar no WhatsApp)';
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
    var link = 'https://wa.me/' + zap + '?text=' + encodeURIComponent(L.join('\n'));
    $('#ok-zap').href = link;
    var w = window.open(link, '_blank', 'noopener');
    // pedido enviado: esvazia a sacola e mostra a confirmação
    sacola = {}; salvarSacola(); atualizarBarra(false); desenhar();
    abrir('enviado');
    if (!w) location.href = link;
  });

  // foto que não carrega vira o desenho de prato
  document.addEventListener('error', function (e) {
    var t = e.target; if (!t || t.tagName !== 'IMG') return;
    if (t.classList.contains('prato-foto')) { var d = document.createElement('div'); d.className = 'prato-sem'; d.innerHTML = PRATO_SVG; t.replaceWith(d); }
    else if (t.closest('#det-foto')) t.parentNode.innerHTML = PRATO_SVG;
    else if (t.closest('.itens')) t.style.visibility = 'hidden';
  }, true);

  // ---------- início ----------
  carregar().then(function (l) {
    comidas = l || [];
    Object.keys(sacola).forEach(function (id) { if (!achar(id)) delete sacola[id]; });
    salvarSacola(); desenhar(); atualizarBarra(false); atualizarPag();
    // Pix que ficou aberto (a página recarregou enquanto a pessoa pagava no banco)
    try { PIX = JSON.parse(localStorage.getItem('card_pix') || 'null'); } catch (e) { PIX = null; }
    if (PIX && Date.now() - PIX.criado < 35 * 60000) { mostrarPix(); vigiarPix(); checarPix(); }
    else { PIX = null; pixGuardar(); }
  });
})();
