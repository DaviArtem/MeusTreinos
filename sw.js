/* Tripé · service worker (v5)
   - A página vem sempre da internet quando ela está disponível: cada versão publicada aparece sozinha.
   - Sem internet, com sinal muito fraco ou com o site fora do ar (qualquer página de erro), abre a última versão guardada neste aparelho.
   - Ícones, manifesto e fontes: usa o que já está guardado e atualiza por baixo dos panos.
   - Arena (reconhecimento do corpo e voz, uns 8 MB): baixa uma vez, no primeiro jogo, e fica guardada.
   - Pedidos que não são GET e outros endereços (Supabase etc.) passam direto, sem cache. */
const CACHE = 'treino-v2';
const ESPERA = 4000; // ms que a rede tem para responder antes de abrir a versão guardada
const FONTES = /^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
const chave = u => { u = new URL(u); return u.origin + u.pathname.replace(/index\.html$/, ''); };

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    try {
      const c = await caches.open(CACHE);
      await c.add(new Request(chave(self.registration.scope), { cache: 'reload' }));
    } catch (_) { /* sem internet agora: a primeira visita guarda a página */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== 'treino-demos') await caches.delete(k); // apaga o treino-v1 antigo; as fotos dos exercícios ficam
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/\.apk$/i.test(u.pathname)) return; // app Android: download direto, sem cache
  if (u.searchParams.has('chk')) return; // conferência de versão do app: sempre direto na rede
  if (/^\/p\//.test(u.pathname)) return; // perfil de profissional: sempre o atual, porque ele pode mudar ou sair do ar
  if (u.origin !== location.origin && !FONTES.test(u.hostname)) return;
  if (r.mode === 'navigate') e.respondWith(pagina(e, r));
  else if (/^\/arena\//.test(u.pathname)) e.respondWith(fixo(e, r, u));
  else e.respondWith(arquivo(e, r));
});

const boa = res => res.ok || res.type === 'opaqueredirect'; // 404, 402, 403, 429 e 5xx não servem para abrir o app

async function pagina(e, r) {
  const c = await caches.open(CACHE), k = chave(r.url);
  const guardada = await c.match(k);
  const rede = fetch(r).then(res => {
    if (res.status === 200 && /text\/html/i.test(res.headers.get('content-type') || '')) c.put(k, res.clone()).catch(() => {});
    return res;
  });
  if (!guardada) return rede;
  e.waitUntil(rede.catch(() => {}));
  try {
    const res = await Promise.race([rede, new Promise((_, no) => setTimeout(no, ESPERA))]);
    return boa(res) ? res : guardada;
  } catch (_) {
    return guardada;
  }
}

async function arquivo(e, r) {
  const c = await caches.open(CACHE), guardado = await c.match(r);
  const rede = fetch(r).then(res => {
    if (res.status === 200) c.put(r, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  if (guardado) { e.waitUntil(rede); return guardado; }
  return (await rede) || Response.error();
}

/* arquivos da Arena: a versão vai no endereço (?1), então o que está guardado nunca muda. Quando a versão sobe, a antiga sai */
async function fixo(e, r, u) {
  const c = await caches.open(CACHE), guardado = await c.match(r);
  if (guardado) return guardado;
  const res = await fetch(r);
  if (res.status === 200) {
    const copia = res.clone();
    e.waitUntil((async () => {
      try {
        await c.put(r, copia);
        for (const k of await c.keys()) { const x = new URL(k.url); if (x.origin === u.origin && x.pathname === u.pathname && x.search !== u.search) await c.delete(k); }
      } catch (_) { /* sem espaço: continua funcionando pela internet */ }
    })());
  }
  return res;
}
