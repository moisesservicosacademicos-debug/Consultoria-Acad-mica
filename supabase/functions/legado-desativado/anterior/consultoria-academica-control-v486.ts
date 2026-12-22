const TARGET='consultoria-academica-control-v490'
const WRITE=new Set(['workspace_mutate','workspace_push','workspace_write','workspace_clear','clear_workspace','clear_all_data','catalog_upsert','catalog_delete'])
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')??''
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, x-consultoria-contract, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json; charset=utf-8'}
const text=(v:unknown)=>String(v??'').trim()
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return new Response(JSON.stringify({ok:false,message:'Método não permitido.'}),{status:405,headers:cors})
 const raw=await req.text();let body:any={};try{body=raw?JSON.parse(raw):{}}catch{}
 const nested=body?.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?body.payload:{}
 const action=text(body?.action||nested?.action).toLowerCase()
 if(WRITE.has(action))return new Response(JSON.stringify({ok:false,version:'v490-read-only-bridge',message:'Esta versão antiga foi colocada em modo somente leitura. Atualize o Consultoria Acadêmica para a versão 490 para alterar dados.'}),{status:409,headers:cors})
 const headers:Record<string,string>={'Content-Type':'application/json'}
 for(const h of ['authorization','apikey','x-client-info','x-consultoria-contract']){const v=req.headers.get(h);if(v)headers[h]=v}
 const res=await fetch(`${SUPABASE_URL}/functions/v1/${TARGET}`,{method:'POST',headers,body:raw||'{}'})
 return new Response(await res.text(),{status:res.status,headers:{...cors,'Content-Type':res.headers.get('content-type')||'application/json; charset=utf-8'}})
})