// Cobrança Pix pelo Mercado Pago (API Orders) para o cardápio.
// Ações (POST JSON):
//   { acao: "criar",  pedido: {...} }      -> cria a cobrança e devolve o QR code
//   { acao: "status", id, token }          -> diz se já foi pago (e grava o pedido quando pagar)
//   aviso do Mercado Pago (webhook)        -> POST com ?aviso=1, confere a order e grava se pagou
// Segredos (Supabase > Edge Functions > Secrets):
//   MP_ACCESS_TOKEN  token do Mercado Pago da dona (de teste ou de produção)
//   MP_TESTE=1       só enquanto testa com token de teste (aprova o Pix sozinho)
//   MP_PAYER_EMAIL   opcional: e-mail usado como pagador
const TAXA_ENTREGA = 0; // igual ao config.js (taxaEntrega); sem taxa por enquanto (era 2.0)
const ORIGENS = [/^https:\/\/cardapio-sabordacasa\.vercel\.app$/, /^https:\/\/cardapio-sabor-da-casa[a-z0-9-]*\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];

const SB_URL = Deno.env.get("SUPABASE_URL")!;
function chaveServico(): string {
  try {
    const m = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (m && m.default) return m.default;
  } catch (_) { /* usa a de baixo */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const SB_KEY = chaveServico();
const MP = "https://api.mercadopago.com";

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  const ok = ORIGENS.some((r) => r.test(o));
  return {
    "Access-Control-Allow-Origin": ok ? o : "https://cardapio-sabordacasa.vercel.app",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}
function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
}

async function db(path: string, init: RequestInit & { json?: unknown; prefer?: string } = {}) {
  const h: Record<string, string> = { apikey: SB_KEY, "Content-Type": "application/json" };
  if (!SB_KEY.startsWith("sb_secret_")) h.Authorization = "Bearer " + SB_KEY;
  if (init.prefer) h.Prefer = init.prefer;
  const r = await fetch(SB_URL + path, { method: init.method || "GET", headers: h, body: init.json !== undefined ? JSON.stringify(init.json) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error("db " + r.status + " " + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}

async function mp(path: string, init: { method?: string; body?: unknown; idem?: string } = {}) {
  const token = Deno.env.get("MP_ACCESS_TOKEN");
  if (!token) throw new Error("sem_token");
  const h: Record<string, string> = { Authorization: "Bearer " + token, "Content-Type": "application/json", accept: "application/json" };
  if (init.idem) h["X-Idempotency-Key"] = init.idem;
  const r = await fetch(MP + path, { method: init.method || "GET", headers: h, body: init.body ? JSON.stringify(init.body) : undefined });
  const t = await r.text();
  let d: any = null; try { d = JSON.parse(t); } catch (_) { /* vazio */ }
  if (!r.ok) { console.error("mercado pago", r.status, t.slice(0, 500)); throw new Error("mp " + r.status); }
  return d;
}

const limpa = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const dinheiro = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

// ---------- criar ----------
// ---------- marmitas (igual ao config.js do site) ----------
const TAMANHOS = [{ nome: "Pequena", preco: 20 }, { nome: "Grande", preco: 25 }];
const CARNES_INCLUSAS = 2, CARNE_EXTRA = 5;
const CATS_CARNE = ["Carnes", "Aves e peixe"];
const semAcento = (t: string) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const ehFeijoada = (c: any) => semAcento(c.nome).includes("feijoada");
const ehCarne = (c: any) => CATS_CARNE.includes(c.categoria);
// 1 de cada por marmita: feijão, arroz, macarrão, complemento
function grupo(c: any): string | null {
  const n = semAcento(c.nome);
  if (c.categoria === "Feijões") return "feijao";
  if (c.categoria === "Arroz e massas") return n.includes("arroz") ? "arroz" : "massa";
  if (c.categoria === "Acompanhamentos") return "comp";
  return null;
}

async function criar(req: Request, p: any) {
  const marmitas = Array.isArray(p?.marmitas) ? p.marmitas : [];
  if (marmitas.length < 1 || marmitas.length > 20) return json(req, { erro: "itens" }, 400);
  const todos = new Set<string>();
  for (const m of marmitas) {
    const t = Number(m?.tam), itens = Array.isArray(m?.itens) ? m.itens : [];
    if (!(t in TAMANHOS) || itens.length < 1 || itens.length > 15) return json(req, { erro: "item" }, 400);
    for (const id of itens) { if (!/^[0-9a-f-]{36}$/i.test(String(id))) return json(req, { erro: "item" }, 400); todos.add(String(id)); }
  }
  const cliente = limpa(p.cliente, 60), entrega = p.tipo === "Entrega", endereco = entrega ? limpa(p.endereco, 160) : "";
  if (!cliente) return json(req, { erro: "nome" }, 400);
  if (entrega && !endereco) return json(req, { erro: "endereco" }, 400);

  // preço vem das regras daqui, nunca do navegador
  const ids = [...todos];
  const comidas = await db("/rest/v1/card_comidas?select=id,nome,categoria&disponivel=eq.true&id=in.(" + ids.join(",") + ")");
  if (comidas.length !== ids.length) return json(req, { erro: "indisponivel" }, 409);
  const porId: Record<string, any> = {};
  comidas.forEach((c: any) => { porId[c.id] = c; });
  let pratos = 0;
  const linhas: any[] = [];
  for (const m of marmitas) {
    const tam = TAMANHOS[Number(m.tam)];
    const cs = [...new Set<string>(m.itens.map(String))].map((id) => porId[id]);
    const carnes = cs.filter(ehCarne).length;
    const ehLas = (c: any) => semAcento(c.nome).includes("lasanha");
    const esp = cs.filter((c) => ehFeijoada(c) || ehLas(c));
    // feijoada e lasanha só na marmita mais cara
    if (esp.length && Number(m.tam) !== TAMANHOS.length - 1) return json(req, { erro: "so_grande" }, 400);
    // feijoada e lasanha só vão com arroz e vinagrete (e não juntas)
    if (esp.length && (esp.length > 1 || cs.some((c) => !esp.includes(c) && grupo(c) !== "arroz" && !semAcento(c.nome).includes("vinagrete")))) return json(req, { erro: ehFeijoada(esp[0]) ? "feijoada_carne" : "lasanha" }, 400);
    const gs = cs.map(grupo).filter(Boolean);
    if (new Set(gs).size !== gs.length) return json(req, { erro: "limite" }, 400);
    const extras = Math.max(0, carnes - CARNES_INCLUSAS);
    const preco = tam.preco + extras * CARNE_EXTRA;
    pratos += preco;
    linhas.push({ q: 1, nome: "Marmita " + tam.nome + ": " + cs.map((c) => c.nome).join(", ") + (extras ? " (+" + extras + " carne extra)" : ""), preco });
  }
  const taxa = entrega ? TAXA_ENTREGA : 0;
  const valor = Math.round((pratos + taxa) * 100) / 100;
  if (valor <= 0) return json(req, { erro: "valor" }, 400);

  const recentes = await db("/rest/v1/card_pix?select=id&criado_em=gt." + encodeURIComponent(new Date(Date.now() - 60000).toISOString()));
  if (recentes.length >= 60) return json(req, { erro: "muitos" }, 429);

  const pedido = {
    cliente, tipo: entrega ? "Entrega" : "Retirada", endereco,
    pagamento: "Pix pago no site", obs: limpa(p.obs, 200),
    taxa: entrega && TAXA_ENTREGA ? "R$ " + dinheiro(TAXA_ENTREGA).replace(".", ",") : "",
    total: Math.round(pratos * 100) / 100, parcial: false, itens: linhas,
  };
  const [linha] = await db("/rest/v1/card_pix", { method: "POST", json: { valor, pedido }, prefer: "return=representation" });

  const teste = Deno.env.get("MP_TESTE") === "1";
  let order: any;
  try {
    order = await mp("/v1/orders", {
      method: "POST", idem: linha.id,
      body: {
        type: "online", ...(teste ? {} : { processing_mode: "automatic" }),
        external_reference: linha.id,
        total_amount: dinheiro(valor),
        transactions: { payments: [{ amount: dinheiro(valor), payment_method: { id: "pix", type: "bank_transfer" }, ...(teste ? {} : { expiration_time: "PT30M" }) }] },
        payer: { email: teste ? "test_payer@example.com" : (Deno.env.get("MP_PAYER_EMAIL") || ("pedido-" + linha.id.slice(0, 8) + "@example.com")), first_name: teste ? "APRO" : cliente.split(" ")[0].slice(0, 30) },
      },
    });
  } catch (e) {
    await db("/rest/v1/card_pix?id=eq." + linha.id, { method: "PATCH", json: { status: "falhou" } }).catch(() => {});
    const m = String((e as Error).message);
    return json(req, { erro: m === "sem_token" ? "sem_token" : "mercado_pago" }, 502);
  }
  const pag = order?.transactions?.payments?.[0] || {};
  const pm = pag.payment_method || {};
  await db("/rest/v1/card_pix?id=eq." + linha.id, { method: "PATCH", json: { status: "aguardando", mp_order_id: String(order.id), mp_status: order.status } });
  if (!pm.qr_code) return json(req, { erro: "sem_qr" }, 502);
  return json(req, {
    id: linha.id, token: linha.token, valor,
    qr_code: pm.qr_code, qr_code_base64: pm.qr_code_base64 || "", ticket_url: pm.ticket_url || "",
  });
}

// ---------- venda paga entra sozinha no caixa aberto (se houver) ----------
async function lancarNoCaixa(numero: number, linha: any) {
  const [cx] = await db("/rest/v1/card_caixas?select=id&fechado_em=is.null&limit=1");
  if (!cx) return;
  const [ped] = await db("/rest/v1/card_pedidos?select=id&numero=eq." + Number(numero));
  if (!ped) return;
  await db("/rest/v1/card_caixa_mov", { method: "POST", json: {
    caixa_id: cx.id, tipo: "entrada", forma: "Pix", categoria: null, pedido_id: ped.id,
    descricao: limpa("Pedido #" + numero + " · " + (linha.pedido?.cliente || "") + " (Pix no site)", 120), valor: Number(linha.valor),
  } });
}

// ---------- conferir no Mercado Pago e gravar o pedido quando pagar ----------
async function conferir(linha: any) {
  if (linha.status === "pago" || !linha.mp_order_id) return linha;
  const o = await mp("/v1/orders/" + encodeURIComponent(linha.mp_order_id));
  if (String(o?.external_reference) !== String(linha.id)) throw new Error("referencia");
  const pago = o.status === "processed" && (o.status_detail === "accredited" || o.status_detail === "partially_refunded");
  const valorOk = Math.abs(Number(o.total_amount) - Number(linha.valor)) < 0.005;
  if (pago && valorOk) {
    // só um "ganha" a troca aguardando -> pago, assim o pedido não entra duas vezes
    const ganhou = await db("/rest/v1/card_pix?id=eq." + linha.id + "&status=in.(aguardando,expirado)", {
      method: "PATCH", json: { status: "pago", pago_em: new Date().toISOString(), mp_status: o.status }, prefer: "return=representation",
    });
    if (ganhou.length) {
      const numero = await db("/rest/v1/rpc/card_criar_pedido", { method: "POST", json: { p: linha.pedido } });
      await db("/rest/v1/card_pix?id=eq." + linha.id, { method: "PATCH", json: { pedido_numero: numero } });
      await lancarNoCaixa(numero, linha).catch((e) => console.error("caixa", (e as Error).message));
      return { ...linha, status: "pago", pedido_numero: numero };
    }
    const [atual] = await db("/rest/v1/card_pix?select=*&id=eq." + linha.id);
    return atual;
  }
  const fim = ["canceled", "expired", "failed", "refunded"].includes(o.status);
  if (fim && linha.status === "aguardando") {
    await db("/rest/v1/card_pix?id=eq." + linha.id, { method: "PATCH", json: { status: o.status === "failed" ? "falhou" : "expirado", mp_status: o.status } });
    return { ...linha, status: o.status === "failed" ? "falhou" : "expirado" };
  }
  return linha;
}

async function status(req: Request, b: any) {
  const id = String(b?.id || ""), token = String(b?.token || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(token)) return json(req, { erro: "id" }, 400);
  const [linha] = await db("/rest/v1/card_pix?select=*&id=eq." + id + "&token=eq." + token);
  if (!linha) return json(req, { erro: "nao_achei" }, 404);
  let l = linha;
  try { l = await conferir(linha); } catch (e) { console.error("conferir", (e as Error).message); }
  return json(req, { status: l.status, numero: l.pedido_numero ?? null });
}

async function aviso(req: Request, url: URL) {
  let corpo: any = {};
  try { corpo = await req.json(); } catch (_) { /* aviso sem corpo */ }
  const orderId = String(corpo?.data?.id || url.searchParams.get("data.id") || url.searchParams.get("id") || "");
  if (/^[A-Za-z0-9_-]{1,64}$/.test(orderId)) {
    try {
      const [linha] = await db("/rest/v1/card_pix?select=*&mp_order_id=eq." + encodeURIComponent(orderId));
      if (linha) await conferir(linha);
    } catch (e) { console.error("aviso", (e as Error).message); }
  }
  return new Response("ok", { status: 200 });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { erro: "metodo" }, 405);
  const url = new URL(req.url);
  if (url.searchParams.has("aviso")) return aviso(req, url);
  let b: any;
  try { b = await req.json(); } catch (_) { return json(req, { erro: "json" }, 400); }
  try {
    if (b?.acao === "criar") return await criar(req, b.pedido);
    if (b?.acao === "status") return await status(req, b);
    return json(req, { erro: "acao" }, 400);
  } catch (e) {
    console.error("erro", (e as Error).message);
    return json(req, { erro: "servidor" }, 500);
  }
});
