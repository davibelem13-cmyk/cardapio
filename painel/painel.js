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
  function mostrarPainel() { $('#tela-login').hidden = true; $('#tela-painel').hidden = false; carregar(); }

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
    $('#fundo').hidden = true; $('#janela').hidden = true; $('#confirma').hidden = true; document.body.style.overflow = '';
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

  // ================= início =================
  if (DEMO) { mostrarPainel(); return; }
  try { sessao = JSON.parse(localStorage.getItem('card_sessao') || 'null'); } catch (e) {}
  if (sessao) {
    api('/rest/v1/card_admins?select=user_id')
      .then(function (l) { if (l && l.length) mostrarPainel(); else { guardar(null); mostrarLogin(); } })
      .catch(function () { mostrarLogin(); });
  } else mostrarLogin();
})();
