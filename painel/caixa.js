// Caixa do dia: abrir com troco, lançar vendas e saídas, lançar pedidos do site, fechar conferindo a gaveta.
(function () {
  'use strict';
  var P = window.PAINEL; if (!P) return;
  var $ = function (s) { return document.querySelector(s); };
  var esc = P.esc, reais = P.reais, DEMO = P.demo;
  var caixa = null, movs = [], historico = [], acao = null, carregando = false;
  var FORMAS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];

  function num(v) { var n = Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
  function hora(d) { d = new Date(d); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function dia(d) { return new Date(d).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function formaDe(pag) { pag = String(pag || ''); return /^pix/i.test(pag) ? 'Pix' : /^dinheiro/i.test(pag) ? 'Dinheiro' : /^cart/i.test(pag) ? 'Cartão' : 'Outro'; }
  function taxaNum(t) { var m = /([\d.,]+)/.exec(t || ''); return m ? num(m[1]) || 0 : 0; }

  // ---------- dados (banco ou modo de teste) ----------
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
      historico = cs.filter(function (c) { return c.fechado_em; }).reverse().slice(0, 10).map(function (c) {
        c.entradas = ms.filter(function (m) { return m.caixa_id === c.id && m.tipo === 'entrada'; }).reduce(function (s, m) { return s + m.valor; }, 0); return c;
      });
      return Promise.resolve();
    }
    return P.api('/rest/v1/card_caixas?select=*&fechado_em=is.null&limit=1').then(function (l) {
      caixa = (l && l[0]) || null;
      return Promise.all([
        caixa ? P.api('/rest/v1/card_caixa_mov?select=*&caixa_id=eq.' + caixa.id + '&order=criado_em.desc') : [],
        P.api('/rest/v1/card_caixas?select=*&fechado_em=not.is.null&order=aberto_em.desc&limit=10')
      ]);
    }).then(function (r) {
      movs = (r[0] || []).map(function (m) { m.valor = Number(m.valor); return m; });
      historico = r[1] || [];
      if (!historico.length) return;
      var ids = historico.map(function (c) { return c.id; }).join(',');
      return P.api('/rest/v1/card_caixa_mov?select=caixa_id,valor&tipo=eq.entrada&caixa_id=in.(' + ids + ')').then(function (l) {
        historico.forEach(function (c) { c.entradas = (l || []).filter(function (m) { return m.caixa_id === c.id; }).reduce(function (s, m) { return s + Number(m.valor); }, 0); });
      });
    });
  }
  function abrirCaixa(fundo) {
    if (DEMO) { var cs = demo.ler('card_demo_caixas'); cs.push({ id: uid(), aberto_em: new Date().toISOString(), fechado_em: null, fundo: fundo, contado: null }); demo.gravar('card_demo_caixas', cs); return Promise.resolve(); }
    return P.api('/rest/v1/card_caixas', { method: 'POST', json: { fundo: fundo } });
  }
  function fecharCaixa(contado, obs) {
    var dados = { fechado_em: new Date().toISOString(), contado: contado, obs: obs || null };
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

  // ---------- contas ----------
  function contas() {
    var r = { entradas: 0, saidas: 0, por: { Pix: 0, Dinheiro: 0, 'Cartão': 0, Outro: 0 }, dinheiroSaida: 0, vendas: 0 };
    movs.forEach(function (m) {
      if (m.tipo === 'entrada') { r.entradas += m.valor; r.por[m.forma] += m.valor; r.vendas++; }
      else { r.saidas += m.valor; if (m.forma === 'Dinheiro') r.dinheiroSaida += m.valor; }
    });
    r.gaveta = (caixa ? Number(caixa.fundo) : 0) + r.por.Dinheiro - r.dinheiroSaida;
    r.saldo = r.entradas - r.saidas;
    return r;
  }
  function lancado(pedidoId) { return movs.some(function (m) { return String(m.pedido_id) === String(pedidoId); }); }
  function pendentes() {
    if (!caixa) return [];
    var d0 = new Date(caixa.aberto_em); d0.setHours(0, 0, 0, 0); var desde = d0.getTime();
    return P.pedidos().filter(function (p) { return new Date(p.criado_em).getTime() >= desde && !lancado(p.id); });
  }

  // ---------- desenho ----------
  function desenhar() {
    var el = $('#caixa');
    if (!caixa) {
      el.innerHTML = '<div class="cx-fechado"><div class="cx-icone" aria-hidden="true">🔒</div><h2>Caixa fechado</h2>' +
        '<p>Abra o caixa para começar o dia. Informe quanto tem de troco na gaveta.</p>' +
        '<button type="button" class="btn-pri cx-grande" data-cx="abrir">Abrir caixa</button></div>' + desenharHistorico();
      return;
    }
    var r = contas(), pend = pendentes();
    el.innerHTML =
      '<div class="cx-topo"><p class="cx-desde">Aberto ' + esc(dia(caixa.aberto_em)) + ', às ' + hora(caixa.aberto_em) + '</p>' +
      '<p class="cx-rot">Entrou hoje</p><p class="cx-total">' + reais(r.entradas) + '</p>' +
      '<p class="cx-rot2">' + r.vendas + (r.vendas === 1 ? ' venda' : ' vendas') + (r.saidas ? ' · saíram ' + reais(r.saidas) : '') + '</p>' +
      '<div class="cx-formas">' + ['Pix', 'Dinheiro', 'Cartão'].map(function (f) {
        return '<div><span>' + f + '</span><b>' + reais(r.por[f]) + '</b></div>'; }).join('') + '</div>' +
      '<div class="cx-gaveta"><span>Dinheiro na gaveta</span><b>' + reais(r.gaveta) + '</b><small>troco ' + reais(caixa.fundo) + ' + dinheiro − saídas em dinheiro</small></div></div>' +
      '<div class="cx-acoes">' +
        '<button type="button" class="cx-btn cx-venda" data-cx="venda"><span>+</span>Venda</button>' +
        '<button type="button" class="cx-btn cx-saida" data-cx="saida"><span>−</span>Saída</button>' +
        '<button type="button" class="cx-btn cx-fechar" data-cx="fechar"><span>✓</span>Fechar</button></div>' +
      (pend.length ? '<h3 class="cx-h">Pedidos do site para lançar <small>' + pend.length + '</small></h3><ul class="cx-pend">' + pend.slice(0, 30).map(function (p) {
        var v = (Number(p.total) || 0) + taxaNum(p.taxa);
        return '<li><div><b>#' + esc(p.numero) + ' · ' + esc(p.cliente) + '</b><small>' + hora(p.criado_em) + ' · ' + esc(formaDe(p.pagamento)) +
          (p.total_parcial || !v ? ' · valor a combinar' : '') + '</small></div><button type="button" class="btn-sec" data-lancar="' + esc(p.id) + '">' +
          (v && !p.total_parcial ? 'Lançar ' + reais(v) : 'Lançar') + '</button></li>';
      }).join('') + '</ul>' : '') +
      '<h3 class="cx-h">Movimentos de hoje <small>' + movs.length + '</small></h3>' +
      (movs.length ? '<ul class="cx-movs">' + movs.map(function (m) {
        return '<li class="' + m.tipo + '"><span class="cx-hora">' + hora(m.criado_em) + '</span><div><b>' + esc(m.descricao) + '</b><small>' + esc(m.forma) + '</small></div>' +
          '<span class="cx-valor">' + (m.tipo === 'entrada' ? '+ ' : '− ') + reais(m.valor) + '</span>' +
          '<button type="button" class="cx-x" data-apagar-mov="' + esc(m.id) + '" aria-label="Apagar lançamento">✕</button></li>';
      }).join('') + '</ul>' : '<p class="vazio">Nada lançado ainda. Toque em <b>Venda</b> ou lance um pedido do site.</p>') +
      desenharHistorico();
  }
  function desenharHistorico() {
    if (!historico.length) return '';
    return '<h3 class="cx-h">Caixas anteriores</h3><ul class="cx-hist">' + historico.map(function (c) {
      var esperado = null, dif = '';
      return '<li><div><b>' + esc(dia(c.aberto_em)) + '</b><small>' + hora(c.aberto_em) + ' às ' + hora(c.fechado_em) + '</small></div>' +
        '<div class="cx-hist-v"><b>' + reais(c.entradas || 0) + '</b><small>' + (c.contado != null ? 'contado ' + reais(c.contado) : '') + '</small></div></li>';
    }).join('') + '</ul>';
  }

  // ---------- janelas ----------
  function seg(nome, padrao) {
    return '<fieldset class="seg"><legend>Forma</legend>' + FORMAS.map(function (f) {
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
    if (tipo === 'venda') { t = 'Nova venda'; ok = 'Lançar venda'; c = '<label>O que foi vendido<input name="descricao" maxlength="120" value="Venda no balcão"></label>' + campoValor('Valor') + seg('forma', 'Dinheiro'); }
    if (tipo === 'saida') { t = 'Saída do caixa'; ok = 'Lançar saída'; c = '<label>Motivo<input name="descricao" maxlength="120" placeholder="Ex.: compra de gás, sangria"></label>' + campoValor('Valor') + seg('forma', 'Dinheiro'); }
    if (tipo === 'pedido') {
      var p = extra, v = (Number(p.total) || 0) + taxaNum(p.taxa);
      t = 'Lançar pedido #' + p.numero; ok = 'Lançar no caixa';
      c = '<p class="dica">' + esc(p.cliente) + ' · ' + (p.itens || []).map(function (i) { return esc(i.q + 'x ' + i.nome); }).join(', ') + '</p>' +
        campoValor(p.total_parcial || !v ? 'Valor cobrado (tinha item a combinar)' : 'Valor cobrado (com taxa)', v || null) + seg('forma', formaDe(p.pagamento));
    }
    if (tipo === 'fechar') {
      var r = contas(); t = 'Fechar caixa'; ok = 'Fechar caixa';
      c = '<div class="cx-resumo"><p><span>Entrou</span><b>' + reais(r.entradas) + '</b></p><p><span>Saiu</span><b>' + reais(r.saidas) + '</b></p>' +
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
    var f = e.target, err = $('#jc-erro'), v = f.valor ? num(f.valor.value) : 0, pr;
    if (f.valor && (isNaN(v) || v < 0 || (acao.tipo !== 'abrir' && v === 0 && acao.tipo !== 'fechar') || (acao.tipo === 'fechar' && f.valor.value.trim() === ''))) {
      err.textContent = 'Escreva um valor válido. Ex.: 25,50'; f.valor.focus(); return;
    }
    if (acao.tipo === 'abrir') pr = abrirCaixa(v);
    else if (acao.tipo === 'fechar') pr = fecharCaixa(v, f.obs.value.trim());
    else {
      var desc = acao.tipo === 'pedido' ? 'Pedido #' + acao.extra.numero + ' · ' + acao.extra.cliente : (f.descricao.value.trim() || (acao.tipo === 'venda' ? 'Venda no balcão' : ''));
      if (!desc) { err.textContent = 'Escreva o motivo da saída.'; f.descricao.focus(); return; }
      pr = lancar({ tipo: acao.tipo === 'saida' ? 'saida' : 'entrada', forma: f.forma.value, descricao: desc.slice(0, 120), valor: v, pedido_id: acao.tipo === 'pedido' ? acao.extra.id : null });
    }
    var btn = $('#jc-ok'), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Salvando…';
    var tipo = acao.tipo;
    pr.then(function () {
      P.fechar();
      P.aviso({ abrir: 'Caixa aberto', fechar: 'Caixa fechado', venda: 'Venda lançada', saida: 'Saída lançada', pedido: 'Pedido lançado no caixa' }[tipo]);
      return carregar();
    }).catch(function (x) {
      if (x && (x.status === 409 || /23505|duplicate/i.test(x.msg || ''))) err.textContent = tipo === 'abrir' ? 'Já existe um caixa aberto.' : 'Esse pedido já foi lançado no caixa.';
      else { err.textContent = 'Não deu para salvar. Confira a internet e tente de novo.'; P.tratarErro(x); }
    }).then(function () { btn.disabled = false; btn.textContent = txt; });
  });

  // ---------- cliques ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cx],[data-lancar],[data-apagar-mov]'); if (!b) return;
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
    return buscar().then(function () { desenhar(); P.redesenharPedidos(); }).catch(P.tratarErro).then(function () { carregando = false; });
  }
  window.CAIXA = { carregar: carregar, lancado: lancado };
  // pedidos novos chegando enquanto o caixa está na tela
  setInterval(function () { if (!$('#aba-caixa').hidden && !document.hidden && caixa) desenhar(); }, 8000);
  if (!$('#aba-caixa').hidden || !$('#tela-painel').hidden) carregar();
})();
