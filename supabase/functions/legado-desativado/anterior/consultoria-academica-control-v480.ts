import { createClient } from 'npm:@supabase/supabase-js@2.95.0'
import postgres from 'npm:postgres@3.4.7'

const VERSION='v480-security-compat'
const FUNCTION_NAME='consultoria-academica-control-v480'
const TARGET_FUNCTION='consultoria-academica-control-v490'
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')??''
const DB_URL=Deno.env.get('SUPABASE_DB_URL')??''
const ADMIN_KEY=Deno.env.get('SUPABASE_SECRET_KEY')??Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
const authAdmin=createClient(SUPABASE_URL,ADMIN_KEY,{auth:{autoRefreshToken:false,persistSession:false}})
const sql=postgres(DB_URL,{prepare:false,max:2,idle_timeout:20,connect_timeout:10})
const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, x-consultoria-contract, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Content-Type':'application/json; charset=utf-8',
  'X-Consultoria-Version':VERSION,
  'X-Consultoria-Service':FUNCTION_NAME,
}
const text=(v:unknown)=>String(v??'').trim()
const email=(v:unknown)=>text(v).toLowerCase()
const bool=(v:unknown,f=false)=>typeof v==='boolean'?v:['1','true','sim','yes','permitido','on'].includes(text(v).toLowerCase())?true:['0','false','não','nao','no','bloqueado','off'].includes(text(v).toLowerCase())?false:f
const WORKSPACE_ACTIONS=new Set(['workspace_pull','workspace_read','workspace_mutate','workspace_push','workspace_write','workspace_clear','clear_workspace','clear_all_data','catalog_upsert','catalog_delete','workspace_repair_payments'])

