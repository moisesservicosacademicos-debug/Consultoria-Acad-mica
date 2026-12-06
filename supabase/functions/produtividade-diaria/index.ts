// Produtividade Operacional: fotografia diária do índice (IPO) no histórico permanente.
// Chamada pelo pg_cron logo após a meia-noite (fuso operacional). Antes de calcular, sincroniza o registro
// de obrigações com a base; depois grava, para cada dia encerrado ainda sem fotografia, o resultado calculado
// pelo MESMO motor do sistema (js/produtividade-motor.js, lido do endereço publicado: uma única fonte de regras).
// Fotografias nunca são reescritas.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const MOTOR = "https://consultoria-acad-mica.vercel.app/js/produtividade-motor.js";
// deno-lint-ignore no-explicit-any
async function carregarMotor(): Promise<any> {
  const r = await fetch(MOTOR + "?t=" + Date.now(), { headers: { "Cache-Control": "no-cache" } });
  if (!r.ok) throw new Error("motor indisponível (" + r.status + ")");
  const codigo = await r.text();
  if (!/root\.IPO = API/.test(codigo)) throw new Error("motor com conteúdo inesperado");
  // deno-lint-ignore no-explicit-any
  const g: any = {};
  new Function("globalThis", "module", codigo)(g, undefined);
  if (!g.IPO || typeof g.IPO.fotografia !== "function") throw new Error("motor sem a função de fotografia");
  return g.IPO;
}

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

/* comparação em tempo constante; segredo vazio ou ausente nunca autoriza */
function mesmoSegredo(a: string | null, b: string | null | undefined) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "método não permitido" }, 405);
  // confere o segredo ANTES de qualquer trabalho pesado (sincronizar e ler o registro inteiro)
  const recebido = req.headers.get("x-cron-secret");
  if (!recebido) return json({ error: "não autorizado" }, 401);
  const { data: segredo, error: eS } = await admin.rpc("produtividade_cron_segredo");
  if (eS) return json({ error: "falha ao conferir a autorização" }, 500);
  if (!mesmoSegredo(recebido, segredo as string)) return json({ error: "não autorizado" }, 401);
  const { data: pacote, error } = await admin.rpc("produtividade_servico_dados");
  if (error || !pacote) return json({ error: "falha ao ler o registro", detalhe: error?.message }, 500);
  delete pacote.cron_secret;

  // deno-lint-ignore no-explicit-any
  let IPO: any;
  try { IPO = await carregarMotor(); } catch (e) { return json({ error: String((e as Error).message) }, 502); }
  const M = IPO.preparar(pacote);
  const ontem = IPO.datas.add(M.hoje, -1);
  const feitos = new Set((pacote.snapshots || []).map((s: { dia: string }) => String(s.dia).slice(0, 10)));
  const itens: unknown[] = [];
  let d = M.inicio && M.inicio < ontem ? M.inicio : ontem;
  let guarda = 0;
  while (d <= ontem && guarda++ < 5000) {
    if (!feitos.has(d)) {
      const f = IPO.fotografia(M, d);
      itens.push({ dia: f.dia, config_versao: f.config_versao, origem: d === ontem ? "diario" : "reconstituido", resultado: f.resultado });
    }
    d = IPO.datas.add(d, 1);
  }
  let gravados = 0;
  for (let i = 0; i < itens.length; i += 100) {
    const { data, error: e2 } = await admin.rpc("produtividade_gravar_snapshots", { p_itens: itens.slice(i, i + 100) });
    if (e2) return json({ error: "falha ao gravar", detalhe: e2.message, gravados }, 500);
    gravados += Number(data) || 0;
  }
  return json({ ok: true, hoje: M.hoje, motor: IPO.versao, gravados, pendentes_antes: itens.length });
});
