// Portas antigas do sistema (consultoria-academica-control-v480/486/489/490/491 e manage-app-user), sem uso pelo app atual.
// Liam e gravavam a base conferindo só a senha, o que furaria o segundo fator. Passam a responder apenas "desativada".
// Reversão: o código anterior de cada uma está em supabase/functions/legado-desativado/anterior/.
Deno.serve(() => new Response(JSON.stringify({ ok: false, message: "Função desativada. Use a versão atual do sistema." }), {
  status: 410, headers: { "content-type": "application/json; charset=utf-8" },
}));