function reply(data:Record<string,unknown>,status=200){return new Response(JSON.stringify({ok:status>=200&&status<300,version:VERSION,service:FUNCTION_NAME,...data}),{status,headers:cors})}
function decodeBase64Url(value:string){const normalized=value.replace(/-/g,'+').replace(/_/g,'/');const padded=normalized+'='.repeat((4-normalized.length%4)%4);const binary=atob(padded);return new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))}
function verifiedClaims(token:string){try{const parts=token.split('.');if(parts.length!==3)throw new Error('Formato inválido');const claims=JSON.parse(decodeBase64Url(parts[1]));const id=text(claims.sub);if(!id)throw new Error('Token sem usuário');if(claims.exp&&Number(claims.exp)*1000<=Date.now())throw new Error('Token expirado');return {id}}catch{throw Object.assign(new Error('Sessão inválida ou expirada.'),{status:401})}}
async function resolveActor(token:string){const claims=verifiedClaims(token);const rows=await sql`select u.id::text id,lower(u.email) email,coalesce(u.raw_app_meta_data,'{}'::jsonb) app_metadata,coalesce(u.raw_user_meta_data,'{}'::jsonb) user_metadata,u.created_at,u.updated_at,u.last_sign_in_at,u.banned_until,exists(select 1 from public.app_admins a where a.active=true and a.user_id=u.id and lower(a.email)=lower(u.email)) db_admin from auth.users u where u.id=${claims.id}::uuid and u.deleted_at is null limit 1`;const actor=rows[0];if(!actor)throw Object.assign(new Error('Sessão inválida ou expirada.'),{status:401});if(actor.banned_until&&new Date(actor.banned_until).getTime()>Date.now())throw Object.assign(new Error('Esta conta está inativa.'),{status:403});return {actor,principal:Boolean(actor.db_admin)}}
function normalizedUser(user:any,principal=false){const um=user?.user_metadata??{},am=user?.app_metadata??{},mail=email(user?.email);return {id:text(user?.id),email:mail,full_name:text(um.full_name||um.name||mail.split('@')[0]||'Usuário'),username:text(um.username||mail),role:principal?'admin':'secondary',can_edit_own:principal?true:bool(am.can_edit_own,false),can_delete_own:principal?true:bool(am.can_delete_own,false),status:text(am.status||'Ativo'),created_at:user?.created_at??null,updated_at:user?.updated_at??null,last_sign_in_at:user?.last_sign_in_at??null}}
async function listAllUsers(){const all:any[]=[];for(let page=1;page<=100;page++){const {data,error}=await authAdmin.auth.admin.listUsers({page,perPage:1000});if(error)throw error;const users=data?.users??[];all.push(...users);if(users.length<1000)break}return all}
async function secondaryUsers(actor:any){const admins=await sql`select user_id::text id,lower(email) email from public.app_admins where active=true`;const ids=new Set(admins.map((r:any)=>text(r.id))),emails=new Set(admins.map((r:any)=>email(r.email)));return (await listAllUsers()).filter((u:any)=>u.id!==actor.id&&!ids.has(text(u.id))&&!emails.has(email(u.email))).map((u:any)=>normalizedUser(u,false))}
async function findTarget(userId:any,targetEmail:any){const id=text(userId);if(id){const {data,error}=await authAdmin.auth.admin.getUserById(id);if(!error&&data?.user)return data.user}const expected=email(targetEmail);if(!expected)return null;return (await listAllUsers()).find((u:any)=>email(u.email)===expected)??null}
async function targetIsAdmin(user:any){if(!user)return false;const rows=await sql`select 1 from public.app_admins where active=true and user_id=${user.id}::uuid and lower(email)=${email(user.email)} limit 1`;return rows.length>0}
function metadata(user:any,p:any){const um=user?.user_metadata??{},am=user?.app_metadata??{},target=email(p.new_email||p.email||user?.email),canEdit=bool(p.can_edit_own,bool(am.can_edit_own,false)),canDelete=bool(p.can_delete_own,bool(am.can_delete_own,false)),status=text(p.status||am.status||'Ativo');const {role:_r,can_edit_own:_e,can_delete_own:_d,status:_s,...safeUm}=um;return {user_metadata:{...safeUm,full_name:text(p.name||p.full_name||um.full_name||target.split('@')[0]),username:text(p.username||um.username||target)},app_metadata:{...am,role:'secondary',can_edit_own:canEdit,can_delete_own:canDelete,status}}}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(req.method!=='POST')return reply({message:'Método não permitido.'},405)
  try{
    if(!SUPABASE_URL||!ADMIN_KEY||!DB_URL)return reply({message:'Configuração administrativa indisponível.'},500)
    const token=(req.headers.get('Authorization')??'').replace(/^Bearer\s+/i,'').trim();if(!token)return reply({message:'Sessão não autenticada.'},401)
    const body=await req.json().catch(()=>({}));const nested=body?.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?body.payload:{};const payload={...body,...nested};const action=text(body?.action||nested?.action).toLowerCase()
    const {actor,principal}=await resolveActor(token);const actorView=normalizedUser(actor,principal)
    if(['health','session_info','me'].includes(action))return reply({actor:actorView,admin:principal,target:TARGET_FUNCTION},200)
    if(WORKSPACE_ACTIONS.has(action))return reply({message:'Endpoint legado desativado para operações de workspace. Use a versão atual do aplicativo.',actor:actorView,admin:principal},410)
    if(!principal)return reply({message:'Apenas o usuário principal pode gerenciar contas.',actor:actorView,admin:false},403)
    if(['users_list','bootstrap','list','list_users'].includes(action))return reply({actor:actorView,admin:true,users:await secondaryUsers(actor)},200)
    if(action==='create'){
      const targetEmail=email(payload.email),password=String(payload.password??'');if(!targetEmail.includes('@'))return reply({message:'E-mail inválido.'},400);if(password.length<8)return reply({message:'A senha precisa ter pelo menos 8 caracteres.'},400)
      let target=await findTarget('',targetEmail);if(target&&await targetIsAdmin(target))return reply({message:'Não é permitido alterar uma conta administrativa por esta rota.'},403)
      const meta=metadata(target,payload)
      if(!target){const {data,error}=await authAdmin.auth.admin.createUser({email:targetEmail,password,email_confirm:true,user_metadata:meta.user_metadata,app_metadata:meta.app_metadata});if(error)throw error;target=data?.user??null}
      if(!target)throw new Error('O Supabase não devolveu o usuário criado.')
      const {error}=await authAdmin.auth.admin.updateUserById(target.id,{email:targetEmail,password,email_confirm:true,user_metadata:meta.user_metadata,app_metadata:meta.app_metadata,ban_duration:'none'});if(error)throw error
      return reply({actor:actorView,admin:true,users:await secondaryUsers(actor)},200)
    }
    const target=await findTarget(payload.user_id,payload.email)
    if(action==='delete'){
      if(target&&(target.id===actor.id||await targetIsAdmin(target)))return reply({message:'O usuário principal não pode ser excluído.'},403)
      if(target){const {error}=await authAdmin.auth.admin.deleteUser(target.id,false);if(error)throw error}
      return reply({actor:actorView,admin:true,deleted_user_id:target?.id??null,already_deleted:!target,users:await secondaryUsers(actor)},200)
    }
    if(!target)return reply({message:'Usuário secundário não encontrado.'},404)
    if(target.id===actor.id||await targetIsAdmin(target))return reply({message:'Operação não permitida para o usuário principal.'},403)
    if(action==='set_permissions'){
      const meta=metadata(target,payload);const {error}=await authAdmin.auth.admin.updateUserById(target.id,{user_metadata:meta.user_metadata,app_metadata:meta.app_metadata});if(error)throw error
    }else if(action==='set_status'){
      const active=text(payload.status||'Ativo').toLowerCase()==='ativo',meta=metadata(target,{...payload,status:active?'Ativo':'Inativo'});const {error}=await authAdmin.auth.admin.updateUserById(target.id,{user_metadata:meta.user_metadata,app_metadata:meta.app_metadata,ban_duration:active?'none':'876000h'});if(error)throw error
    }else if(action==='reset_password'){
      const password=String(payload.password??'');if(password.length<8)return reply({message:'A senha precisa ter pelo menos 8 caracteres.'},400);const {error}=await authAdmin.auth.admin.updateUserById(target.id,{password});if(error)throw error
    }else if(action==='update'){
      const nextEmail=email(payload.new_email||payload.email||target.email);if(!nextEmail.includes('@'))return reply({message:'E-mail inválido.'},400);const meta=metadata(target,{...payload,new_email:nextEmail});const {error}=await authAdmin.auth.admin.updateUserById(target.id,{email:nextEmail,email_confirm:true,user_metadata:meta.user_metadata,app_metadata:meta.app_metadata});if(error)throw error
    }else return reply({message:'Ação não reconhecida.'},400)
    return reply({actor:actorView,admin:true,users:await secondaryUsers(actor)},200)
  }catch(error){console.error(FUNCTION_NAME,error);return reply({message:error instanceof Error?error.message:String(error)},Number((error as any)?.status||500))}
})
