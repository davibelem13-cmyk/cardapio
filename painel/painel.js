(function () {
  'use strict';
  var C = window.CONFIG || {};
  var DEMO = /[?&]demo\b/.test(location.search);
  var API = C.supabaseUrl, KEY = C.supabaseKey, BUCKET = 'card-fotos';
  var $ = function (s) { return document.querySelector(s); };
  var sessao = null, comidas = [], filtro = 'todas', editando = null, fotoNova = null, apagarId = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function reais(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); }
  function mini(url) {
    if (!url || !/^https:\/\//.test(url)) return '';
    return /^https:\/\/images\.unsplash\.com\//.test(url) && url.indexOf('?') < 0 ? url + '?w=200&h=200&fit=crop&auto=format&q=70' : url;
  }
  var tAviso;
  function aviso(msg, ruim) {
    var a = $('#aviso'); a.textContent = msg; a.classList.toggle('ruim', !!ruim); a.classList.add('ver');
    clearTimeout(tAviso); tAviso = setTimeout(function () { a.classList.remove('ver'); }, 2600);
  }
  $('#cab-nome').textContent = C.nome || 'Cardápio';
  $('#login-loja').textContent = C.nome || '';

  // ================= sessão / login =================
  function guardar(s) {
    sessao = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expira: Date.now() + (s.expires_in || 3600) * 1000 - 60000 } : null;
    try { s ? localStorage.setItem('card_sessao', JSON.stringify(sessao)) : localStorage.removeItem('card_sessao'); } catch (e) {}
  }
  function auth(tipo, corpo) {
    return fetch(API + '/auth/v1/token?grant_type=' + tipo, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo)
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); });
  }
  function token() {
    if (!sessao) return Promise.reject({ sair: true });
    if (Date.now() < sessao.expira) return Promise.resolve(sessao.access_token);
    return auth('refresh_token', { refresh_token: sessao.refresh_token })
      .then(function (s) { guardar(s); return s.access_token; })
      .catch(function () { guardar(null); throw { sair: true }; });
  }
  function api(caminho, op) {
    op = op || {};
    return token().then(function (t) {
      var h = { apikey: KEY, Authorization: 'Bearer ' + t };
      if (op.json !== undefined) { h['Content-Type'] = 'application/json'; h.Prefer = 'return=representation'; }
      Object.assign(h, op.headers || {});
      return fetch(API + caminho, { method: op.method || 'GET', headers: h, body: op.json !== undefined ? JSON.stringify(op.json) : op.body });
    }).then(function (r) {
      if (r.status === 401) { guardar(null); throw { sair: true }; }
      if (!r.ok) return r.text().then(function (t) { throw { status: r.status, msg: t }; });
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function tratarErro(e) {
    if (e && e.sair) { aviso('Sua sessão acabou. Entre de novo.', true); mostrarLogin(); return; }
    console.error(e);
    aviso(navigator.onLine === false ? 'Sem internet. Tente de novo.' : 'Não deu certo. Tente de novo.', true);
  }

  function mostrarLogin() { $('#tela-painel').hidden = true; $('#tela-login').hidden = false; }
  function mostrarPainel() { $('#tela-login').hidden = true; $('#tela-painel').hidden = false; carregar(); iniciarPedidos(); var ab = 'pedidos'; try { ab = localStorage.getItem('card_aba') || 'pedidos'; } catch (e) {} irParaAba(ab); }

  $('#ver-senha').addEventListener('click', function () {
    var i = $('#form-login').senha; i.type = i.type === 'password' ? 'text' : 'password';
  });
  $('#form-login').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, u = f.usuario.value.trim().toLowerCase(), s = f.senha.value, err = $('#erro-login');
    if (!u || !s) { err.textContent = 'Preencha usuário e senha.'; return; }
    err.textContent = ''; $('#btn-entrar').disabled = true; $('#btn-entrar').textContent = 'Entrando…';
    var email = u.indexOf('@') < 0 ? u + '@' + (C.loginDominio || 'cardapio.local') : u;
    auth('password', { email: email, password: s })
      .then(function (ses) {
        guardar(ses);
        return api('/rest/v1/card_admins?select=user_id');
      })
      .then(function (l) {
        if (!l || !l.length) { guardar(null); throw { semAcesso: true }; }
        f.senha.value = ''; mostrarPainel();
      })
      .catch(function (x) {
        err.textContent = x && x.semAcesso ? 'Este usuário não tem acesso a este painel.'
          : (x && (x.error_code === 'invalid_credentials' || x.error === 'invalid_grant')) ? 'Usuário ou senha errados.'
          : 'Não foi possível entrar. Confira a internet e tente de novo.';
      })
      .then(function () { $('#btn-entrar').disabled = false; $('#btn-entrar').textContent = 'Entrar'; });
  });
  $('#sair').addEventListener('click', function () {
    if (DEMO) { location.href = '/'; return; }
    var t = sessao && sessao.access_token;
    guardar(null);
    if (t) fetch(API + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }).catch(function () {});
    mostrarLogin();
  });

  // ================= dados =================
  var demoBanco = {
    ler: function () {
      try { var d = JSON.parse(localStorage.getItem('card_demo') || 'null'); if (d) return d; } catch (e) {}
      return JSON.parse(JSON.stringify(window.CARD_DEMO || []));
    },
    gravar: function (l) { localStorage.setItem('card_demo', JSON.stringify(l)); }
  };

  function carregar() {
    var p = DEMO ? Promise.resolve(demoBanco.ler())
      : api('/rest/v1/card_comidas?select=*&order=categoria.asc,ordem.asc,nome.asc');
    return p.then(function (l) { comidas = l || []; desenhar(); }).catch(tratarErro);
  }

  function salvarComida(dados, id) {
    if (DEMO) {
      var l = demoBanco.ler(), item;
      if (id) { item = l.find(function (c) { return c.id === id; }); Object.assign(item, dados); }
      else { item = Object.assign({ id: 'demo-' + Date.now(), ordem: l.length }, dados); l.push(item); }
      demoBanco.gravar(l); return Promise.resolve(item);
    }
    return id
      ? api('/rest/v1/card_comidas?id=eq.' + encodeURIComponent(id), { method: 'PATCH', json: dados }).then(function (r) { return r[0]; })
      : api('/rest/v1/card_comidas', { method: 'POST', json: dados }).then(function (r) { return r[0]; });
  }
  function apagarComida(id) {
    if (DEMO) { demoBanco.gravar(demoBanco.ler().filter(function (c) { return c.id !== id; })); return Promise.resolve(); }
    return api('/rest/v1/card_comidas?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  }
  function caminhoFoto(url) {
    var base = API + '/storage/v1/object/public/' + BUCKET + '/';
    return url && url.indexOf(base) === 0 ? url.slice(base.length) : null;
  }
  function apagarFoto(url) {
    var c = caminhoFoto(url);
    if (!c || DEMO) return Promise.resolve();
    return api('/storage/v1/object/' + BUCKET + '/' + c, { method: 'DELETE' }).catch(function () {});
  }

  // reduz a foto no celular antes de mandar (fica leve e rápida)
  function prepararFoto(arquivo) {
    return new Promise(function (ok, falha) {
      var url = URL.createObjectURL(arquivo), img = new Image();
      img.onload = function () {
        var max = 1000, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) {
          if (b && b.type === 'image/webp') return ok(b);
          cv.toBlob(function (j) { j ? ok(j) : falha(new Error('foto')); }, 'image/jpeg', 0.82);
        }, 'image/webp', 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); falha(new Error('foto')); };
      img.src = url;
    });
  }
  function enviarFoto(blob) {
    if (DEMO) {
      return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.readAsDataURL(blob); });
    }
    var ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    var nome = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.' + ext;
    return api('/storage/v1/object/' + BUCKET + '/' + nome, {
      method: 'POST', body: blob, headers: { 'Content-Type': blob.type, 'Cache-Control': '31536000' }
    }).then(function () { return API + '/storage/v1/object/public/' + BUCKET + '/' + nome; });
  }

  // ================= lista =================
  function categorias() {
    var base = (C.categorias || []).slice();
    comidas.forEach(function (c) { if (base.indexOf(c.categoria) < 0) base.push(c.categoria); });
    return base;
  }
  function desenhar() {
    var on = comidas.filter(function (c) { return c.disponivel; }).length;
    $('#resumo').innerHTML = '<span class="on"><b>' + on + '</b>no cardápio</span><span class="off"><b>' +
      (comidas.length - on) + '</b>fora do cardápio</span>';
    var q = $('#busca').value.trim().toLowerCase();
    var l = comidas.filter(function (c) {
      if (filtro === 'on' && !c.disponivel) return false;
      if (filtro === 'off' && c.disponivel) return false;
      return !q || c.nome.toLowerCase().indexOf(q) >= 0;
    });
    if (!comidas.length) { $('#lista').innerHTML = '<p class="vazio">Nenhuma comida ainda. Toque em <b>Adicionar comida</b> para começar.</p>'; return; }
    if (!l.length) { $('#lista').innerHTML = '<p class="vazio">Nada por aqui.</p>'; return; }
    $('#lista').innerHTML = categorias().map(function (cat) {
      var it = l.filter(function (c) { return c.categoria === cat; });
      if (!it.length) return '';
      return '<section class="grupo"><h2>' + esc(cat) + '</h2>' + it.map(item).join('') + '</section>';
    }).join('');
  }
  function item(c) {
    var f = mini(c.foto_url);
    return '<article class="item' + (c.disponivel ? '' : ' fora') + '" data-id="' + esc(c.id) + '">' +
      (f ? '<img class="item-foto" src="' + esc(f) + '" alt="" loading="lazy">' : '<div class="item-sem">🍽️</div>') +
      '<div class="item-info"><div class="item-tit"><h3>' + esc(c.nome) + '</h3>' +
      (c.preco != null ? '<span class="item-preco">' + reais(c.preco) + '</span>' : '') + '</div>' +
      '<div class="item-acoes"><label class="troca"><input type="checkbox" data-disp="' + esc(c.id) + '"' + (c.disponivel ? ' checked' : '') + '>' +
      '<span class="troca-bola"></span><span class="troca-txt"></span></label>' +
      '<button type="button" class="btn-sec" data-editar="' + esc(c.id) + '">Editar</button>' +
      '<button type="button" class="btn-sec" data-apagar="' + esc(c.id) + '" aria-label="Apagar ' + esc(c.nome) + '">🗑</button></div></div></article>';
  }
  function acha(id) { return comidas.find(function (c) { return String(c.id) === String(id); }); }

  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('item-foto')) {
      var d = document.createElement('div'); d.className = 'item-sem'; d.textContent = '🍽️'; t.replaceWith(d);
    }
  }, true);

  // ligar / desligar disponível
  $('#lista').addEventListener('change', function (e) {
    var id = e.target.getAttribute('data-disp'); if (!id) return;
    var c = acha(id), v = e.target.checked;
    c.disponivel = v; desenhar();
    salvarComida({ disponivel: v }, id)
      .then(function () { aviso(v ? '“' + c.nome + '” voltou ao cardápio' : '“' + c.nome + '” saiu do cardápio'); })
      .catch(function (er) { c.disponivel = !v; desenhar(); tratarErro(er); });
  });
  $('#lista').addEventListener('click', function (e) {
    var b = e.target.closest('[data-editar],[data-apagar]'); if (!b) return;
    if (b.dataset.editar) abrirForm(acha(b.dataset.editar));
    else { apagarId = b.dataset.apagar; $('#conf-txt').textContent = '“' + acha(apagarId).nome + '” vai sair do painel para sempre.'; abrir('#confirma'); }
  });
  document.querySelectorAll('[data-filtro]').forEach(function (b) {
    b.addEventListener('click', function () {
      filtro = b.dataset.filtro;
      document.querySelectorAll('[data-filtro]').forEach(function (x) { x.classList.toggle('ativo', x === b); });
      desenhar();
    });
  });
  $('#busca').addEventListener('input', desenhar);

  // ================= janelas =================
  var focoAntes = null;
  function abrir(sel) {
    focoAntes = document.activeElement;
    $('#fundo').hidden = false; $(sel).hidden = false; document.body.style.overflow = 'hidden';
  }
  function fecharTudo() {
    $('#fundo').hidden = true; $('#janela').hidden = true; $('#confirma').hidden = true; $('#jan-caixa').hidden = true; document.body.style.overflow = '';
    if (focoAntes && focoAntes.focus) focoAntes.focus();
  }
  document.querySelectorAll('[data-fechar]').forEach(function (b) { b.addEventListener('click', fecharTudo); });
  $('#fundo').addEventListener('click', fecharTudo);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharTudo(); });

  // apagar
  $('#conf-nao').addEventListener('click', fecharTudo);
  $('#conf-sim').addEventListener('click', function () {
    var c = acha(apagarId); if (!c) return fecharTudo();
    $('#conf-sim').disabled = true;
    apagarComida(c.id).then(function () {
      apagarFoto(c.foto_url);
      comidas = comidas.filter(function (x) { return x !== c; });
      fecharTudo(); desenhar(); aviso('Comida apagada');
    }).catch(tratarErro).then(function () { $('#conf-sim').disabled = false; });
  });

  // formulário
  var form = $('#form');
  function mostrarFoto(src) {
    $('#foto-prev').hidden = !src; $('#foto-vazia').hidden = !!src;
    if (src) $('#foto-prev').src = src;
    $('#foto-campo').classList.toggle('tem', !!src);
  }
  function abrirForm(c) {
    editando = c || null; fotoNova = null;
    form.reset();
    $('#jan-tit').textContent = c ? 'Editar comida' : 'Adicionar comida';
    form.nome.value = c ? c.nome : '';
    form.categoria.value = c ? c.categoria : '';
    form.preco.value = c && c.preco != null ? Number(c.preco).toFixed(2).replace('.', ',') : '';
    form.descricao.value = c && c.descricao ? c.descricao : '';
    form.disponivel.checked = c ? !!c.disponivel : true;
    mostrarFoto(c ? mini(c.foto_url) : '');
    var cats = categorias();
    $('#cats').innerHTML = cats.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    $('#chips').innerHTML = cats.map(function (x) { return '<button type="button" data-cat="' + esc(x) + '">' + esc(x) + '</button>'; }).join('');
    $('#erro-form').textContent = '';
    abrir('#janela');
    setTimeout(function () { (c ? form.nome : $('#foto-input')).focus(); }, 50);
  }
  $('#nova').addEventListener('click', function () { abrirForm(null); });
  $('#chips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]'); if (b) form.categoria.value = b.dataset.cat;
  });
  $('#foto-input').addEventListener('change', function () {
    var a = this.files && this.files[0]; if (!a) return;
    if (!/^image\//.test(a.type)) { aviso('Escolha uma foto.', true); return; }
    prepararFoto(a).then(function (b) { fotoNova = b; mostrarFoto(URL.createObjectURL(b)); })
      .catch(function () { aviso('Não consegui abrir essa foto. Tente outra.', true); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('#erro-form'), nome = form.nome.value.trim(), cat = form.categoria.value.trim();
    var pTxt = form.preco.value.trim().replace(/[^\d,.]/g, ''), preco = null;
    if (pTxt) {
      preco = Number(pTxt.indexOf(',') >= 0 ? pTxt.replace(/\./g, '').replace(',', '.') : pTxt);
      if (!isFinite(preco) || preco < 0) { err.textContent = 'Preço inválido. Ex.: 25,90'; form.preco.focus(); return; }
      preco = Math.round(preco * 100) / 100;
    }
    if (!nome) { err.textContent = 'Escreva o nome da comida.'; form.nome.focus(); return; }
    if (!cat) { err.textContent = 'Escolha ou escreva a categoria.'; form.categoria.focus(); return; }
    var chave = nome.toLowerCase().replace(/\s+/g, ' ');
    var repetida = comidas.some(function (c) { return c !== editando && c.nome.trim().toLowerCase().replace(/\s+/g, ' ') === chave; });
    if (repetida) { err.textContent = 'Essa comida já está na lista. Procure ela e use Editar.'; form.nome.focus(); return; }
    err.textContent = '';
    var btn = $('#salvar'); btn.disabled = true; btn.textContent = fotoNova ? 'Enviando foto…' : 'Salvando…';
    var velha = editando && editando.foto_url;
    (fotoNova ? enviarFoto(fotoNova) : Promise.resolve(editando ? editando.foto_url : null))
      .then(function (url) {
        btn.textContent = 'Salvando…';
        return salvarComida({
          nome: nome, categoria: cat, preco: preco,
          descricao: form.descricao.value.trim() || null,
          disponivel: form.disponivel.checked, foto_url: url || null
        }, editando && editando.id);
      })
      .then(function (salvo) {
        if (fotoNova && velha) apagarFoto(velha);
        if (editando) Object.assign(editando, salvo); else comidas.push(salvo);
        fecharTudo(); desenhar();
        aviso(editando ? 'Alterações salvas' : '“' + nome + '” foi adicionada' + (salvo.disponivel ? ' ao cardápio' : ' (indisponível)'));
      })
      .catch(function (x) {
        if (x && (x.status === 409 || /23505|duplicate/i.test(x.msg || ''))) {
          err.textContent = 'Essa comida já está na lista. Procure ela e use Editar.';
          form.nome.focus(); return;
        }
        err.textContent = 'Não deu para salvar. Confira a internet e tente de novo.'; tratarErro(x);
      })
      .then(function () { btn.disabled = false; btn.textContent = 'Salvar'; });
  });


  // ================= pedidos e cupom =================
  var pedidos = [], vistos = null, timerPed = null, abaAtual = 'cardapio';
  // ---- dia escolhido na aba Pedidos ----
  function inicioDia(d) { d = new Date(d); d.setHours(0, 0, 0, 0); return d; }
  function maisDias(d, n) { d = new Date(d); d.setDate(d.getDate() + n); return inicioDia(d); }
  function isoDia(d) { d = new Date(d); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function nomeDia(d) {
    var hoje = inicioDia(new Date()), t = inicioDia(d).getTime();
    var base = new Date(d).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
    if (t === hoje.getTime()) return 'Hoje, ' + base;
    if (t === maisDias(hoje, -1).getTime()) return 'Ontem, ' + base;
    return base.charAt(0).toUpperCase() + base.slice(1) + (new Date(d).getFullYear() !== hoje.getFullYear() ? ' de ' + new Date(d).getFullYear() : '');
  }
  var diaPed = inicioDia(new Date()), pedidosDia = null, buscandoDia = 0;
  function ehHoje(d) { return inicioDia(d).getTime() === inicioDia(new Date()).getTime(); }
  function listaDoDia() {
    if (ehHoje(diaPed)) { var a = diaPed.getTime(), b = maisDias(diaPed, 1).getTime(); return pedidos.filter(function (p) { var t = new Date(p.criado_em).getTime(); return t >= a && t < b; }); }
    return pedidosDia || [];
  }
  function irParaDiaPed(d) {
    d = inicioDia(d); if (d > inicioDia(new Date())) d = inicioDia(new Date());
    diaPed = d; pedidosDia = null; desenharPedidos();
    if (ehHoje(d)) return;
    var meu = ++buscandoDia, de = d.toISOString(), ate = maisDias(d, 1).toISOString();
    var pr = DEMO ? Promise.resolve(JSON.parse(localStorage.getItem('card_demo_pedidos') || '[]').filter(function (p) { return p.criado_em >= de && p.criado_em < ate; }))
      : api('/rest/v1/card_pedidos?select=*&criado_em=gte.' + encodeURIComponent(de) + '&criado_em=lt.' + encodeURIComponent(ate) + '&order=criado_em.desc&limit=1000');
    pr.then(function (l) { if (meu !== buscandoDia) return; pedidosDia = l || []; desenharPedidos(); }).catch(tratarErro);
  }
  $('#ped-nav').addEventListener('click', function (e) { var b = e.target.closest('[data-ped-dia]'); if (b) irParaDiaPed(maisDias(diaPed, +b.getAttribute('data-ped-dia'))); });
  $('#ped-dia').addEventListener('change', function (e) { if (e.target.value) { var p = e.target.value.split('-'); irParaDiaPed(new Date(+p[0], p[1] - 1, +p[2])); } });

  var COL = 32; // largura do cupom de 58 mm

  function ascii(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e\n]/g, '?'); }
  function quebrar(t, w) {
    var out = [], l = '';
    ascii(t).split(/\s+/).forEach(function (p) {
      while (p.length > w) { if (l) { out.push(l); l = ''; } out.push(p.slice(0, w)); p = p.slice(w); }
      if (!l) l = p; else if ((l + ' ' + p).length <= w) l += ' ' + p; else { out.push(l); l = p; }
    });
    if (l) out.push(l);
    return out;
  }
  function duas(esq, dir) {
    esq = ascii(esq); dir = ascii(dir);
    var sobra = COL - dir.length - 1;
    if (esq.length > sobra) { var q = quebrar(esq, sobra); var ult = q.pop(); return q.concat([ult + ' '.repeat(Math.max(1, COL - ult.length - dir.length)) + dir]); }
    return [esq + ' '.repeat(COL - esq.length - dir.length) + dir];
  }
  function textoCupom(p) {
    var d = new Date(p.criado_em), L = [];
    var dd = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    L.push(ascii(C.nome || 'Pedido').toUpperCase());
    L.push('Pedido #' + p.numero + '  ' + dd);
    L.push('-'.repeat(COL));
    (p.itens || []).forEach(function (i) {
      L = L.concat(duas(i.q + 'x ' + i.nome, i.preco != null ? reais(i.q * i.preco) : 'a combinar'));
    });
    L.push('-'.repeat(COL));
    if (p.taxa) L = L.concat(duas('Taxa de entrega', p.taxa));
    L = L.concat(duas('TOTAL', (p.total != null ? reais(p.total) : '') + (p.total_parcial ? ' +' : '')));
    if (p.total_parcial) L.push('(+ itens a combinar)');
    L.push('-'.repeat(COL));
    L = L.concat(quebrar('Cliente: ' + p.cliente, COL));
    L.push(p.tipo === 'Entrega' ? 'ENTREGA' : 'RETIRADA NO LOCAL');
    if (p.endereco) L = L.concat(quebrar(p.endereco, COL));
    L = L.concat(quebrar('Pagamento: ' + p.pagamento, COL));
    if (p.obs) L = L.concat(quebrar('Obs: ' + p.obs, COL));
    return L.join('\n');
  }
  function paraBase64(txt) {
    // ESC @ (iniciar) + texto + avanço de papel
    var b = '\x1b\x40' + txt + '\n\n\n\n';
    return btoa(b);
  }
  var ANDROID = /Android/i.test(navigator.userAgent);
  function imprimir(p) {
    var txt = textoCupom(p);
    if (navigator.bluetooth) {
      // Android/Chrome: imprime direto no Bluetooth, sem app extra
      var pronto = (BT.dev && BT.dev.gatt.connected && BT.ch) ? Promise.resolve() : escolherImpressora();
      pronto.then(function () { return escreverBT(txt); })
        .then(function () { marcarImpresso(p); aviso('Cupom enviado para a impressora'); })
        .catch(function (e) { BT.ch = null; aviso(e && e.name === 'NotFoundError' ? 'Nenhuma impressora escolhida' : 'Não consegui imprimir. Ligue a impressora e tente de novo.', true); });
      return;
    }
    if (IOS) { enviarImagem(p); return; }
    $('#cupom-print').textContent = txt;
    window.print();
    marcarImpresso(p);
  }
  var IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // iPhone: a imagem do cupom (58 mm) é feita ANTES do toque, porque o Safari só deixa abrir
  // a folha de compartilhar direto no toque (se a imagem for feita na hora, ele bloqueia)
  var imagens = {};
  function fazerImagem(p) {
    var L = textoCupom(p).split('\n'), cv = document.createElement('canvas'), g;
    cv.width = 384; cv.height = L.length * 26 + 40; g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#000'; g.font = '20px "Courier New", monospace'; g.textBaseline = 'top';
    L.forEach(function (l, i) { g.fillText(l, 0, 20 + i * 26); });
    cv.toBlob(function (blob) {
      if (blob) imagens[p.id] = { file: new File([blob], 'pedido-' + p.numero + '.png', { type: 'image/png' }), url: URL.createObjectURL(blob) };
    }, 'image/png');
  }
  function prepararImagens() { if (IOS) pedidos.slice(0, 40).forEach(function (p) { if (!imagens[p.id]) fazerImagem(p); }); }
  function verImagem(p) {
    var im = imagens[p.id]; if (!im) return aviso('Aguarde um instante e toque de novo', true);
    var f = $('#ver-cupom'); f.hidden = false;
    f.querySelector('img').src = im.url;
    marcarImpresso(p);
  }
  function enviarImagem(p) {
    var im = imagens[p.id];
    if (!im) { fazerImagem(p); return aviso('Preparando o cupom… toque em Imprimir de novo', true); }
    if (navigator.canShare && navigator.canShare({ files: [im.file] })) {
      navigator.share({ files: [im.file] }).then(function () { marcarImpresso(p); })
        .catch(function (e) { if (e && e.name !== 'AbortError') verImagem(p); });
    } else verImagem(p);
  }
  function marcarImpresso(p) {
    p.impresso = true;
    if (DEMO) { try { var l = JSON.parse(localStorage.getItem('card_demo_pedidos') || '[]'); l.forEach(function (x) { if (x.id === p.id) x.impresso = true; }); localStorage.setItem('card_demo_pedidos', JSON.stringify(l)); } catch (e) {} }
    else api('/rest/v1/card_pedidos?id=eq.' + encodeURIComponent(p.id), { method: 'PATCH', json: { impresso: true } }).catch(function () {});
    desenharPedidos();
  }

  // ---- impressão automática por Bluetooth (Chrome no Android) ----
  var BT = { dev: null, ch: null, ligada: false, fila: [], ocupado: false, wake: null };
  var SERVICOS = ['000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb', '0000ffe0-0000-1000-8000-00805f9b34fb',
    '0000fee7-0000-1000-8000-00805f9b34fb', '0000fff0-0000-1000-8000-00805f9b34fb', '0000ff12-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455'];
  function estadoAuto(txt, cls) { var e = $('#auto-estado'); e.textContent = txt; e.className = 'auto-estado' + (cls ? ' ' + cls : ''); }
  function acharCaracteristica(server) {
    return server.getPrimaryServices().then(function (ss) {
      var achado = null;
      return ss.reduce(function (cadeia, s) {
        return cadeia.then(function () {
          if (achado) return;
          return s.getCharacteristics().then(function (cs) {
            cs.forEach(function (c) { if (!achado && (c.properties.write || c.properties.writeWithoutResponse)) achado = c; });
          }).catch(function () {});
        });
      }, Promise.resolve()).then(function () { if (!achado) throw new Error('sem caracteristica'); return achado; });
    });
  }
  function conectarBT() {
    return BT.dev.gatt.connect().then(acharCaracteristica).then(function (c) { BT.ch = c; });
  }
  function escreverBT(txt) {
    var bytes;
    bytes = new Uint8Array([0x1b, 0x40].concat(Array.prototype.slice.call(new TextEncoder().encode(ascii(txt) + '\n\n\n\n'))));
    var i = 0, ch = BT.ch, sem = ch.properties.writeWithoutResponse;
    function prox() {
      if (i >= bytes.length) return Promise.resolve();
      var pedaco = bytes.slice(i, i + 100); i += 100;
      var w = (sem && ch.writeValueWithoutResponse) ? ch.writeValueWithoutResponse(pedaco) : ch.writeValue(pedaco);
      return w.then(function () { return new Promise(function (r) { setTimeout(r, 30); }); }).then(prox);
    }
    return prox();
  }
  function rodarFila() {
    if (BT.ocupado || !BT.fila.length) return;
    BT.ocupado = true;
    var p = BT.fila[0];
    var pronto = (BT.dev.gatt.connected && BT.ch) ? Promise.resolve() : conectarBT();
    pronto.then(function () { return escreverBT(textoCupom(p)); })
      .then(function () { BT.ultimoOk = true; BT.fila.shift(); marcarImpresso(p); estadoAuto('Ligada. Último cupom: pedido #' + p.numero, 'ok'); })
      .catch(function () { BT.ultimoOk = false; BT.ch = null; estadoAuto('Não consegui imprimir o pedido #' + p.numero + '. Veja se a impressora está ligada e perto. Vou tentar de novo.', 'ruim'); })
      .then(function (ok) { BT.ocupado = false; if (BT.fila.length) setTimeout(rodarFila, BT.ultimoOk ? 700 : 4000); });
  }
  function escolherImpressora() {
    return navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICOS })
      .then(function (d) { BT.dev = d; d.addEventListener('gattserverdisconnected', function () { BT.ch = null; }); return conectarBT(); });
  }
  function ligarAuto() {
    if (!navigator.bluetooth) return;
    estadoAuto('Procurando… escolha a sua impressora na lista.', '');
    escolherImpressora()
      .then(function () {
        BT.ligada = true; $('#btn-auto').textContent = '🖨 Impressão automática LIGADA';
        estadoAuto('Ligada. Deixe esta tela aberta e o celular com a tela acesa. Cada pedido novo imprime sozinho.', 'ok');
        if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { BT.wake = w; }).catch(function () {});
        // cupom de teste curto
        return escreverBT('IMPRESSAO AUTOMATICA\nLIGADA\n' + ascii(C.nome || ''));
      })
      .catch(function (e) {
        BT.ligada = false;
        estadoAuto(e && e.name === 'NotFoundError' ? 'Nenhuma impressora escolhida.' : 'Não deu para conectar. Ligue a impressora, deixe o Bluetooth do celular ligado e tente de novo.', 'ruim');
      });
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && BT.ligada && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { BT.wake = w; }).catch(function () {});
  });
  (function () {
    var b = $('#btn-auto');
    if (!navigator.bluetooth) {
      b.hidden = true;
      estadoAuto(ANDROID ? 'Impressão automática precisa do navegador Chrome. Abra o painel no Chrome.' : (IOS ? 'No iPhone, abra este painel no app grátis Bluefy (App Store) para imprimir direto e ligar a impressão automática.' : 'Impressão automática precisa do Chrome no Android ou do app Bluefy no iPhone.'), '');
      return;
    }
    b.addEventListener('click', ligarAuto);
  })();

  function desenharPedidos() {
    prepararImagens();
    var novos = pedidos.filter(function (p) { return !p.impresso; }).length;
    var selo = $('#selo-pedidos'); selo.hidden = !novos; selo.textContent = novos;
    document.title = (novos ? '(' + novos + ') ' : '') + 'Painel do cardápio';
    $('#dica-ped').textContent = navigator.bluetooth
      ? 'Toque em Imprimir: o cupom sai direto na impressora Bluetooth, sem app extra (na primeira vez você escolhe a impressora).'
      : (IOS ? 'No iPhone, para o cupom sair direto na impressora, abra este painel no app grátis Bluefy (App Store). No Safari, Imprimir abre a imagem do cupom para compartilhar.'
        : 'Toque em Imprimir: abre a impressão do aparelho (precisa de impressora ligada ao computador).');
    $('#ped-dia-txt').textContent = nomeDia(diaPed);
    $('#ped-dia').value = isoDia(diaPed); $('#ped-dia').max = isoDia(new Date());
    $('#ped-nav').querySelector('[data-ped-dia="1"]').disabled = ehHoje(diaPed);
    var lista = listaDoDia().slice().sort(function (a, b) { return new Date(a.criado_em) - new Date(b.criado_em) || a.numero - b.numero; });
    if (!ehHoje(diaPed) && pedidosDia === null) { $('#ped-resumo').innerHTML = ''; $('#lista-pedidos').innerHTML = '<p class="vazio">Carregando os pedidos do dia…</p>'; return; }
    var soma = lista.reduce(function (t, p) { return t + (Number(p.total) || 0) + (Number(String(p.taxa || '').replace(',', '.').replace(/[^\d.]/g, '')) || 0); }, 0);
    var ent = lista.filter(function (p) { return /entrega/i.test(p.tipo); }).length;
    $('#ped-resumo').innerHTML = lista.length ? '<span><b>' + lista.length + '</b> ' + (lista.length === 1 ? 'pedido' : 'pedidos') + '</span><span><b>' + reais(soma) + '</b> em pedidos</span><span><b>' + ent + '</b> entrega · <b>' + (lista.length - ent) + '</b> retirada</span>' : '';
    if (!lista.length) { $('#lista-pedidos').innerHTML = '<p class="vazio">' + (ehHoje(diaPed) ? 'Ainda não chegou nenhum pedido hoje.' : 'Nenhum pedido neste dia.') + '</p>'; return; }
    $('#lista-pedidos').innerHTML = lista.map(function (p, n) {
      var d = new Date(p.criado_em), hora = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      return '<article class="pedido' + (p.impresso ? '' : ' novo') + '"><div class="pedido-topo"><b><span class="ordem">' + (n + 1) + 'º</span>Pedido #' + esc(p.numero) + '</b><small>chegou às ' + hora + '</small></div>' +
        '<ul>' + (p.itens || []).map(function (i) { return '<li>' + esc(i.q) + 'x ' + esc(i.nome) + '</li>'; }).join('') + '</ul>' +
        '<p class="tot">Total: ' + (p.total != null ? reais(p.total) : '') + (p.total_parcial ? ' + itens a combinar' : '') + '</p>' +
        '<p><b>' + esc(p.cliente) + '</b> · ' + esc(p.tipo) + '</p>' + (p.endereco ? '<p>' + esc(p.endereco) + '</p>' : '') +
        '<p>Pagamento: ' + esc(p.pagamento) + '</p>' + (p.obs ? '<p>Obs.: ' + esc(p.obs) + '</p>' : '') +
        '<div class="pedido-acoes"><button type="button" class="btn-pri" data-imprimir="' + esc(p.id) + '">🖨 ' + (p.impresso ? 'Imprimir de novo' : 'Imprimir') + '</button>' +
        '<button type="button" class="btn-sec" data-lancar="' + esc(p.id) + '">' + (window.CAIXA && window.CAIXA.lancado(p.id) ? '✓ No caixa' : '+ Caixa') + '</button>' +
        (p.impresso ? '<span class="tag-imp">✓ impresso</span>' : '') + '</div></article>';
    }).join('');
  }
  function bipe() {
    try {
      var A = window.AudioContext || window.webkitAudioContext, c = new A(), o = c.createOscillator(), g = c.createGain();
      o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); setTimeout(function () { o.stop(); c.close(); }, 350);
    } catch (e) {}
  }
  function carregarPedidos() {
    var p = DEMO ? Promise.resolve(JSON.parse(localStorage.getItem('card_demo_pedidos') || '[]'))
      : api('/rest/v1/card_pedidos?select=*&order=criado_em.desc&limit=500');
    return p.then(function (l) {
      pedidos = l || [];
      var ids = pedidos.map(function (x) { return x.id; });
      if (vistos && ids.some(function (i) { return vistos.indexOf(i) < 0; })) { bipe(); aviso('Chegou um pedido novo!'); }
      if (vistos && BT.ligada) {
        pedidos.filter(function (x) { return vistos.indexOf(x.id) < 0 && !x.impresso; }).reverse().forEach(function (x) {
          if (!BT.fila.some(function (f) { return f.id === x.id; })) BT.fila.push(x);
        });
      }
      rodarFila();
      vistos = ids; desenharPedidos();
    }).catch(tratarErro);
  }
  function irParaAba(a) {
    abaAtual = a;
    document.querySelectorAll('[data-aba]').forEach(function (b) { b.classList.toggle('ativo', b.getAttribute('data-aba') === a); });
    ['pedidos', 'caixa', 'cardapio'].forEach(function (x) { $('#aba-' + x).hidden = x !== a; });
    $('#cab-sub').textContent = { pedidos: 'Pedidos do site', caixa: 'Caixa do dia', cardapio: 'Pratos do cardápio' }[a];
    window.scrollTo(0, 0);
    if (a === 'pedidos') carregarPedidos();
    if (a === 'caixa' && window.CAIXA) window.CAIXA.carregar();
    try { localStorage.setItem('card_aba', a); } catch (e) {}
  }
  document.querySelector('.menu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-aba]'); if (b) irParaAba(b.getAttribute('data-aba'));
  });
  $('#lista-pedidos').addEventListener('click', function (e) {
    var b = e.target.closest('[data-imprimir]'); if (!b) return;
    var p = pedidos.find(function (x) { return String(x.id) === b.getAttribute('data-imprimir'); });
    if (p) imprimir(p);
  });
  document.addEventListener('click', function (e) { if (e.target.closest('[data-fechar-cupom]')) $('#ver-cupom').hidden = true; });
  function iniciarPedidos() {
    if (timerPed) return;
    carregarPedidos();
    timerPed = setInterval(function () { if (!document.hidden) carregarPedidos(); }, 8000);
  }

  window.PAINEL = {
    api: api, aviso: aviso, esc: esc, reais: reais, demo: DEMO, tratarErro: tratarErro,
    abrir: abrir, fechar: fecharTudo, pedidos: function () { return pedidos; }, redesenharPedidos: function () { desenharPedidos(); }
  };

  // ================= início =================
  if (DEMO) { mostrarPainel(); return; }
  try { sessao = JSON.parse(localStorage.getItem('card_sessao') || 'null'); } catch (e) {}
  if (sessao) {
    api('/rest/v1/card_admins?select=user_id')
      .then(function (l) { if (l && l.length) mostrarPainel(); else { guardar(null); mostrarLogin(); } })
      .catch(function () { mostrarLogin(); });
  } else mostrarLogin();
})();
