// Caixa: caixa de hoje (abrir, vender, saída, reforço, lançar pedidos, fechar) e resumo por dia, mês e ano.
(function () {
  'use strict';
  var P = window.PAINEL; if (!P) return;
  var $ = function (s) { return document.querySelector(s); };
  var esc = P.esc, DEMO = P.demo;
  function reais(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  var caixa = null, movs = [], historico = [], acao = null, carregando = false;
  var modo = 'hoje', periodo = 'dia', ref = inicioDia(new Date()), resumo = null, buscandoRes = 0;
  var FORMAS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];
  var CAT_SAIDA = ['Compras', 'Gás', 'Funcionário', 'Sangria', 'Outro'];
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function num(v) { var n = Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
  function dois(n) { return ('0' + n).slice(-2); }
  function hora(d) { d = new Date(d); return dois(d.getHours()) + ':' + dois(d.getMinutes()); }
  function dia(d) { return new Date(d).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function inicioDia(d) { d = new Date(d); d.setHours(0, 0, 0, 0); return d; }
  function formaDe(pag) { pag = String(pag || ''); return /^pix/i.test(pag) ? 'Pix' : /^dinheiro/i.test(pag) ? 'Dinheiro' : /^cart/i.test(pag) ? 'Cartão' : 'Outro'; }
  function taxaNum(t) { var m = /([\d.,]+)/.exec(t || ''); return m ? num(m[1]) || 0 : 0; }
  function catDe(m) { return m.categoria || (m.tipo === 'entrada' ? 'Venda' : 'Outro'); }
  function ehReforco(m) { return m.tipo === 'entrada' && catDe(m) === 'Reforço'; }
  function curto(v) { v = Number(v) || 0; return v >= 1000 ? 'R$ ' + (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',') + ' mil' : reais(v).replace(',00', ''); }

  // ---------- dados ----------
  var demo = {
    ler: function (k) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } },
    gravar: function (k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  };
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function buscar() {
    if (DEMO) {
      var cs = demo.ler('card_demo_caixas'), ms = demo.ler('card_demo_mov');
      caixa = cs.find(function (c) { return !c.fechado_em; }) || null;
      movs = caixa ? ms.filter(function (m) { return m.caixa_id === caixa.id; }).reverse() : [];
      historico = cs.filter(function (c) { return c.fechado_em; }).reverse().slice(0, 7).map(function (c) {
        c.vendas = ms.filter(function (m) { return m.caixa_id === c.id && m.tipo === 'entrada' && !ehReforco(m); }).reduce(function (s, m) { return s + m.valor; }, 0); return c;
      });
      return Promise.resolve();
    }
    return P.api('/rest/v1/card_caixas?select=*&fechado_em=is.null&limit=1').then(function (l) {
      caixa = (l && l[0]) || null;
      return Promise.all([
        caixa ? P.api('/rest/v1/card_caixa_mov?select=*&caixa_id=eq.' + caixa.id + '&order=criado_em.desc') : [],
        P.api('/rest/v1/card_caixas?select=*&fechado_em=not.is.null&order=aberto_em.desc&limit=7')
      ]);
    }).then(function (r) {
      movs = (r[0] || []).map(function (m) { m.valor = Number(m.valor); return m; });
      historico = r[1] || [];
      if (!historico.length) return;
      var ids = historico.map(function (c) { return c.id; }).join(',');
      return P.api('/rest/v1/card_caixa_mov?select=caixa_id,valor,categoria&tipo=eq.entrada&caixa_id=in.(' + ids + ')').then(function (l) {
        historico.forEach(function (c) { c.vendas = (l || []).filter(function (m) { return m.caixa_id === c.id && m.categoria !== 'Reforço'; }).reduce(function (s, m) { return s + Number(m.valor); }, 0); });
      });
    });
  }
  function abrirCaixa(fundo) {
    if (DEMO) { var cs = demo.ler('card_demo_caixas'); cs.push({ id: uid(), aberto_em: new Date().toISOString(), fechado_em: null, fundo: fundo, contado: null }); demo.gravar('card_demo_caixas', cs); return Promise.resolve(); }
    return P.api('/rest/v1/card_caixas', { method: 'POST', json: { fundo: fundo } });
  }
  function fecharCaixa(contado, obs) {
    var dados = { fechado_em: new Date().toISOString(), contado: contado, esperado: contas().gaveta, obs: obs || null };
    if (DEMO) { var cs = demo.ler('card_demo_caixas'); cs.forEach(function (c) { if (c.id === caixa.id) Object.assign(c, dados); }); demo.gravar('card_demo_caixas', cs); return Promise.resolve(); }
    return P.api('/rest/v1/card_caixas?id=eq.' + caixa.id, { method: 'PATCH', json: dados });
  }
  function lancar(m) {
    m.caixa_id = caixa.id;
    if (DEMO) { var ms = demo.ler('card_demo_mov'); m.id = uid(); m.criado_em = new Date().toISOString(); ms.push(m); demo.gravar('card_demo_mov', ms); return Promise.resolve(); }
    return P.api('/rest/v1/card_caixa_mov', { method: 'POST', json: m });
  }
  function apagarMov(id) {
    if (DEMO) { demo.gravar('card_demo_mov', demo.ler('card_demo_mov').filter(function (m) { return m.id !== id; })); return Promise.resolve(); }
    return P.api('/rest/v1/card_caixa_mov?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  }

  // ---------- contas do caixa aberto ----------
  function contas() {
    var r = { vendas: 0, qtd: 0, saidas: 0, reforco: 0, por: { Pix: 0, Dinheiro: 0, 'Cartão': 0, Outro: 0 }, dinheiroSaida: 0, dinheiroReforco: 0 };
    movs.forEach(function (m) {
      if (ehReforco(m)) { r.reforco += m.valor; if (m.forma === 'Dinheiro') r.dinheiroReforco += m.valor; }
      else if (m.tipo === 'entrada') { r.vendas += m.valor; r.por[m.forma] += m.valor; r.qtd++; }
      else { r.saidas += m.valor; if (m.forma === 'Dinheiro') r.dinheiroSaida += m.valor; }
    });
    r.gaveta = Math.round(((caixa ? Number(caixa.fundo) : 0) + r.por.Dinheiro + r.dinheiroReforco - r.dinheiroSaida) * 100) / 100;
    return r;
  }
  function lancado(pedidoId) { return movs.some(function (m) { return String(m.pedido_id) === String(pedidoId); }); }
  function pendentes() {
    if (!caixa) return [];
    var desde = inicioDia(caixa.aberto_em).getTime();
    return P.pedidos().filter(function (p) { return new Date(p.criado_em).getTime() >= desde && !lancado(p.id); }).sort(function (a, b) { return new Date(a.criado_em) - new Date(b.criado_em); });
  }

  // ---------- desenho ----------
  function trocaModo() {
    return '<div class="cx-modo" role="tablist"><button type="button" data-modo="hoje"' + (modo === 'hoje' ? ' class="ativo"' : '') + '>Caixa de hoje</button>' +
      '<button type="button" data-modo="resumo"' + (modo === 'resumo' ? ' class="ativo"' : '') + '>Resumo e histórico</button></div>';
  }
  function desenhar() {
    var el = $('#caixa');
    if (modo === 'resumo') { el.innerHTML = trocaModo() + desenharResumo(); return; }
    if (!caixa) {
      el.innerHTML = trocaModo() + '<div class="cx-fechado"><div class="cx-icone" aria-hidden="true">🔒</div><h2>Caixa fechado</h2>' +
        '<p>Abra o caixa para começar o dia. Informe quanto tem de troco na gaveta.</p>' +
        '<button type="button" class="btn-pri cx-grande" data-cx="abrir">Abrir caixa</button></div>' + desenharHistorico();
      return;
    }
    var r = contas(), pend = pendentes();
    el.innerHTML = trocaModo() +
      '<div class="cx-topo"><p class="cx-desde">Aberto ' + esc(dia(caixa.aberto_em)) + ', às ' + hora(caixa.aberto_em) + '</p>' +
      '<p class="cx-rot">Vendas de hoje</p><p class="cx-total">' + reais(r.vendas) + '</p>' +
      '<p class="cx-rot2">' + r.qtd + (r.qtd === 1 ? ' venda' : ' vendas') + (r.qtd ? ' · ticket médio ' + reais(r.vendas / r.qtd) : '') + (r.saidas ? ' · saíram ' + reais(r.saidas) : '') + '</p>' +
      '<div class="cx-formas">' + ['Pix', 'Dinheiro', 'Cartão'].map(function (f) {
        return '<div><span>' + f + '</span><b>' + reais(r.por[f]) + '</b></div>'; }).join('') + '</div>' +
      '<div class="cx-gaveta"><span>Dinheiro na gaveta</span><b>' + reais(r.gaveta) + '</b><small>troco ' + reais(caixa.fundo) +
        (r.dinheiroReforco ? ' + reforço ' + reais(r.dinheiroReforco) : '') + ' + vendas em dinheiro − saídas em dinheiro</small></div></div>' +
      '<div class="cx-acoes">' +
        '<button type="button" class="cx-btn cx-venda" data-cx="venda"><span>+</span>Venda</button>' +
        '<button type="button" class="cx-btn cx-saida" data-cx="saida"><span>−</span>Saída</button>' +
        '<button type="button" class="cx-btn cx-reforco" data-cx="reforco"><span>⇣</span>Reforço</button>' +
        '<button type="button" class="cx-btn cx-fechar" data-cx="fechar"><span>✓</span>Fechar</button></div>' +
      (pend.length ? '<h3 class="cx-h">Pedidos do site para lançar <small>' + pend.length + '</small></h3><ul class="cx-pend">' + pend.slice(0, 30).map(function (p) {
        var v = (Number(p.total) || 0) + taxaNum(p.taxa);
        return '<li><div><b>#' + esc(p.numero) + ' · ' + esc(p.cliente) + '</b><small>' + hora(p.criado_em) + ' · ' + esc(formaDe(p.pagamento)) +
          (p.total_parcial || !v ? ' · valor a combinar' : '') + '</small></div><button type="button" class="btn-sec" data-lancar="' + esc(p.id) + '">' +
          (v && !p.total_parcial ? 'Lançar ' + reais(v) : 'Lançar') + '</button></li>';
      }).join('') + '</ul>' : '') +
      '<h3 class="cx-h">Movimentos de hoje <small>' + movs.length + '</small></h3>' +
      (movs.length ? listaMovs(movs, true) : '<p class="vazio">Nada lançado ainda. Toque em <b>Venda</b> ou lance um pedido do site.</p>') +
      desenharHistorico();
  }
  function listaMovs(lista, apagavel) {
    return '<ul class="cx-movs">' + lista.map(function (m) {
      var c = catDe(m), extra = c !== 'Venda' ? ' · ' + esc(c) : (m.pedido_id ? ' · site' : '');
      return '<li class="' + (ehReforco(m) ? 'reforco' : m.tipo) + '"><span class="cx-hora">' + hora(m.criado_em) + '</span><div><b>' + esc(m.descricao) + '</b><small>' + esc(m.forma) + extra + '</small></div>' +
        '<span class="cx-valor">' + (m.tipo === 'entrada' ? '+ ' : '− ') + reais(m.valor) + '</span>' +
        (apagavel ? '<button type="button" class="cx-x" data-apagar-mov="' + esc(m.id) + '" aria-label="Apagar lançamento">✕</button>' : '') + '</li>';
    }).join('') + '</ul>';
  }
  function difTxt(c) {
    if (c.contado == null || c.esperado == null) return c.contado != null ? 'contado ' + reais(c.contado) : '';
    var d = Math.round((c.contado - c.esperado) * 100) / 100;
    return d === 0 ? '<i class="ok">gaveta bateu</i>' : d > 0 ? '<i class="mais">sobrou ' + reais(d) + '</i>' : '<i class="menos">faltou ' + reais(-d) + '</i>';
  }
  function desenharHistorico() {
    if (!historico.length) return '';
    return '<h3 class="cx-h">Últimos caixas fechados</h3><ul class="cx-hist">' + historico.map(function (c) {
      return '<li><button type="button" data-ver-dia="' + esc(c.aberto_em) + '"><div><b>' + esc(dia(c.aberto_em)) + '</b><small>' + hora(c.aberto_em) + ' às ' + hora(c.fechado_em) + '</small></div>' +
        '<div class="cx-hist-v"><b>' + reais(c.vendas || 0) + '</b><small>' + difTxt(c) + '</small></div></button></li>';
    }).join('') + '</ul>';
  }

  // ---------- resumo por período ----------
  function faixa() {
    var a = new Date(ref), b;
    if (periodo === 'dia') { a = inicioDia(a); b = new Date(a); b.setDate(b.getDate() + 1); }
    else if (periodo === 'mes') { a = new Date(a.getFullYear(), a.getMonth(), 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 1); }
    else { a = new Date(a.getFullYear(), 0, 1); b = new Date(a.getFullYear() + 1, 0, 1); }
    return [a, b];
  }
  function nomePeriodo() {
    var d = new Date(ref), hoje = inicioDia(new Date());
    if (periodo === 'dia') {
      var t = inicioDia(d).getTime(), base = d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() !== hoje.getFullYear() ? 'numeric' : undefined });
      return t === hoje.getTime() ? 'Hoje, ' + base : t === hoje.getTime() - 864e5 ? 'Ontem, ' + base : base;
    }
    if (periodo === 'mes') { var m = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return m.charAt(0).toUpperCase() + m.slice(1); }
    return String(d.getFullYear());
  }
  function mover(n) {
    var d = new Date(ref);
    if (periodo === 'dia') d.setDate(d.getDate() + n);
    else if (periodo === 'mes') d = new Date(d.getFullYear(), d.getMonth() + n, 1);
    else d = new Date(d.getFullYear() + n, 0, 1);
    if (d > new Date()) return;
    ref = d; carregarResumo();
  }
  function chave(d) {
    d = new Date(d);
    return periodo === 'dia' ? dois(d.getHours()) : periodo === 'mes' ? d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()) : d.getFullYear() + '-' + dois(d.getMonth() + 1);
  }
  function buscarResumo() {
    var f = faixa(), de = f[0].toISOString(), ate = f[1].toISOString();
    if (DEMO) {
      var ms = demo.ler('card_demo_mov').filter(function (m) { return m.criado_em >= de && m.criado_em < ate; });
      var g = {};
      ms.forEach(function (m) {
        var k = [chave(m.criado_em), m.tipo, m.forma, catDe(m), !!m.pedido_id].join('|');
        g[k] = g[k] || { bucket: chave(m.criado_em), tipo: m.tipo, forma: m.forma, categoria: catDe(m), site: !!m.pedido_id, qtd: 0, valor: 0 };
        g[k].qtd++; g[k].valor += m.valor;
      });
      var cs = demo.ler('card_demo_caixas').filter(function (c) { return c.aberto_em >= de && c.aberto_em < ate; });
      cs.sort(function (a, b) { return a.aberto_em < b.aberto_em ? 1 : -1; });
      return Promise.resolve({ linhas: Object.keys(g).map(function (k) { return g[k]; }), movs: periodo === 'dia' ? ms.slice().reverse() : [], caixas: cs });
    }
    return Promise.all([
      P.api('/rest/v1/rpc/card_caixa_agrupado', { method: 'POST', json: { de: de, ate: ate, grupo: periodo } }),
      periodo === 'dia' ? P.api('/rest/v1/card_caixa_mov?select=*&criado_em=gte.' + encodeURIComponent(de) + '&criado_em=lt.' + encodeURIComponent(ate) + '&order=criado_em.desc&limit=1000') : [],
      P.api('/rest/v1/card_caixas?select=*&aberto_em=gte.' + encodeURIComponent(de) + '&aberto_em=lt.' + encodeURIComponent(ate) + '&order=aberto_em.desc&limit=400')
    ]).then(function (r) {
      return { linhas: (r[0] || []).map(function (x) { x.valor = Number(x.valor); return x; }), movs: (r[1] || []).map(function (m) { m.valor = Number(m.valor); return m; }), caixas: r[2] || [] };
    }).then(function (r) { r.caixas.sort(function (a, b) { return a.aberto_em < b.aberto_em ? 1 : -1; }); return r;
    });
  }
  function carregarResumo() {
    resumo = null; desenhar();
    var meu = ++buscandoRes;
    buscarResumo().then(function (r) { if (meu !== buscandoRes) return; resumo = r; desenhar(); }).catch(function (e) { if (meu === buscandoRes) { resumo = { erro: true }; desenhar(); } P.tratarErro(e); });
  }
  function somar() {
    var s = { vendas: 0, qtd: 0, site: 0, siteQtd: 0, saidas: 0, reforco: 0, por: { Pix: 0, Dinheiro: 0, 'Cartão': 0, Outro: 0 }, cat: {}, serie: {} };
    resumo.linhas.forEach(function (l) {
      var b = s.serie[l.bucket] = s.serie[l.bucket] || { vendas: 0, saidas: 0 };
      if (l.tipo === 'entrada' && l.categoria === 'Reforço') { s.reforco += l.valor; return; }
      if (l.tipo === 'entrada') { s.vendas += l.valor; s.qtd += l.qtd; s.por[l.forma] = (s.por[l.forma] || 0) + l.valor; b.vendas += l.valor; if (l.site) { s.site += l.valor; s.siteQtd += l.qtd; } }
      else { s.saidas += l.valor; s.cat[l.categoria] = (s.cat[l.categoria] || 0) + l.valor; b.saidas += l.valor; }
    });
    return s;
  }
  function barrasSerie(s) {
    var f = faixa(), itens = [];
    if (periodo === 'dia') {
      var hs = Object.keys(s.serie).map(Number); if (!hs.length) return '';
      for (var h = Math.min.apply(null, hs.concat([10])); h <= Math.max.apply(null, hs.concat([15])); h++) itens.push({ k: dois(h), rot: h + 'h', alvo: null });
    } else if (periodo === 'mes') {
      for (var d = new Date(f[0]); d < f[1]; d.setDate(d.getDate() + 1)) itens.push({ k: chave(d), rot: String(d.getDate()), alvo: new Date(d).toISOString(), dom: d.getDay() === 0 });
    } else {
      for (var m = 0; m < 12; m++) itens.push({ k: f[0].getFullYear() + '-' + dois(m + 1), rot: MESES[m], alvo: new Date(f[0].getFullYear(), m, 1).toISOString() });
    }
    var max = Math.max.apply(null, itens.map(function (i) { return (s.serie[i.k] || {}).vendas || 0; }).concat([1]));
    return '<div class="cx-graf' + (periodo === 'mes' ? ' denso' : '') + '" role="list">' + itens.map(function (i) {
      var v = (s.serie[i.k] || {}).vendas || 0, alt = Math.max(v ? 4 : 0, Math.round(v / max * 100));
      var tag = i.alvo ? 'button type="button" data-ir="' + i.alvo + '"' : 'div';
      return '<' + tag + ' class="cx-barra' + (i.dom ? ' dom' : '') + '" role="listitem" title="' + esc(i.rot + ': ' + reais(v)) + '" aria-label="' + esc(i.rot + ': ' + reais(v)) + '">' +
        '<span class="cx-col"><i style="height:' + alt + '%"></i></span><small>' + i.rot + '</small></' + (i.alvo ? 'button' : 'div') + '>';
    }).join('') + '</div>';
  }
  function desenharResumo() {
    var topo = '<div class="cx-per"><div class="cx-perseg">' + [['dia', 'Dia'], ['mes', 'Mês'], ['ano', 'Ano']].map(function (p) {
        return '<button type="button" data-per="' + p[0] + '"' + (periodo === p[0] ? ' class="ativo"' : '') + '>' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="dia-nav"><button type="button" data-mover="-1" aria-label="Anterior">‹</button><div class="dia-meio"><b>' + esc(nomePeriodo()) + '</b>' +
      '<small><button type="button" class="cx-link" data-hoje>voltar para hoje</button></small></div>' +
      '<button type="button" data-mover="1" aria-label="Próximo"' + (faixa()[1] > new Date() ? ' disabled' : '') + '>›</button></div></div>';
    if (!resumo) return topo + '<p class="vazio">Carregando…</p>';
    if (resumo.erro) return topo + '<p class="vazio">Não deu para carregar. Confira a internet.</p>';
    var s = somar(), res = Math.round((s.vendas - s.saidas) * 100) / 100;
    if (!s.qtd && !s.saidas && !resumo.caixas.length) return topo + '<p class="vazio">Nada lançado neste período.</p>';
    var formas = FORMAS.filter(function (f) { return s.por[f]; });
    var cats = Object.keys(s.cat).sort(function (a, b) { return s.cat[b] - s.cat[a]; });
    var difs = resumo.caixas.filter(function (c) { return c.contado != null && c.esperado != null; }).reduce(function (t, c) { return t + (c.contado - c.esperado); }, 0);
    return topo +
      '<div class="cx-topo cx-res"><p class="cx-rot">Vendas</p><p class="cx-total">' + reais(s.vendas) + '</p>' +
      '<p class="cx-rot2">' + s.qtd + (s.qtd === 1 ? ' venda' : ' vendas') + (s.qtd ? ' · ticket médio ' + reais(s.vendas / s.qtd) : '') + '</p>' +
      '<div class="cx-formas"><div><span>Saídas</span><b>' + reais(s.saidas) + '</b></div><div><span>Sobrou</span><b class="' + (res < 0 ? 'neg' : '') + '">' + reais(res) + '</b></div>' +
      '<div><span>Pelo site (' + s.siteQtd + ')</span><b>' + curto(s.site) + '</b></div></div></div>' +
      (periodo !== 'dia' || Object.keys(s.serie).length ? '<h3 class="cx-h">' + (periodo === 'dia' ? 'Vendas por hora' : periodo === 'mes' ? 'Vendas por dia' : 'Vendas por mês') +
        (periodo !== 'dia' ? ' <small>toque para abrir</small>' : '') + '</h3>' + barrasSerie(s) : '') +
      (formas.length ? '<h3 class="cx-h">Formas de pagamento</h3><ul class="cx-bars">' + formas.map(function (f) {
        var p = s.vendas ? Math.round(s.por[f] / s.vendas * 100) : 0;
        return '<li><span>' + f + '</span><i><em style="width:' + p + '%"></em></i><b>' + reais(s.por[f]) + '</b><small>' + p + '%</small></li>'; }).join('') + '</ul>' : '') +
      (cats.length ? '<h3 class="cx-h">Para onde foi o dinheiro</h3><ul class="cx-bars saida">' + cats.map(function (c) {
        var p = s.saidas ? Math.round(s.cat[c] / s.saidas * 100) : 0;
        return '<li><span>' + esc(c) + '</span><i><em style="width:' + p + '%"></em></i><b>' + reais(s.cat[c]) + '</b><small>' + p + '%</small></li>'; }).join('') + '</ul>' : '') +
      (resumo.caixas.length ? '<h3 class="cx-h">Fechamentos <small>' + resumo.caixas.length + '</small></h3>' +
        (periodo !== 'dia' && difs ? '<p class="cx-difsoma ' + (difs > 0 ? 'mais' : 'menos') + '">No período a gaveta ' + (difs > 0 ? 'sobrou ' + reais(difs) : 'faltou ' + reais(-difs)) + ' no total.</p>' : '') +
        '<ul class="cx-hist">' + resumo.caixas.slice(0, periodo === 'ano' ? 0 : 40).map(function (c) {
          return '<li><button type="button" data-ver-dia="' + esc(c.aberto_em) + '"><div><b>' + esc(dia(c.aberto_em)) + '</b><small>' + hora(c.aberto_em) + (c.fechado_em ? ' às ' + hora(c.fechado_em) : ' · aberto agora') + ' · troco ' + reais(c.fundo) + '</small></div>' +
            '<div class="cx-hist-v"><small>' + (c.fechado_em ? difTxt(c) : '') + '</small></div></button></li>'; }).join('') + '</ul>' : '') +
      (periodo === 'dia' && resumo.movs.length ? '<h3 class="cx-h">Movimentos do dia <small>' + resumo.movs.length + '</small></h3>' + listaMovs(resumo.movs, false) : '');
  }

  // ---------- janelas ----------
  function seg(nome, lista, padrao, rot) {
    return '<fieldset class="seg"><legend>' + (rot || 'Forma') + '</legend>' + lista.map(function (f) {
      return '<label><input type="radio" name="' + nome + '" value="' + f + '"' + (f === padrao ? ' checked' : '') + '><span>' + f + '</span></label>';
    }).join('') + '</fieldset>';
  }
  function campoValor(rot, val) {
    return '<label>' + rot + '<span class="preco-campo"><i>R$</i><input name="valor" inputmode="decimal" maxlength="10" placeholder="0,00" value="' + (val != null ? String(val.toFixed(2)).replace('.', ',') : '') + '"></span></label>';
  }
  function janela(tipo, extra) {
    acao = { tipo: tipo, extra: extra };
    var t = '', c = '', ok = 'Salvar';
    if (tipo === 'abrir') { t = 'Abrir caixa'; ok = 'Abrir caixa'; c = campoValor('Troco na gaveta', 0) + '<p class="dica">É o dinheiro que já está na gaveta para dar troco. Pode ser zero.</p>'; }
    if (tipo === 'venda') { t = 'Nova venda'; ok = 'Lançar venda'; c = '<label>O que foi vendido<input name="descricao" maxlength="120" value="Venda no balcão"></label>' + campoValor('Valor') + seg('forma', FORMAS, 'Dinheiro'); }
    if (tipo === 'saida') { t = 'Saída do caixa'; ok = 'Lançar saída'; c = seg('categoria', CAT_SAIDA, 'Compras', 'Tipo de saída') + '<label>Motivo<input name="descricao" maxlength="120" placeholder="Ex.: carne do açougue, botijão"></label>' + campoValor('Valor') + seg('forma', FORMAS, 'Dinheiro', 'Saiu de onde'); }
    if (tipo === 'reforco') { t = 'Reforço de troco'; ok = 'Lançar reforço'; c = '<p class="dica">Dinheiro que entrou na gaveta sem ser venda (ex.: troco trazido de casa). Não conta como venda.</p>' + campoValor('Valor'); }
    if (tipo === 'pedido') {
      var p = extra, v = (Number(p.total) || 0) + taxaNum(p.taxa);
      t = 'Lançar pedido #' + p.numero; ok = 'Lançar no caixa';
      c = '<p class="dica">' + esc(p.cliente) + ' · ' + (p.itens || []).map(function (i) { return esc(i.q + 'x ' + i.nome); }).join(', ') + '</p>' +
        campoValor(p.total_parcial || !v ? 'Valor cobrado (tinha item a combinar)' : 'Valor cobrado (com taxa)', v || null) + seg('forma', FORMAS, formaDe(p.pagamento));
    }
    if (tipo === 'fechar') {
      var r = contas(); t = 'Fechar caixa'; ok = 'Fechar caixa';
      c = '<div class="cx-resumo"><p><span>Vendas</span><b>' + reais(r.vendas) + '</b></p><p><span>Saídas</span><b>' + reais(r.saidas) + '</b></p>' +
        '<p><span>Pix</span><b>' + reais(r.por.Pix) + '</b></p><p><span>Cartão</span><b>' + reais(r.por['Cartão']) + '</b></p>' +
        '<p class="forte"><span>Dinheiro que deve ter na gaveta</span><b>' + reais(r.gaveta) + '</b></p></div>' +
        campoValor('Quanto você contou na gaveta?') + '<p class="cx-dif" id="cx-dif"></p>' +
        '<label>Observação (opcional)<textarea name="obs" rows="2" maxlength="300"></textarea></label>';
    }
    $('#jc-tit').textContent = t; $('#jc-ok').textContent = ok; $('#jc-corpo').innerHTML = c; $('#jc-erro').textContent = '';
    P.abrir('#jan-caixa');
    var foco = $('#jc-corpo').querySelector('input[name=valor]'); if (foco) setTimeout(function () { foco.focus(); foco.select(); }, 60);
  }
  $('#jc-corpo').addEventListener('input', function (e) {
    if (!acao || acao.tipo !== 'fechar' || e.target.name !== 'valor') return;
    var v = num(e.target.value), d = $('#cx-dif'), g = contas().gaveta;
    if (isNaN(v) || e.target.value.trim() === '') { d.textContent = ''; return; }
    var dif = Math.round((v - g) * 100) / 100;
    d.className = 'cx-dif ' + (dif === 0 ? 'ok' : dif > 0 ? 'mais' : 'menos');
    d.textContent = dif === 0 ? 'Bateu certinho.' : dif > 0 ? 'Sobrou ' + reais(dif) + '.' : 'Faltou ' + reais(-dif) + '.';
  });
  $('#form-caixa').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = $('#jc-erro'), v = f.valor ? num(f.valor.value) : 0, pr, tipo = acao.tipo;
    if (f.valor && (isNaN(v) || v < 0 || (tipo !== 'abrir' && tipo !== 'fechar' && v === 0) || (tipo === 'fechar' && f.valor.value.trim() === ''))) {
      err.textContent = 'Escreva um valor válido. Ex.: 25,50'; f.valor.focus(); return;
    }
    if (tipo === 'abrir') pr = abrirCaixa(v);
    else if (tipo === 'fechar') pr = fecharCaixa(v, f.obs.value.trim());
    else if (tipo === 'reforco') pr = lancar({ tipo: 'entrada', categoria: 'Reforço', forma: 'Dinheiro', descricao: 'Reforço de troco', valor: v, pedido_id: null });
    else {
      var desc = tipo === 'pedido' ? 'Pedido #' + acao.extra.numero + ' · ' + acao.extra.cliente : (f.descricao.value.trim() || (tipo === 'venda' ? 'Venda no balcão' : f.categoria.value));
      pr = lancar({ tipo: tipo === 'saida' ? 'saida' : 'entrada', categoria: tipo === 'saida' ? f.categoria.value : null, forma: f.forma.value, descricao: desc.slice(0, 120), valor: v, pedido_id: tipo === 'pedido' ? acao.extra.id : null });
    }
    var btn = $('#jc-ok'), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Salvando…';
    pr.then(function () {
      P.fechar();
      P.aviso({ abrir: 'Caixa aberto', fechar: 'Caixa fechado', venda: 'Venda lançada', saida: 'Saída lançada', reforco: 'Reforço lançado', pedido: 'Pedido lançado no caixa' }[tipo]);
      return carregar();
    }).catch(function (x) {
      if (x && (x.status === 409 || /23505|duplicate/i.test(x.msg || ''))) err.textContent = tipo === 'abrir' ? 'Já existe um caixa aberto.' : 'Esse pedido já foi lançado no caixa.';
      else { err.textContent = 'Não deu para salvar. Confira a internet e tente de novo.'; P.tratarErro(x); }
    }).then(function () { btn.disabled = false; btn.textContent = txt; });
  });

  // ---------- cliques ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cx],[data-lancar],[data-apagar-mov],[data-modo],[data-per],[data-mover],[data-hoje],[data-ir],[data-ver-dia]'); if (!b) return;
    if (b.dataset.modo) { modo = b.dataset.modo; if (modo === 'resumo') carregarResumo(); else desenhar(); return; }
    if (b.dataset.per) { periodo = b.dataset.per; carregarResumo(); return; }
    if (b.dataset.mover) { mover(+b.dataset.mover); return; }
    if (b.hasAttribute('data-hoje')) { ref = inicioDia(new Date()); carregarResumo(); return; }
    if (b.dataset.ir) { ref = new Date(b.dataset.ir); periodo = periodo === 'ano' ? 'mes' : 'dia'; carregarResumo(); return; }
    if (b.dataset.verDia) { ref = inicioDia(b.dataset.verDia); periodo = 'dia'; modo = 'resumo'; carregarResumo(); window.scrollTo(0, 0); return; }
    if (b.dataset.cx) { janela(b.dataset.cx); return; }
    if (b.dataset.lancar) {
      var p = P.pedidos().find(function (x) { return String(x.id) === b.dataset.lancar; }); if (!p) return;
      if (lancado(p.id)) { P.aviso('Esse pedido já está no caixa'); return; }
      if (!caixa) { P.aviso('Abra o caixa primeiro, na aba Caixa', true); return; }
      janela('pedido', p); return;
    }
    if (b.dataset.apagarMov) {
      var m = movs.find(function (x) { return String(x.id) === b.dataset.apagarMov; }); if (!m) return;
      if (b.dataset.certeza !== '1') { b.dataset.certeza = '1'; b.textContent = 'Apagar?'; b.classList.add('certeza'); setTimeout(function () { if (b.isConnected) { b.dataset.certeza = ''; b.textContent = '✕'; b.classList.remove('certeza'); } }, 3000); return; }
      apagarMov(m.id).then(function () { P.aviso('Lançamento apagado'); return carregar(); }).catch(P.tratarErro);
    }
  });

  function carregar() {
    if (carregando) return Promise.resolve();
    carregando = true;
    return buscar().then(function () { if (modo === 'resumo' && resumo) { carregando = false; return carregarResumo(); } desenhar(); P.redesenharPedidos(); })
      .catch(P.tratarErro).then(function () { carregando = false; });
  }
  window.CAIXA = { carregar: carregar, lancado: lancado };
  setInterval(function () { if (!$('#aba-caixa').hidden && !document.hidden && caixa && modo === 'hoje') desenhar(); }, 8000);
  if (!$('#tela-painel').hidden) carregar();
})();
