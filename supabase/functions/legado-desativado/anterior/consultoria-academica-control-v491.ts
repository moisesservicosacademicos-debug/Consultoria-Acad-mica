import postgres from 'npm:postgres@3.4.7'

const VERSION='v491-server-first-head-poll'
const CLIENT_VERSION='v490'
const CONTRACT='consultoria-sync-v473'
const FUNCTION_NAME='consultoria-academica-control-v491'
const LEGACY_FUNCTION='consultoria-academica-control-v490'
const WORKSPACE_ID='nova_empresa_main'

const corsHeaders={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, x-consultoria-contract, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Max-Age':'86400',
  'Access-Control-Expose-Headers':'x-consultoria-version, x-consultoria-contract, x-consultoria-service, server-timing',
  'Content-Type':'application/json; charset=utf-8',
  'Connection':'keep-alive',
  'X-Consultoria-Version':VERSION,
  'X-Consultoria-Contract':CONTRACT,
  'X-Consultoria-Service':FUNCTION_NAME,
}

const SUPABASE_URL=Deno.env.get('SUPABASE_URL')??''
const DB_URL=Deno.env.get('SUPABASE_DB_URL')??''
const sql=postgres(DB_URL,{prepare:false,max:2,idle_timeout:20,connect_timeout:10})
const text=(v:unknown)=>String(v??'').trim()
const email=(v:unknown)=>text(v).toLowerCase()

function reply(data:Record<string,unknown>,status=200,startedAt=performance.now()){
  const duration=Math.max(0,performance.now()-startedAt).toFixed(1)
  return new Response(JSON.stringify({
    ok:status>=200&&status<300,
    version:VERSION,
    client_version:CLIENT_VERSION,
    contract:CONTRACT,
    service:FUNCTION_NAME,
    protocol:15,
    ...data,
  }),{status,headers:{...corsHeaders,'Server-Timing':`app;dur=${duration}`}})
}

function decodeBase64Url(value:string){
  const normalized=value.replace(/-/g,'+').replace(/_/g,'/')
  const padded=normalized+'='.repeat((4-normalized.length%4)%4)
  const binary=atob(padded)
  return new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))
}

function verifiedClaims(token:string){
  try{
    const parts=token.split('.')
    if(parts.length!==3)throw new Error('Formato inválido')
    const claims=JSON.parse(decodeBase64Url(parts[1]))
    const id=text(claims.sub)
    if(!id)throw new Error('Token sem usuário')
    if(claims.exp&&Number(claims.exp)*1000<=Date.now())throw new Error('Token expirado')
    return {id}
  }catch{
    throw Object.assign(new Error('Sessão inválida ou expirada.'),{status:401})
  }
}

async function resolveActor(token:string){
  const claims=verifiedClaims(token)
  const rows=await sql`
    select
      u.id::text id,
      lower(u.email) email,
      coalesce(u.raw_app_meta_data,'{}'::jsonb) app_metadata,
      coalesce(u.raw_user_meta_data,'{}'::jsonb) user_metadata,
      u.created_at,
      u.updated_at,
      u.last_sign_in_at,
      u.banned_until,
      exists(
        select 1
        from public.app_admins a
        where a.active=true
          and a.user_id=u.id
          and lower(a.email)=lower(u.email)
      ) db_admin
    from auth.users u
    where u.id=${claims.id}::uuid
      and u.deleted_at is null
    limit 1
  `
  const actor=rows[0]
  if(!actor)throw Object.assign(new Error('Sessão inválida ou expirada.'),{status:401})
  if(actor.banned_until&&new Date(actor.banned_until).getTime()>Date.now()){
    throw Object.assign(new Error('Esta conta está inativa.'),{status:403})
  }
  return {actor,principal:Boolean(actor.db_admin)}
}

function normalizedUser(user:any,principal=false){
  const um=user?.user_metadata??{},am=user?.app_metadata??{},mail=email(user?.email)
  return {
    id:text(user?.id),
    email:mail,
    full_name:text(um.full_name||um.name||mail.split('@')[0]||'Usuário'),
    username:text(um.username||mail),
    role:principal?'admin':'secondary',
    can_edit_own:principal?true:Boolean(am.can_edit_own),
    can_delete_own:principal?true:Boolean(am.can_delete_own),
    status:text(am.status||'Ativo'),
  }
}

async function workspaceHead(id:any=WORKSPACE_ID){
  const requested=text(id)||WORKSPACE_ID
  if(requested!==WORKSPACE_ID){
    throw Object.assign(new Error('Workspace não autorizado para este aplicativo.'),{status:403})
  }
  const rows=await sql`
    select
      id,
      updated_at,
      revision,
      content_hash,
      updated_by,
      updated_by_device,
      clear_generation,
      clear_token,
      cleared_at,
      last_mutation_id,
      last_mutation_hash
    from public.app_workspace
    where id=${requested}
    limit 1
  `
  return rows[0]??null
}

async function proxyLegacy(req:Request,body:any){
  const headers:Record<string,string>={'Content-Type':'application/json'}
  for(const h of ['authorization','apikey','x-client-info','x-consultoria-contract']){
    const v=req.headers.get(h)
    if(v)headers[h]=v
  }
  const res=await fetch(`${SUPABASE_URL}/functions/v1/${LEGACY_FUNCTION}`,{
    method:'POST',
    headers,
    body:JSON.stringify(body),
  })
  const payload=await res.text()
  return new Response(payload,{
    status:res.status,
    headers:{...corsHeaders,'Content-Type':res.headers.get('content-type')||'application/json; charset=utf-8'},
  })
}

Deno.serve(async(req)=>{
  const startedAt=performance.now()
  if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders})
  if(req.method!=='POST')return reply({message:'Método não permitido.'},405,startedAt)
  try{
    if(!SUPABASE_URL||!DB_URL)return reply({message:'Configuração administrativa indisponível.'},500,startedAt)
    const contract=text(req.headers.get('x-consultoria-contract'))
    if(contract&&contract!==CONTRACT)return reply({message:'Versão do aplicativo incompatível.'},409,startedAt)
    const body=await req.json().catch(()=>({}))
    const payload=body?.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?{...body,...body.payload}:body
    const action=text(body?.action||payload?.action).toLowerCase()
    if(action!=='workspace_head')return await proxyLegacy(req,body)

    const token=(req.headers.get('Authorization')??'').replace(/^Bearer\s+/i,'').trim()
    if(!token)return reply({message:'Sessão não autenticada.'},401,startedAt)
    const {actor,principal}=await resolveActor(token)
    if(!principal)return reply({message:'Acesso administrativo não autorizado.',actor:normalizedUser(actor,false),admin:false},403,startedAt)
    const head=await workspaceHead(payload.workspace_id)
    return reply({
      actor:normalizedUser(actor,true),
      admin:true,
      direct_db:true,
      workspace_id:WORKSPACE_ID,
      workspace_head:head,
      server_time:new Date().toISOString(),
    },200,startedAt)
  }catch(error){
    console.error(FUNCTION_NAME,error)
    return reply({message:error instanceof Error?error.message:String(error)},Number((error as any)?.status||500),startedAt)
  }
})
