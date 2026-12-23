/* Service worker da Consultoria Acadêmica.
   1) Recebe as notificações enviadas pelo servidor (mesmo com o sistema fechado) e abre a tela certa ao tocar.
   2) Guarda só arquivos estáticos do próprio sistema (código, estilos, fontes, ícones) para o app abrir rápido.
      Nunca guarda respostas do banco (Supabase), dados de clientes, financeiro, documentos ou credenciais:
      essas requisições vão para outro endereço e passam direto, sem tocar no cache.
   3) Sem internet, a abertura do app mostra uma tela própria de "Sem conexão" em vez do erro do navegador. */
var VERSAO = '4.37.0';
var CACHE = 'ca-estatico-' + VERSAO;
var ESSENCIAIS = ['/offline.html', '/offline.js', '/assets/marca/monograma-ms.svg', '/assets/marca/monograma-3d.webp', '/assets/marca/assinatura.webp', '/assets/favicon-32.png'];
// só estes caminhos podem ir para o cache (todos públicos e iguais para qualquer usuário)
var ESTATICO = /^\/(?:assets\/|js\/|vendor\/|styles\.css$|boot\.js$|offline\.(?:html|js)$)/;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ESSENCIAIS); }).catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(Promise.all([
    // apaga caches de versões anteriores: nada antigo se mistura com a versão nova
    caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('ca-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }),
    self.registration.navigationPreload ? self.registration.navigationPreload.enable().catch(function () {}) : null
  ]).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // banco, autenticação e qualquer outro endereço: direto na rede

  if (req.mode === 'navigate') {
    // Página principal: sempre a que está publicada agora. Quando o Android restaura o app pelo histórico, o navegador
    // aceita a página guardada (cache "force-cache") e a versão anterior voltava, com telas e animações já removidas.
    e.respondWith((async function () {
      try {
        var pre = await e.preloadResponse;
        if (pre && req.cache !== 'force-cache' && req.cache !== 'only-if-cached') return pre;
        return await fetch(req, { cache: 'no-store' });
      } catch (x) {
        var off = await caches.match('/offline.html');
        return off || Response.error();
      }
    })());
    return;
  }

  if (!ESTATICO.test(url.pathname)) return;
  // arquivos estáticos: responde do cache na hora e confere a rede em segundo plano (stale-while-revalidate).
  // Os arquivos de código têm ?v=versão no endereço, então uma versão nova nunca reaproveita o arquivo antigo.
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (hit) {
      var rede = fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') c.put(req, res.clone()).catch(function () {});
        return res;
      });
      if (hit) { e.waitUntil(rede.catch(function () {})); return hit; }
      return rede;
    });
  }));
});

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Consultoria Acadêmica', body: e.data ? e.data.text() : '' }; }
  var title = d.title || 'Consultoria Acadêmica';
  var msg = { type: 'ca-push', title: title, body: d.body || '', tag: d.tag || 'consultoria', url: d.url || '#/painel' };
  var opts = {
    body: d.body || '',
    tag: d.tag || 'consultoria',
    renotify: true,
    requireInteraction: !!d.urgent,
    badge: '/assets/badge-96.png',
    lang: 'pt-BR',
    data: { url: d.url || '#/painel' }
  };
  // No Android o ícone do app já aparece à esquerda. Sem "icon", o Chrome desenha
  // à direita uma bolinha com a inicial do site (o "C"); com a logo, ela aparece
  // duplicada. Por isso o Android recebe uma imagem transparente, que deixa o lado
  // direito vazio. O computador (Windows/Mac) continua recebendo a logo.
  opts.icon = /Android/i.test(self.navigator.userAgent || '') ? '/assets/notif-vazio.png' : '/assets/app-notif-192.png';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, opts),
    // Avisa também as janelas abertas do sistema: confirma o teste e mostra o alerta
    // dentro da tela mesmo quando o Windows/Mac segura o balão de notificação.
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      list.forEach(function (c) { try { c.postMessage(msg); } catch (x) {} });
    })
  ]));
});

/* O navegador pode trocar a inscrição de avisos sozinho (expirou ou foi renovada pelo serviço do Google/Apple).
   O service worker refaz a inscrição com a mesma chave e avisa as janelas abertas, que gravam a nova na base. */
self.addEventListener('pushsubscriptionchange', function (e) {
  var opts = e.oldSubscription && e.oldSubscription.options;
  e.waitUntil((opts && opts.applicationServerKey ? self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: opts.applicationServerKey }).catch(function () {}) : Promise.resolve())
    .then(function () { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); })
    .then(function (list) { list.forEach(function (c) { try { c.postMessage({ type: 'ca-pushsub' }); } catch (x) {} }); }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var raw = ((e.notification.data && e.notification.data.url) || '#/painel').replace(/^\//, '');
  var url = new URL(raw, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) { c.navigate ? c.navigate(url).catch(function () {}) : null; return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
