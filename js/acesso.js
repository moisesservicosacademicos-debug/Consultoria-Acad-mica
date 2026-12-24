/* Segundo fator do login.
   Senha certa → código do aplicativo autenticador → sistema.
   Primeiro cadastro e perda do celular usam o mesmo caminho: senha → código no e-mail oficial → QR Code novo → código do app.
   Aqui só fica a tela: quem decide se a sessão pode ler a base é o banco (private.is_app_admin). */
'use strict';
(function (CA) {
  var $ = CA.$, esc = CA.esc, sit = null, entrar = null, fator = null, etapa = '', enviadoEm = 0, relogio = null;
  var adiado = false; // "Configurar depois": só aparece enquanto o banco ainda não exige o segundo fator
  var api = function () { return CA.api && CA.api.acesso; };

  function nivel(ses) {
    try { return JSON.parse(atob(ses.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal || 'aal1'; } catch (e) { return 'aal1'; }
  }
  /* true = pode pedir a base. Falha de rede sobe para quem chamou (a tela de login já trata e tenta de novo). */
  async function liberado(ses) {
    if (!api()) return true;
    if (adiado) { adiado = false; return true; }
    sit = null;
    if (nivel(ses) === 'aal2' && lembrado(ses)) return true; // já conferido neste aparelho; se deixou de valer, o banco recusa
    try { sit = await api().rpc('acesso_situacao'); }
    catch (e) { if (e && e.code === 'PGRST202') return true; throw e; } // 2FA ainda não instalado (ou revertido) no banco
    if (sit.liberado) lembrar(ses);
    return !!sit.liberado;
  }
  function sid(ses) { try { return JSON.parse(atob(ses.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id || ''; } catch (e) { return ''; } }
  function lembrado(ses) { try { return !!sid(ses) && sessionStorage.getItem('ca2_mfa') === sid(ses); } catch (e) { return false; } }
  function lembrar(ses) { try { sessionStorage.setItem('ca2_mfa', sid(ses)); } catch (e) {} }

  /* ---------- Tela ---------- */
  function abrir(fn) {
    entrar = fn; fator = null;
    CA.mostrarLogin();
    $('loginForm').hidden = true; $('mfaForm').hidden = false;
    if (sit.fator) telaApp(); else if (sit.prova) prepararQr(); else telaEmail(!sit.exigido);
  }
  function fechar() {
    clearInterval(relogio); etapa = ''; fator = null;
    var f = $('mfaForm'); f.hidden = true; f.innerHTML = ''; $('loginForm').hidden = false;
  }
  function montar(nome, titulo, texto, miolo, botao, extra) {
    clearInterval(relogio); etapa = nome;
    var f = $('mfaForm');
    f.innerHTML = '<h1 id="mfaT" tabindex="-1">' + titulo + '</h1><p class="muted">' + texto + '</p>' + miolo
      + '<p id="mfaErr" class="form-err" role="alert" hidden></p>'
      + '<button type="submit" class="btn primary block" id="mfaBtn">' + botao + '</button>' + (extra || '')
      + '<button type="button" class="mfa-sec" data-mfa="sair">Voltar ao login</button>';
    var c = $('mfaCod');
    if (c) c.addEventListener('input', function () {
      var v = c.value.replace(/\D/g, '').slice(0, +c.getAttribute('data-n')); if (c.value !== v) c.value = v;
      if (v.length === 6 && etapa !== 'email') f.requestSubmit(); // código do app completo: confere sem precisar tocar no botão
    });
    try { (c && matchMedia('(pointer: fine)').matches ? c : $('mfaT')).focus({ preventScroll: true }); } catch (e) {}
  }
  function campo(rotulo, n) { return '<label for="mfaCod">' + rotulo + '</label><input id="mfaCod" class="mfa-cod" type="text" inputmode="numeric" autocomplete="one-time-code" data-n="' + n + '" maxlength="' + (n + 4) + '" required>'; }
  function erro(m) { var e = $('mfaErr'); if (e) { e.textContent = m; e.hidden = !m; } }

  function telaApp() {
    montar('app', 'Código de verificação', 'Abra o aplicativo autenticador e digite o código de seis dígitos da Consultoria Acadêmica.',
      campo('Código do aplicativo', 6), 'Confirmar', '<button type="button" class="mfa-sec" data-mfa="perdi">Perdi o acesso ao autenticador</button>');
  }
  function telaEmail(opcional) {
    var troca = !!sit.fator;
    montar('pedir', troca ? 'Recuperar o acesso' : 'Ativar a verificação em duas etapas',
      troca ? 'Vamos enviar um código para o e-mail oficial da conta (' + esc(sit.email) + '). Ao confirmar, o autenticador antigo deixa de valer e você cadastra um novo.'
        : 'Além da senha, o sistema passará a pedir um código do seu celular.',
      troca ? '' : '<ol><li>Confirme o código enviado para ' + esc(sit.email) + '.</li><li>Leia o QR Code no Google Authenticator ou em outro aplicativo compatível.</li><li>Digite o código de seis dígitos que aparecer.</li></ol>',
      'Enviar código por e-mail', (troca ? '<button type="button" class="mfa-sec" data-mfa="app">Tenho o autenticador</button>' : '')
        + (opcional ? '<button type="button" class="mfa-sec" data-mfa="depois">Configurar depois</button>' : ''));
  }
  function telaCodigoEmail() {
    montar('email', 'Código do e-mail', 'Digite o código enviado para ' + esc(sit.email) + '. Ele vale por 10 minutos. Confira também a caixa de spam.',
      campo('Código recebido', 10), 'Confirmar', '<button type="button" class="mfa-sec" data-mfa="reenviar">Enviar outro código</button>');
    var b = document.querySelector('[data-mfa="reenviar"]'), conta = function () {
      var s = Math.ceil((enviadoEm + 60000 - Date.now()) / 1000);
      b.disabled = s > 0; b.textContent = s > 0 ? 'Enviar outro código em ' + s + ' s' : 'Enviar outro código';
      if (s <= 0) clearInterval(relogio);
    };
    conta(); relogio = setInterval(conta, 1000);
  }
  async function prepararQr() {
    montar('carregando', 'Novo autenticador', 'Gerando o QR Code…', '', 'Tentar de novo');
    $('mfaBtn').disabled = true;
    try { fator = await api().cadastrar(); } catch (e) { $('mfaBtn').disabled = false; etapa = 'qr-falhou'; return erro(msg(e)); }
    var t = fator.totp, svg = String(t.qr_code || '').replace(/^data:image\/svg\+xml;utf-?8,/, '');
    montar('qr', 'Leia o QR Code', 'No aplicativo autenticador, toque em adicionar e aponte a câmera. Depois digite o código de seis dígitos que aparecer.',
      '<img class="mfa-qr" alt="QR Code para o aplicativo autenticador" src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '">'
      + '<a class="mfa-sec" href="' + esc(t.uri) + '">Estou no celular: abrir no autenticador</a>'
      + '<label>Ou digite a chave no aplicativo</label><div class="mfa-chave"><code id="mfaChave">' + esc(t.secret.replace(/(.{4})(?=.)/g, '$1 ')) + '</code><button type="button" class="btn sm" data-mfa="copiar">Copiar</button></div>'
      + campo('Código do aplicativo', 6), 'Ativar e entrar');
  }

  /* ---------- Ações ---------- */
  function hora(iso) { var d = new Date(iso); return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function recusa(r) {
    if (r.motivo === 'bloqueado') return 'Muitos códigos errados. Por segurança, a recuperação fica bloqueada até ' + hora(r.ate) + '.';
    if (r.motivo === 'pedidos') return 'Limite de envios atingido. Tente de novo a partir de ' + hora(r.ate) + '.';
    if (r.motivo === 'errado') return 'Código incorreto. ' + (r.restam === 1 ? 'Resta 1 tentativa.' : 'Restam ' + r.restam + ' tentativas.');
    return 'Este código não vale mais. Peça outro.';
  }
  function msg(e) {
    var c = (e && e.code) || '', m = (e && e.message) || '';
    if (c === 'mfa_verification_failed' || /invalid totp/i.test(m)) return 'Código incorreto. Confira o código atual do aplicativo e se o relógio do celular está no automático.';
    if (c === 'over_email_send_rate_limit' || /email rate limit|only request this after/i.test(m)) return 'O serviço de e-mail limita os envios por hora. Se um código já chegou, use-o; se não, espere um pouco e tente de novo.';
    if (c === 'email_address_not_authorized') return 'O serviço de e-mail não aceitou este endereço. Nada foi alterado na sua conta.';
    if (c === 'mfa_challenge_expired' || c === 'mfa_factor_not_found') return 'Este código venceu. Tente de novo com o código atual.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
    if (/error sending/i.test(m)) return 'O e-mail não pôde ser enviado agora. Tente de novo em alguns minutos.';
    return CA.errMsg(e);
  }
  async function enviar() {
    var r = await api().rpc('acesso_pedir_codigo');
    if (!r.ok) return erro(recusa(r));
    await api().enviarEmail();
    enviadoEm = Date.now(); telaCodigoEmail();
  }
  async function confirmar() {
    var c = $('mfaCod') ? $('mfaCod').value : '', r, ses;
    if (etapa === 'pedir') return enviar();
    if (etapa === 'qr-falhou') return prepararQr();
    if (etapa === 'email') {
      if (c.length < 6) return erro('Digite o código completo.');
      r = await api().rpc('acesso_confirmar_codigo', { p_codigo: c });
      if (!r.ok) { $('mfaCod').value = ''; return erro(recusa(r)); }
      sit.fator = null; sit.prova = true;
      return prepararQr();
    }
    if (c.length !== 6) return erro('Digite os seis números do código.');
    try { ses = await api().validar(etapa === 'qr' ? fator.id : sit.fator, c); }
    catch (e) { if ($('mfaCod')) { $('mfaCod').value = ''; $('mfaCod').focus(); } throw e; }
    if (etapa === 'qr') {
      r = await api().rpc('acesso_ativar');
      if (!r.ok) { sit.prova = false; telaEmail(!sit.exigido); return erro('O tempo para ativar terminou. Peça um novo código por e-mail.'); }
    }
    lembrar(ses); etapa = 'pronto';
    await entrar(ses);
  }
  function caiu(e) { return !!e && (/^(SESSION|session_not_found|session_expired|refresh_token_not_found|refresh_token_already_used|bad_jwt|no_authorization)$/.test(e.code || '') || e.name === 'AuthSessionMissingError'); }
  async function agir(fn) {
    var b = $('mfaBtn'); if (!b || b.disabled) return;
    var txt = b.textContent; b.disabled = true; b.textContent = 'Aguarde…'; erro('');
    try { await fn(); } catch (e) {
      // Confirmar o código em um aparelho encerra os logins ainda incompletos nos outros (regra do Supabase). A tela que ficou
      // esperando não tem mais o que confirmar: volta ao login, com o e-mail preenchido, em vez de recusar todo código.
      if (caiu(e)) { try { await CA.api.signOut(); } catch (x) {} return CA.mostrarLogin('Este login ficou parado e foi encerrado, porque você entrou em outro aparelho ou o tempo passou. Digite a senha de novo.'); }
      erro(msg(e));
    }
    finally { if (b.isConnected) { b.disabled = false; b.textContent = txt; } }
  }
  $('mfaForm').addEventListener('submit', function (e) { e.preventDefault(); agir(confirmar); });
  $('mfaForm').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-mfa]'); if (!b) return;
    var k = b.getAttribute('data-mfa');
    if (k === 'sair') { try { await CA.api.signOut(); } catch (x) {} CA.mostrarLogin(); }
    if (k === 'perdi') telaEmail(false);
    if (k === 'app') telaApp();
    if (k === 'reenviar') agir(enviar);
    if (k === 'copiar') { try { await navigator.clipboard.writeText(fator.totp.secret); b.textContent = 'Copiado'; } catch (x) { getSelection().selectAllChildren($('mfaChave')); } }
    if (k === 'depois') { var ses = await CA.api.getSession(); adiado = true; if (ses) entrar(ses); else CA.mostrarLogin(); }
  });
  CA.acesso = { completa: function (ses) { return nivel(ses) === 'aal2'; }, liberado: liberado, abrir: abrir, fechar: fechar };
})(window.CA);
