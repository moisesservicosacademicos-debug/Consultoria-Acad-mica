const VERSION='manage-app-user-secure-proxy-v3'
const TARGET='consultoria-academica-control-v480'
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')??''
const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, x-consultoria-contract, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Content-Type':'application/json; charset=utf-8',
  'X-Consultoria-Version':VERSION,
}
Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(req.method!=='POST')return new Response(JSON.stringify({ok:false,message:'Método não permitido.'}),{status:405,headers:cors})
  if(!SUPABASE_URL)return new Response(JSON.stringify({ok:false,message:'Configuração indisponível.'}),{status:500,headers:cors})
  const headers:Record<string,string>={'Content-Type':'application/json'}
  for(const h of ['authorization','apikey','x-client-info','x-consultoria-contract']){const v=req.headers.get(h);if(v)headers[h]=v}
  const raw=await req.text()
  const res=await fetch(`${SUPABASE_URL}/functions/v1/${TARGET}`,{method:'POST',headers,body:raw||'{}'})
  return new Response(await res.text(),{status:res.status,headers:{...cors,'Content-Type':res.headers.get('content-type')||'application/json; charset=utf-8'}})
})
