(function () {
  'use strict';
  var C = window.CONFIG || {};
  var DEMO = /[?&]demo\b/.test(location.search);
  var $ = function (s) { return document.querySelector(s); };
  var comidas = [], busca = '', aberto = null, detId = null;
  // marmitas: tamanhos e regra das carnes vêm do config.js
  var TAM = C.marmitas || [{ nome: 'Pequena', preco: 20 }, { nome: 'Grande', preco: 25 }];
  var INCLUSAS = C.carnesInclusas != null ? C.carnesInclusas : 2, EXTRA = C.carneExtra != null ? C.carneExtra : 5;
  var CATS_CARNE = C.catsCarne || ['Carnes', 'Aves e peixe'];
  // o que vem na marmita: 1 de cada grupo (feijão, arroz, macarrão, complemento)
  var GRUPOS = C.gruposMarmita || [
    { id: 'feijao', nome: 'feijão', cat: 'Feijões' },
    { id: 'arroz', nome: 'arroz', cat: 'Arroz e massas', tem: 'arroz' },
    { id: 'massa', nome: 'macarrão', cat: 'Arroz e massas', semTer: 'arroz' },
    { id: 'comp', nome: 'complemento', cat: 'Acompanhamentos' }
  ];
  var ped = lerPedido();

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
  function lerPedido() {
    var d; try { d = JSON.parse(localStorage.getItem('card_marmitas') || 'null'); } catch (e) {}
    if (!d || !Array.isArray(d.m) || !d.m.length) d = { m: [{ tam: 0, it: [] }], a: 0 };
    if (!(d.a >= 0 && d.a < d.m.length)) d.a = d.m.length - 1;
    return d;
  }
  function salvarPedido_() { try { localStorage.setItem('card_marmitas', JSON.stringify(ped)); localStorage.removeItem('card_sacola'); } catch (e) {} }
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
  info.push('Marmita ' + TAM.map(function (t) { return reais(t.preco); }).join(' ou '));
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
    main.innerHTML = montarHtml() + cats.map(function (cat) {
      var itens = lista.filter(function (c) { return c.categoria === cat; });
      var nota = CATS_CARNE.indexOf(cat) >= 0 ? INCLUSAS + ' carnes inclusas · cada carne a mais + ' + reais(EXTRA) : itens.length + (itens.length > 1 ? ' opções' : ' opção');
      return '<section class="cat" id="' + idCat(cat) + '"><div class="cat-cab"><h2>' + esc(cat) + '</h2><span' + (CATS_CARNE.indexOf(cat) >= 0 ? ' class="nota-carne"' : '') + '>' +
        nota + '</span></div><ul class="lista">' + itens.map(linha).join('') + '</ul></section>';
    }).join('');
    observarAbas();
  }
  function linha(c) {
    var f = urlSegura(foto(c.foto_url, 200));
    return '<li class="prato" data-id="' + esc(c.id) + '" tabindex="0" role="button" aria-label="Ver ' + esc(c.nome) + '">' +
      (f ? '<img class="prato-foto" src="' + esc(f) + '" alt="" loading="lazy" width="84" height="84">' : '<div class="prato-sem">' + PRATO_SVG + '</div>') +
      '<div class="prato-info"><h3>' + esc(c.nome) + '</h3>' + (c.descricao ? '<p>' + esc(c.descricao) + '</p>' : '') +
      (ehFeij(c) ? '<span class="preco combinar">Só na marmita de ' + reais(TAM[TAM.length - 1].preco) + ' · não leva carne junto</span>' : ehLasanha(c) ? '<span class="preco combinar">Só na marmita de ' + reais(TAM[TAM.length - 1].preco) + ' · acompanha arroz e vinagrete</span>' : '') +
      '</div><div class="acao">' + botao(c.id) + '</div></li>';
  }
  function ehCarne(c) { return !!c && CATS_CARNE.indexOf(c.categoria) >= 0; }
  function ehFeij(c) { return !!c && sem(c.nome).indexOf('feijoada') >= 0; }
  function atual() { return ped.m[ped.a]; }
  function grupo(c) {
    if (!c) return null;
    for (var i = 0; i < GRUPOS.length; i++) {
      var g = GRUPOS[i], n = sem(c.nome);
      if (c.categoria !== g.cat) continue;
      if (g.tem && n.indexOf(g.tem) < 0) continue;
      if (g.semTer && n.indexOf(g.semTer) >= 0) continue;
      return g;
    }
    return null;
  }
  function contaM(m) {
    var cs = m.it.map(achar).filter(Boolean), carnes = cs.filter(ehCarne).length, extras = Math.max(0, carnes - INCLUSAS);
    var t = TAM[m.tam] || TAM[0];
    return { cs: cs, carnes: carnes, extras: extras, tam: t, preco: t.preco + extras * EXTRA };
  }
  function nomeM(m) { var k = contaM(m); return 'Marmita ' + k.tam.nome + ': ' + k.cs.map(function (c) { return c.nome; }).join(', ') + (k.extras ? ' (+' + k.extras + ' carne extra)' : ''); }
  // lasanha só vai com arroz e vinagrete
  function ehLasanha(c) { return !!c && sem(c.nome).indexOf('lasanha') >= 0; }
  function vaiComLasanha(c) { var g = grupo(c); return ehLasanha(c) || (g && g.id === 'arroz') || (c && sem(c.nome).indexOf('vinagrete') >= 0); }
  // feijoada e lasanha só na marmita mais cara (R$ 25)
  var TAM_ESPECIAL = TAM.length - 1;
  function ehEspecial(c) { return ehFeij(c) || ehLasanha(c); }
  function temEspecial(m) { return m.it.some(function (id) { return ehEspecial(achar(id)); }); }
  function temLasanha(m) { return m.it.some(function (id) { return ehLasanha(achar(id)); }); }
  function bloqueado(c) {
    if (temLasanha(atual()) && !vaiComLasanha(c)) return 'lasanha';
    return ehCarne(c) && atual().it.some(function (id) { return ehFeij(achar(id)); }) ? 'feijoada' : '';
  }
  function botao(id) {
    var c = achar(id);
    if (atual().it.indexOf(String(id)) >= 0) {
      var carnesEsc = atual().it.filter(function (x) { return ehCarne(achar(x)); });
      var ext = ehCarne(c) && carnesEsc.indexOf(String(id)) >= INCLUSAS;
      return (ext ? '<span class="extra-tag">extra + ' + reais(EXTRA) + '</span>' : '') + '<button class="mais on" type="button" data-tira="' + esc(id) + '" aria-label="Tirar da marmita">✓</button>';
    }
    if (ehCarne(c) && !bloqueado(c) && contaM(atual()).carnes >= INCLUSAS) return '<span class="extra-tag">+ ' + reais(EXTRA) + '</span><button class="mais" type="button" data-add="' + esc(id) + '" aria-label="Pôr na marmita (carne extra + ' + reais(EXTRA) + ')">+</button>';
    if (bloqueado(c)) return '<button class="mais off" type="button" data-add="' + esc(id) + '" aria-label="Não vai nessa marmita">+</button>';
    return '<button class="mais" type="button" data-add="' + esc(id) + '" aria-label="Pôr na marmita">+</button>';
  }
  function montarHtml() {
    var m = atual(), k = contaM(m), n = ped.a + 1;
    return '<section class="montar" aria-labelledby="montar-tit"><h2 id="montar-tit">' + (ped.m.length > 1 ? 'Montando a marmita ' + n : 'Monte sua marmita') + '</h2>' +
      '<p>Escolha o tamanho e toque no <b>+</b> dos pratos. Vem 1 feijão, arroz, macarrão e 1 complemento.</p>' +
      '<div class="regra-carne"><b>' + INCLUSAS + ' carnes já estão no preço.</b><span>A partir da ' + (INCLUSAS + 1) + 'ª, cada carne a mais custa <b>+ ' + reais(EXTRA) + '</b>.</span><span>Quem pede feijoada não coloca carne.</span><span>A lasanha vai só com arroz e vinagrete.</span><span>Feijoada e lasanha só na marmita de <b>' + reais(TAM[TAM.length - 1].preco) + '</b>.</span></div>' +
      '<div class="tams" role="radiogroup" aria-label="Tamanho da marmita">' + TAM.map(function (t, i) {
        return '<button type="button" role="radio" aria-checked="' + (m.tam === i) + '" data-tam="' + ped.a + ':' + i + '"><b>' + esc(t.nome) + '</b><span>' + reais(t.preco) + '</span></button>';
      }).join('') + '</div>' +
      '<p class="montar-resumo" id="montar-resumo">' + resumoM(k) + '</p></section>';
  }
  function falta(m) {
    var tem = {};
    m.it.forEach(function (x) { var g = grupo(achar(x)); if (g) tem[g.id] = 1; });
    var f = GRUPOS.filter(function (g) { return !tem[g.id]; }).map(function (g) { return g.nome; });
    var cs = m.it.map(achar), carnes = cs.filter(ehCarne).length;
    if (cs.some(ehLasanha)) return tem.arroz ? [] : ['arroz'];
    if (!cs.some(ehFeij) && carnes < INCLUSAS) f.push(carnes ? 'mais ' + (INCLUSAS - carnes) + ' carne' : INCLUSAS + ' carnes');
    return f;
  }
  function juntar(l) { return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0]; }
  function resumoM(k) {
    if (!k.cs.length) return 'Nenhum prato ainda.';
    var carne = k.carnes ? ' · Carnes: ' + Math.min(k.carnes, INCLUSAS) + ' de ' + INCLUSAS + ' inclusas' + (k.extras ? ' + ' + k.extras + ' extra (' + reais(k.extras * EXTRA) + ')' : '') : '';
    var f = falta(atual());
    return k.cs.length + (k.cs.length > 1 ? ' pratos' : ' prato') + carne + ' · <b>' + reais(k.preco) + '</b>' +
      (f.length ? '<span class="falta">Ainda pode escolher: ' + esc(juntar(f)) + '</span>' : '<span class="falta ok">Marmita completa ✓</span>');
  }
  function repintar() {
    document.querySelectorAll('.prato').forEach(function (el) { el.querySelector('.acao').innerHTML = botao(el.getAttribute('data-id')); });
    var r = $('#montar-resumo'); if (r) r.innerHTML = resumoM(contaM(atual()));
    document.querySelectorAll('.montar [data-tam]').forEach(function (b) { b.setAttribute('aria-checked', String(Number(b.getAttribute('data-tam').split(':')[1]) === atual().tam)); });
  }

  // ---------- marmitas ----------
  function mudar(id, d, quieto) {
    id = String(id);
    var m = atual(), c = achar(id), i = m.it.indexOf(id);
    if (d > 0 && i < 0) {
      var bl = bloqueado(c);
      if (bl) { toast(bl === 'lasanha' ? 'A lasanha vai só com arroz e vinagrete' : 'Quem pede feijoada não coloca carne na marmita'); return; }
      if (ehLasanha(c)) {
        var antes2 = m.it.length;
        m.it = m.it.filter(function (x) { return vaiComLasanha(achar(x)); });
        if (m.it.length < antes2) toast('A lasanha vai só com arroz e vinagrete: tirei o resto');
        else if (!quieto) toast(c.nome + ' na marmita');
      } else if (ehFeij(c)) {
        var antes = m.it.length;
        m.it = m.it.filter(function (x) { return !ehCarne(achar(x)); });
        if (m.it.length < antes) toast('Feijoada não leva carne: tirei as carnes da marmita');
        else if (!quieto) toast(c.nome + ' na marmita');
      } else if (!quieto && c) {
        var k = contaM({ tam: m.tam, it: m.it.concat([id]) });
        toast(ehCarne(c) && k.extras ? c.nome + ': carne extra + ' + reais(EXTRA) : c.nome + ' na marmita');
      }
      var g = grupo(c);
      if (g) {
        var velho = m.it.filter(function (x) { var o = grupo(achar(x)); return o && o.id === g.id; })[0];
        if (velho) { m.it.splice(m.it.indexOf(velho), 1); toast('Troquei ' + achar(velho).nome + ' por ' + c.nome + ' (1 ' + g.nome + ' por marmita)'); }
      }
      m.it.push(id);
      if (ehEspecial(c) && m.tam !== TAM_ESPECIAL) { m.tam = TAM_ESPECIAL; toast(c.nome + ' só vai na marmita de ' + reais(TAM[TAM_ESPECIAL].preco) + ': mudei o tamanho'); }
    } else if (d < 0 && i >= 0) m.it.splice(i, 1);
    else return;
    salvarPedido_(); repintar();
    if (d > 0 && !reduzir) document.querySelectorAll('.prato[data-id="' + CSS.escape(id) + '"]').forEach(function (el) { el.classList.remove('pulsa'); void el.offsetWidth; el.classList.add('pulsa'); });
    atualizarBarra(d > 0);
    if (!$('#folha').hidden) desenharFolha();
  }
  function totais() {
    var it = ped.m.filter(function (m) { return m.it.length; }), t = 0;
    it.forEach(function (m) { t += contaM(m).preco; });
    return { it: it, n: it.length, t: t, semPreco: false };
  }
  function taxaNum() { var m = /([\d.,]+)/.exec(C.taxaEntrega || ''); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) || 0 : 0; }
  function atualizarBarra(pulo) {
    var s = totais(), b = $('#barra');
    b.hidden = s.n === 0;
    $('#barra-qtd').textContent = s.n;
    $('#barra-txt').textContent = s.n > 1 ? 'Ver as ' + s.n + ' marmitas' : 'Ver minha marmita';
    $('#barra-total').textContent = s.t ? reais(s.t) : '';
    if (pulo && !reduzir) { b.classList.remove('pulo'); void b.offsetWidth; b.classList.add('pulo'); }
  }
  function esvaziar() { ped = { m: [{ tam: 0, it: [] }], a: 0 }; salvarPedido_(); atualizarBarra(false); desenhar(); }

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
    detId = id;
    var f = urlSegura(foto(c.foto_url, 800));
    $('#det-foto').innerHTML = f ? '<img src="' + esc(f) + '" alt="' + esc(c.nome) + '">' : PRATO_SVG;
    $('#det-cat').textContent = c.categoria;
    $('#det-nome').textContent = c.nome;
    $('#det-desc').textContent = c.descricao || '';
    $('#det-desc').hidden = !c.descricao;
    $('#det-preco').textContent = ehCarne(c) ? INCLUSAS + ' carnes inclusas · cada carne a mais + ' + reais(EXTRA) : (ehFeij(c) ? 'Só na marmita de ' + reais(TAM[TAM_ESPECIAL].preco) + '. Feijoada não leva carne junto.' : ehLasanha(c) ? 'Só na marmita de ' + reais(TAM[TAM_ESPECIAL].preco) + '. A lasanha vai só com arroz e vinagrete.' : '');
    $('#det-preco').hidden = !$('#det-preco').textContent;
    pintarDet();
    abrir('detalhe');
  }
  function pintarDet() {
    var dentro = atual().it.indexOf(String(detId)) >= 0;
    $('#det-add').textContent = dentro ? 'Tirar da marmita' : 'Pôr na marmita';
    $('#det-add').classList.toggle('btn-linha', dentro);
  }
  $('#det-add').addEventListener('click', function () {
    var dentro = atual().it.indexOf(String(detId)) >= 0;
    mudar(detId, dentro ? -1 : 1); fechar();
  });

  function desenharFolha() {
    var s = totais();
    if (!s.n) { fechar(); return; }
    $('#itens').innerHTML = ped.m.map(function (m, i) {
      if (!m.it.length) return '';
      var k = contaM(m);
      return '<li class="marm' + (i === ped.a ? ' atual' : '') + '"><div class="marm-cab"><b>Marmita ' + (i + 1) + '</b><span>' + reais(k.preco) + '</span></div>' +
        '<div class="tams mini" role="radiogroup" aria-label="Tamanho da marmita ' + (i + 1) + '">' + TAM.map(function (t, j) {
          return '<button type="button" role="radio" aria-checked="' + (m.tam === j) + '" data-tam="' + i + ':' + j + '">' + esc(t.nome) + ' ' + reais(t.preco) + '</button>';
        }).join('') + '</div>' +
        '<p class="marm-itens">' + k.cs.map(function (c) { return esc(c.nome); }).join(', ') + '</p>' +
        (falta(m).length ? '<p class="marm-falta">Ainda pode escolher: ' + esc(juntar(falta(m))) + '</p>' : '') +
        (k.extras ? '<p class="marm-extra">' + k.extras + (k.extras > 1 ? ' carnes extras' : ' carne extra') + ' · + ' + reais(k.extras * EXTRA) + '</p>' : '') +
        '<div class="marm-acoes"><button type="button" class="btn-linha" data-edita="' + i + '">Mudar pratos</button><button type="button" class="btn-linha" data-remove="' + i + '">Tirar marmita</button></div></li>';
    }).join('') + '<li class="marm-nova"><button type="button" class="btn-ouro" data-nova>+ Montar outra marmita</button></li>';
    var entrega = form.receber.value === 'Entrega', taxa = entrega ? taxaNum() : 0;
    var h = '<dt>' + (s.n > 1 ? s.n + ' marmitas' : 'Marmita') + '</dt><dd>' + reais(s.t) + '</dd>';
    if (entrega && C.taxaEntrega) h += '<dt>Taxa de entrega</dt><dd>' + esc(C.taxaEntrega) + '</dd>';
    h += '<dt class="tot">Total</dt><dd class="tot">' + reais(s.t + taxa) + (s.semPreco ? ' +' : '') + '</dd>';
    $('#conta').innerHTML = h;
    if (typeof atualizarPag === 'function') atualizarPag();
  }

  // ---------- eventos ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add],[data-tira]');
    if (t) {
      e.stopPropagation();
      if (t.hasAttribute('data-add')) mudar(t.getAttribute('data-add'), 1); else mudar(t.getAttribute('data-tira'), -1);
      return;
    }
    t = e.target.closest('[data-tam]');
    if (t) {
      var v = t.getAttribute('data-tam').split(':'), mm = ped.m[+v[0]];
      if (+v[1] !== TAM_ESPECIAL && temEspecial(mm)) { toast('Feijoada e lasanha só vão na marmita de ' + reais(TAM[TAM_ESPECIAL].preco)); return; }
      mm.tam = +v[1];
      salvarPedido_(); repintar(); atualizarBarra(false); if (!$('#folha').hidden) desenharFolha();
      return;
    }
    t = e.target.closest('[data-edita],[data-remove],[data-nova]');
    if (t) {
      if (t.hasAttribute('data-remove')) {
        var r = +t.getAttribute('data-remove'); ped.m.splice(r, 1);
        if (!ped.m.length) ped.m.push({ tam: 0, it: [] });
        if (ped.a >= r && ped.a > 0) ped.a--;
        ped.a = Math.min(ped.a, ped.m.length - 1);
        salvarPedido_(); desenhar(); atualizarBarra(false); desenharFolha(); return;
      }
      if (t.hasAttribute('data-nova')) {
        var vazia = ped.m.findIndex(function (m) { return !m.it.length; });
        if (vazia < 0) { ped.m.push({ tam: atual().tam, it: [] }); vazia = ped.m.length - 1; }
        ped.a = vazia;
      } else ped.a = +t.getAttribute('data-edita');
      salvarPedido_(); fechar(); desenhar();
      window.scrollTo({ top: $('#cardapio').getBoundingClientRect().top + window.pageYOffset - 70, behavior: reduzir ? 'auto' : 'smooth' });
      toast('Escolha os pratos da marmita ' + (ped.a + 1));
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
  function pixOnline(s) { return !!C.pixOnline && form.pag.value === 'Pix' && s.t > 0; }
  function atualizarPag() {
    var s = totais(), d = $('#pag-dica'), on = pixOnline(s);
    if (form.pag.value === 'Pix' && C.pixOnline) {
      d.hidden = false;
      d.textContent = on ? 'Você paga o Pix aqui no site e o pedido vai pago pro WhatsApp.'
        : 'O Pix é combinado no WhatsApp.';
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
    feijoada_carne: 'Marmita com feijoada não leva carne. Tire a carne dessa marmita.',
    so_grande: 'Feijoada e lasanha só vão na marmita de ' + reais(TAM[TAM.length - 1].preco) + '. Confira as marmitas.',
    lasanha: 'A lasanha vai só com arroz e vinagrete. Confira as marmitas.',
    limite: 'Cada marmita leva 1 feijão, 1 arroz, 1 macarrão e 1 complemento. Confira as marmitas.',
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
    esvaziar();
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

  function itensPedido(s) { return s.it.map(function (m) { return { q: 1, nome: nomeM(m), preco: contaM(m).preco }; }); }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var s = totais(), erro = $('#erro');
    var nome = form.nome.value.trim(), end = form.endereco.value.trim(), entrega = form.receber.value === 'Entrega';
    if (!s.n) { erro.textContent = 'Seu pedido está vazio.'; return; }
    if (!nome) { erro.textContent = 'Escreva seu nome.'; form.nome.focus(); return; }
    if (entrega && !end) { erro.textContent = 'Escreva o endereço de entrega.'; form.endereco.focus(); return; }
    erro.textContent = '';
    var L = ['Olá! Quero fazer um pedido:', ''];
    s.it.forEach(function (m, i) {
      var k = contaM(m);
      L.push('*Marmita ' + (i + 1) + ' (' + k.tam.nome + ')* — ' + reais(k.preco));
      L.push(k.cs.map(function (c) { return c.nome; }).join(', '));
      if (k.extras) L.push('+' + k.extras + ' carne extra');
      L.push('');
    });
    L.push('*Total: ' + reais(s.t) + '*');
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
          marmitas: s.it.map(function (m) { return { tam: m.tam, itens: m.it }; }) },
        demo: { cliente: nome, tipo: entrega ? 'Entrega' : 'Retirada', endereco: entrega ? end : '', pagamento: 'Pix pago no site', obs: form.obs.value.trim(),
          taxa: entrega ? (C.taxaEntrega || '') : '', total: s.t, parcial: false, itens: itensPedido(s) }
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
      itens: itensPedido(s)
    });
    var link = 'https://wa.me/' + zap + '?text=' + encodeURIComponent(L.join('\n'));
    $('#ok-zap').href = link;
    var w = window.open(link, '_blank', 'noopener');
    // pedido enviado: esvazia a sacola e mostra a confirmação
    esvaziar();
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
    ped.m.forEach(function (m) { m.it = m.it.map(String).filter(function (id) { return achar(id); }); });
    salvarPedido_(); desenhar(); atualizarBarra(false); atualizarPag();
    // Pix que ficou aberto (a página recarregou enquanto a pessoa pagava no banco)
    try { PIX = JSON.parse(localStorage.getItem('card_pix') || 'null'); } catch (e) { PIX = null; }
    if (PIX && Date.now() - PIX.criado < 35 * 60000) { mostrarPix(); vigiarPix(); checarPix(); }
    else { PIX = null; pixGuardar(); }
  });
})();
