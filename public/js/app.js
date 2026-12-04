// Orquestrador do aplicativo Nova OS
// Roteador por hash, controle de autenticação e permissões, atualização de relógios em tempo real
import { state, init, on, sync, pendingOps, failedOps, resetNotifTracking, logout, api } from './store.js';
import { $, $$, sheet, avatar, esc, icon, toast, clock, stoppedClock, ROLE, roleBadge, initials, hue } from './ui.js';
import {
  listView, detailView, newView, plansView, kpiView, moreView, machinesView, notifsView, syncView, configView,
  loginView, usersView, cadastrosView, changePasswordModal
} from './views.js';
import { fleetView, hasFleetAccess, fleetLevelOf } from './fleet.js';

let currentCleanup = null;
let deferredInstallPrompt = null;

// ======================================================================
// ROTEADOR
// ======================================================================
function parseHash() {
  const hash = location.hash.slice(1) || '/';
  const [path, queryStr] = hash.split('?');
  const params = Object.fromEntries(new URLSearchParams(queryStr || ''));
  return { path, params };
}

function router() {
  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }

  const { path, params } = parseHash();
  const root = $('#view');
  window.scrollTo(0, 0);

  // Se não autenticado, força login
  if (!state.user) {
    renderNav();
    updateHeader();
    currentCleanup = loginView(root);
    return;
  }

  // Se já autenticado e navega para /login, redireciona para home
  if (path === '/login') {
    location.hash = '#/';
    return;
  }

  // Renderiza a navegação de acordo com o papel do usuário
  renderNav();
  updateNav(path);
  updateHeader();

  const role = state.user.role;
  const isStaff = role === 'admin' || role === 'superadmin' || role === 'gerente';

  // Bloqueio de rotas administrativas para telas simplificadas
  if (!isStaff) {
    if (role === 'solicitante') {
      const allowFleetKpi = (path === '/indicadores' || path === '/indicadores/frota') && hasFleetAccess(state.user);
      if (!allowFleetKpi && ['/indicadores', '/indicadores/frota', '/config', '/usuarios', '/preventivas', '/maquinas', '/cadastros', '/mais'].includes(path)) {
        toast('Recurso restrito à equipe de manutenção', 'warn');
        location.hash = '#/';
        return;
      }
    } else if (role === 'manutentor') {
      if (['/config', '/usuarios', '/cadastros'].includes(path)) {
        toast('Recurso restrito à gestão de manutenção', 'warn');
        location.hash = '#/';
        return;
      }
    }
  }

  // Rotas
  if (path === '/' || path === '') {
    currentCleanup = listView(root, params);
  } else if (path.startsWith('/os/')) {
    const id = path.slice(4);
    currentCleanup = detailView(root, { id });
  } else if (path === '/nova') {
    currentCleanup = newView(root, params);
  } else if (path === '/cadastros') {
    currentCleanup = cadastrosView(root, params);
  } else if (path === '/usuarios') {
    currentCleanup = cadastrosView(root, { ...params, tab: 'usuarios' });
  } else if (path === '/maquinas') {
    currentCleanup = cadastrosView(root, { ...params, tab: params.tab || 'maquinas' });
  } else if (path === '/etiquetas' || path === '/qr') {
    currentCleanup = machinesView(root);
  } else if (path === '/preventivas') {
    currentCleanup = plansView(root);
  } else if (path === '/indicadores' || path === '/indicadores/frota') {
    currentCleanup = kpiView(root, { ...params, scope: path === '/indicadores/frota' ? 'frota' : (params.scope || '') });
  } else if (path === '/mais') {
    currentCleanup = moreView(root);
  } else if (path === '/avisos') {
    currentCleanup = notifsView(root);
  } else if (path === '/sync') {
    currentCleanup = syncView(root);
  } else if (path === '/config') {
    currentCleanup = configView(root);
  } else if (path === '/frota' || path.startsWith('/frota/')) {
    if (!hasFleetAccess(state.user)) {
      toast('Seu usuário não possui permissão de acesso à Frota', 'warn');
      location.hash = '#/';
      return;
    }
    currentCleanup = fleetView(root, params);
  } else {
    location.hash = '#/';
  }
}

// ======================================================================
// NAVEGAÇÃO ADAPTATIVA POR NÍVEL DE ACESSO
// ======================================================================
function renderNav() {
  const nav = $('.bottom-nav');
  if (!nav) return;

  if (!state.user) {
    nav.classList.add('hidden');
    nav.style.display = 'none';
    return;
  }

  nav.classList.remove('hidden');
  nav.style.display = '';

  const role = state.user.role;
  const canFleet = hasFleetAccess(state.user);
  let html = '';

  if (role === 'solicitante') {
    // Solicitante: abertura e acompanhamento dos seus chamados (+ Frota se for motorista/gestor/mecânico)
    html = `
      <button class="nav-item" data-nav="#/" id="nav-os">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>
        Meus chamados
      </button>
      ${canFleet ? `
      <button class="nav-item" data-nav="#/frota" id="nav-fleet">
        ${icon('truck', 18)}
        Frota
      </button>
      ` : ''}
      <button class="nav-fab" data-nav="#/nova" id="nav-new" aria-label="Abrir chamado">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
      <button class="nav-item" data-action="profile" id="nav-profile">
        ${icon('user', 18)}
        Perfil
      </button>
    `;
  } else {
    // Manutentor, Gerente, Admin e Super Admin: acesso direto às Ordens, Preventivas, Frota (se habilitado), Indicadores e Mais
    html = `
      <button class="nav-item" data-nav="#/" id="nav-os">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>
        Ordens
      </button>
      ${canFleet ? `
      <button class="nav-item" data-nav="#/frota" id="nav-fleet">
        ${icon('truck', 18)}
        Frota
      </button>
      ` : `
      <button class="nav-item" data-nav="#/preventivas" id="nav-prev">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/></svg>
        Preventivas
      </button>
      `}
      <button class="nav-fab" data-nav="#/nova" id="nav-new" aria-label="Abrir nova OS">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
      <button class="nav-item" data-nav="#/indicadores" id="nav-kpi">
        ${icon('trendingUp', 18)}
        Indicadores
      </button>
      <button class="nav-item" data-nav="#/mais" id="nav-more">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
        Mais
      </button>
    `;
  }
  nav.innerHTML = html;

  $$('.nav-item, .nav-fab', nav).forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.action === 'profile') {
        showUserProfile();
        return;
      }
      const target = btn.dataset.nav;
      if (target) location.hash = target;
    };
  });
}

function updateNav(path) {
  const fullHash = location.hash.slice(1) || '/';
  $$('.nav-item').forEach((item) => {
    const navNav = item.dataset.nav?.replace('#', '') || '';
    let isActive = false;
    if (navNav === '/' || navNav === '') {
      isActive = (fullHash === '/' || fullHash.startsWith('/os/'));
    } else if (navNav.includes('?')) {
      isActive = fullHash === navNav;
    } else {
      isActive = fullHash.startsWith(navNav);
    }
    item.classList.toggle('active', !!isActive);
  });
}

// ======================================================================
// MODAL / SHEET DO PERFIL DO USUÁRIO
// ======================================================================
function showUserProfile() {
  if (!state.user) {
    location.hash = '#/login';
    return;
  }
  const u = state.user;
  sheet(`
    <div style="text-align:center;padding:12px 0 8px">
      <div style="display:inline-block;margin-bottom:10px">${avatar(u.name, 64, u.avatar_url)}</div>
      <h2 style="margin:0 0 4px;font-size:20px">${esc(u.name)}</h2>
      <div class="muted small" style="margin-bottom:8px">${esc(u.email || u.username || '')}</div>
      <div style="margin-bottom:6px">${roleBadge(u.role)}</div>
      ${u.specialty ? `<div class="muted xs">${esc(u.specialty)}</div>` : ''}
    </div>

    <div class="profile-actions" style="display:flex;flex-direction:column;gap:8px;margin-top:16px">
      <button class="btn" id="btn-prof-install" style="justify-content:flex-start">
        ${icon('download', 16)}
        <span class="grow" style="text-align:left">Instalar no celular ou computador</span>
      </button>

      <button class="btn" id="btn-prof-push-test" style="justify-content:flex-start">
        ${icon('bell', 16)} <span class="grow" style="text-align:left">Testar notificações</span>
        <span class="badge ${'Notification' in window && Notification.permission === 'granted' ? 'ok' : 'warn'} xs">${'Notification' in window && Notification.permission === 'granted' ? 'Ativo' : 'Ativar'}</span>
      </button>

      <button class="btn" id="btn-prof-chpass" style="justify-content:flex-start">
        ${icon('key', 16)} <span class="grow" style="text-align:left">Alterar senha</span>
      </button>

      ${(u.role === 'admin' || u.role === 'superadmin') ? `
      <button class="btn" id="btn-prof-whatsapp" style="justify-content:flex-start">
        ${icon('message', 16)}
        <span class="grow" style="text-align:left">Robô WhatsApp e templates</span>
        <span class="badge ${u.role === 'superadmin' ? 'role-super' : 'role-admin'} xs">${u.role === 'superadmin' ? 'Super Admin' : 'Admin'}</span>
      </button>
      <button class="btn" id="btn-prof-config" style="justify-content:flex-start">
        ${icon('cog', 16)}
        <span class="grow" style="text-align:left">Configurações do sistema</span>
      </button>
      <button class="btn" id="btn-prof-cadastros" style="justify-content:flex-start">
        ${icon('users', 16)}
        <span class="grow" style="text-align:left">Cadastros de máquinas, setores e equipe</span>
      </button>
      ` : `
      <button class="btn" id="btn-prof-config" style="justify-content:flex-start">
        ${icon('cog', 16)}
        <span class="grow" style="text-align:left">Configurações</span>
      </button>
      `}

      <button class="btn danger" id="btn-prof-logout" style="justify-content:flex-start;margin-top:8px">
        ${icon('logOut', 16)} <span class="grow" style="text-align:left">Sair da conta</span>
      </button>
    </div>
  `, {
    onMount(el, modal) {
      $('#btn-prof-install', el)?.addEventListener('click', () => {
        modal.close();
        openInstallModal();
      });
      $('#btn-prof-push-test', el)?.addEventListener('click', async () => {
        await testPushNotification();
      });
      $('#btn-prof-chpass', el)?.addEventListener('click', () => {
        modal.close();
        changePasswordModal();
      });
      $('#btn-prof-whatsapp', el)?.addEventListener('click', () => {
        modal.close();
        window.open('/whatsapp', '_blank');
      });
      $('#btn-prof-config', el)?.addEventListener('click', () => {
        modal.close();
        location.hash = '#/config';
      });
      $('#btn-prof-cadastros', el)?.addEventListener('click', () => {
        modal.close();
        location.hash = '#/cadastros';
      });
      $('#btn-prof-logout', el)?.addEventListener('click', async () => {
        modal.close();
        await logout();
        toast('Você saiu do sistema');
        renderNav();
        updateHeader();
        router();
      });
    }
  });
}

// ======================================================================
// GESTÃO DE TEMA CLARO / ESCURO
// ======================================================================
function getTheme() {
  return document.documentElement.getAttribute('data-theme') || 'light';
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('nova-os:theme', theme);
  updateThemeUI();
  const meta = $('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#141415' : '#fafafa');
  }
}

function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  toast(`Tema ${next === 'dark' ? 'escuro' : 'claro'} ativado`);
}

function updateThemeUI() {
  const current = getTheme();
  const btn = $('#btn-theme');
  if (btn) {
    btn.innerHTML = icon(current === 'dark' ? 'sun' : 'moon', 18);
    btn.title = current === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro';
    btn.setAttribute('aria-label', btn.title);
  }
}

// ======================================================================
// CABEÇALHO E ATUALIZAÇÕES GLOBAIS
// ======================================================================
function updateHeader() {
  updateThemeUI();
  const av = $('#user-avatar');
  const syncPill = $('#sync-pill');
  const notifBtn = $('#btn-notifs');

  if (state.user) {
    if (state.user.avatar_url) {
      av.classList.add('has-img');
      av.style.removeProperty('--h');
      av.innerHTML = `<img src="${esc(state.user.avatar_url)}" alt="${esc(state.user.name)}" class="avatar-photo" onerror="this.parentElement.classList.remove('has-img');this.parentElement.textContent='${esc(initials(state.user.name))}'" />`;
    } else {
      av.classList.remove('has-img');
      av.style.setProperty('--h', hue(state.user.name));
      av.textContent = initials(state.user.name);
    }
    av.title = `${state.user.name} (${ROLE[state.user.role] || state.user.role})`;
    if (syncPill) syncPill.style.display = '';
    if (notifBtn) notifBtn.style.display = '';
  } else {
    av.classList.remove('has-img');
    av.style.removeProperty('--h');
    av.innerHTML = icon('user', 18);
    av.title = 'Fazer Login';
    if (syncPill) syncPill.style.display = 'none';
    if (notifBtn) notifBtn.style.display = 'none';
  }

  // Pílula de sincronização
  if (state.user && syncPill) {
    const label = $('#sync-label');
    const pend = pendingOps().length;
    const fail = failedOps().length;

    syncPill.classList.remove('offline', 'pending', 'syncing');
    if (!state.online) {
      syncPill.classList.add('offline');
      if (label) label.textContent = pend ? `Offline (${pend})` : 'Offline';
    } else if (state.syncing) {
      syncPill.classList.add('syncing');
      if (label) label.textContent = 'Enviando…';
    } else if (fail > 0) {
      syncPill.classList.add('offline');
      if (label) label.textContent = `Falha (${fail})`;
    } else if (pend > 0) {
      syncPill.classList.add('pending');
      if (label) label.textContent = `Pendente (${pend})`;
    } else {
      if (label) label.textContent = 'Online';
    }

    // Notificações
    const nBadge = $('#notif-count');
    if (nBadge) {
      if (state.unread > 0) {
        nBadge.textContent = state.unread > 99 ? '99+' : state.unread;
        nBadge.classList.remove('hidden');
      } else {
        nBadge.classList.add('hidden');
      }
    }
  }

  // Banner offline
  const offBanner = $('#offline-banner');
  if (offBanner) offBanner.classList.toggle('hidden', state.online);
}

// ======================================================================
// ÁUDIO E ALERTAS SONOROS (WEB AUDIO API - 100% OFFLINE)
// ======================================================================
let audioCtx = null;
function playAlertChime(kind = 'normal') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);

    if (kind === 'urgent') {
      // Tom direto duplo de alerta (atribuído a você ou máquina parada)
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(880, now); // A5
      osc1.frequency.exponentialRampToValueAtTime(1174.66, now + 0.15); // D6
      gain1.gain.setValueAtTime(0.3, now);
      gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.45);
      osc1.start(now);
      osc1.stop(now + 0.45);

      const osc2 = audioCtx.createOscillator();
      const gain2 = audioCtx.createGain();
      osc2.connect(gain2);
      gain2.connect(audioCtx.destination);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1174.66, now + 0.18);
      osc2.frequency.exponentialRampToValueAtTime(1760, now + 0.35); // A6
      gain2.gain.setValueAtTime(0.35, now + 0.18);
      gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
      osc2.start(now + 0.18);
      osc2.stop(now + 0.6);
    } else {
      // Chime suave e claro para chamada geral da fábrica
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(587.33, now); // D5
      osc1.frequency.exponentialRampToValueAtTime(880, now + 0.18); // A5
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      osc1.start(now);
      osc1.stop(now + 0.5);
    }
  } catch (e) {
    // Silencia se o navegador bloquear autoplay de áudio antes de interação
  }
}

// ======================================================================
// INSTALAÇÃO DO APP NO CELULAR / PWA
// ======================================================================
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updateInstallButton();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  toast('Nova OS instalado na tela inicial', 'ok');
  updateInstallButton();
});

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updateInstallButton() {
  const btn = $('#btn-install');
  if (!btn) return;
  if (isStandalone()) {
    btn.style.display = 'none';
  } else {
    btn.style.display = '';
  }
}

function openInstallModal() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isStandalone()) {
    return toast('O Nova OS já está instalado como aplicativo', 'ok');
  }

  sheet(`
    <div style="text-align:center;padding:8px 0 4px">
      <div class="brand-logo" style="width:48px;height:48px;border-radius:12px;margin:0 auto 12px">
        ${icon('wrench', 20)}
      </div>
      <h2 style="font-size:18px;margin-bottom:4px">Instalar aplicativo no celular</h2>
      <p class="muted small">Acesse o sistema direto da tela de início, mesmo sem internet no chão de fábrica</p>
    </div>

    ${isIOS ? `
      <div class="card" style="margin:16px 0;background:var(--surface-2);border-color:var(--border-strong)">
        <div style="font-weight:500;font-size:14px;margin-bottom:12px;color:var(--accent-text)">
          Como instalar no iPhone / iPad (Safari)
        </div>
        <div class="ios-guide-step">
          <div class="ios-step-num">1</div>
          <div>
            <strong>Toque no botão de Compartilhar</strong>
            <p class="muted xs" style="margin:4px 0 0">Localizado na barra de navegação do Safari.</p>
          </div>
        </div>
        <div class="ios-guide-step">
          <div class="ios-step-num">2</div>
          <div>
            <strong>Toque em Adicionar à Tela de Início</strong>
            <p class="muted xs" style="margin:4px 0 0">Role a lista de opções para baixo e toque no sinal de mais.</p>
          </div>
        </div>
        <div class="ios-guide-step">
          <div class="ios-step-num">3</div>
          <div>
            <strong>Toque em Adicionar</strong>
            <p class="muted xs" style="margin:4px 0 0">No canto superior direito para concluir a instalação.</p>
          </div>
        </div>
      </div>
      <div class="sheet-actions">
        <button class="btn primary block" data-close>Entendido</button>
      </div>
    ` : `
      <div class="card tight" style="margin:16px 0;background:var(--surface-2)">
        <div class="row" style="gap:12px;align-items:center;margin-bottom:8px">
          <span class="muted">${icon('smartphone', 16)}</span>
          <span class="small"><strong>Acesso rápido:</strong> abre em tela cheia como aplicativo</span>
        </div>
        <div class="row" style="gap:12px;align-items:center;margin-bottom:8px">
          <span class="muted">${icon('wifi', 16)}</span>
          <span class="small"><strong>Offline no galpão:</strong> consulta e apontamentos sem sinal</span>
        </div>
        <div class="row" style="gap:12px;align-items:center">
          <span class="muted">${icon('bell', 16)}</span>
          <span class="small"><strong>Alertas sonoros:</strong> avisos para chamados atribuídos</span>
        </div>
      </div>

      <div class="sheet-actions">
        <button class="btn" data-close>Mais tarde</button>
        <button class="btn primary" id="btn-do-install">
          ${icon('download', 16)} Instalar agora
        </button>
      </div>
    `}
  `, {
    onMount(el, modal) {
      $('#btn-do-install', el)?.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
          modal.close();
          deferredInstallPrompt.prompt();
          const { outcome } = await deferredInstallPrompt.userChoice;
          if (outcome === 'accepted') {
            toast('Instalando Nova OS', 'ok');
          }
          deferredInstallPrompt = null;
        } else {
          modal.close();
          toast('No menu do navegador, selecione Instalar aplicativo ou Adicionar à tela inicial', 'warn', 7000);
        }
      });
    }
  });
}

// Atualiza relógios em tempo real a cada segundo
function startClocks() {
  setInterval(() => {
    $$('[data-clock]').forEach((el) => {
      const since = el.dataset.clock;
      const base = Number(el.dataset.base || 0);
      if (since) {
        el.textContent = clock(since, base);
      }
    });
    $$('[data-stopped-clock]').forEach((el) => {
      const since = el.dataset.stoppedClock;
      const opHours = Number(el.dataset.opHours || 8);
      if (since) {
        el.textContent = stoppedClock(since, opHours);
      }
    });
  }, 1000);
}

// ======================================================================
// NOTIFICAÇÕES WEB PUSH (VAPID + RFC 8030) E RECONEXÃO INSTANTÂNEA
// ======================================================================

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Configura ou renova a inscrição Web Push do usuário no aparelho
export async function setupPushNotifications(forcePrompt = false) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { supported: false, status: 'unsupported' };
  }
  if (!state.user) {
    return { supported: true, status: 'unauthenticated' };
  }

  let perm = Notification.permission;
  if (perm === 'default' && forcePrompt) {
    try {
      perm = await Notification.requestPermission();
    } catch {}
  }

  if (perm !== 'granted') {
    return { supported: true, status: perm };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();

    if (!sub) {
      const res = await api('/api/push/vapid-public-key');
      if (!res.publicKey) throw new Error('Chave VAPID não configurada no servidor');
      const appServerKey = urlBase64ToUint8Array(res.publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    }

    if (sub) {
      await api('/api/push/subscribe', {
        method: 'POST',
        body: { subscription: sub.toJSON() },
      });
    }
    return { supported: true, status: 'granted', subscribed: true };
  } catch (err) {
    console.warn('[WebPush] Falha ao registrar inscrição push:', err.message);
    return { supported: true, status: perm, error: err.message };
  }
}

// Dispara notificação de teste direto no aparelho do usuário logado
export async function testPushNotification() {
  if (!('Notification' in window)) {
    return toast('Este navegador não suporta notificações de sistema', 'err');
  }

  if (Notification.permission !== 'granted') {
    const setup = await setupPushNotifications(true);
    if (setup.status !== 'granted') {
      return toast('Habilite as notificações nas configurações do navegador', 'warn', 5000);
    }
  } else {
    await setupPushNotifications(false);
  }

  try {
    toast('Enviando notificação de teste', 'info', 1800);
    await api('/api/push/test', { method: 'POST' });
    toast('Notificação push enviada', 'ok', 5000);
  } catch (e) {
    toast('Falha ao enviar notificação de teste: ' + e.message, 'err');
  }
}

window.NovaPush = {
  setup: setupPushNotifications,
  test: testPushNotification,
};

// Registra Service Worker para suporte PWA, offline e Push
async function registerSW() {
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'navigate' && event.data.url) {
          const hashIdx = event.data.url.indexOf('#');
          if (hashIdx !== -1) {
            location.hash = event.data.url.slice(hashIdx);
          }
        }
      });
      // Se já houver usuário autenticado, assegura subscrição push
      if (state.user) {
        setupPushNotifications(false);
      }
    } catch (e) {
      console.warn('Service worker não registrado:', e);
    }
  }
}

// ======================================================================
// RECONEXÃO INSTANTÂNEA AO RESTAURAR O APP (MINIMIZADO / TELA BLOQUEADA)
// ======================================================================
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    // Aparelho desbloqueado ou aba restaurada: sincroniza imediatamente!
    if (state.user && navigator.onLine) {
      sync();
      setupPushNotifications(false);
    }
  }
});

window.addEventListener('focus', () => {
  if (state.user && navigator.onLine && !state.syncing) {
    sync();
  }
});

// ======================================================================
// INICIALIZAÇÃO
// ======================================================================
async function start() {
  // Listeners de navegação
  window.addEventListener('hashchange', router);

  // Ações do cabeçalho
  $('#sync-pill')?.addEventListener('click', () => { location.hash = '#/sync'; });
  $('#btn-install')?.addEventListener('click', openInstallModal);
  $('#btn-theme')?.addEventListener('click', toggleTheme);
  $('#btn-notifs')?.addEventListener('click', () => { location.hash = '#/avisos'; });
  $('#btn-user')?.addEventListener('click', showUserProfile);

  // Reações do Store e Alertas Inteligentes
  on((ev) => {
    updateHeader();
    updateInstallButton();

    if (ev === 'user') {
      renderNav();
      updateHeader();
      router();
      if (state.user) {
        setupPushNotifications(false);
      }
    }
  });

  // Inicializa o banco de dados cliente e carrega sessão salva
  await init();

  updateHeader();
  updateInstallButton();
  renderNav();
  router();
  startClocks();
  await registerSW();

  // Se logado e com permissão pendente, solicita suavemente após 2s
  if (state.user && 'Notification' in window && Notification.permission === 'default') {
    setTimeout(() => {
      setupPushNotifications(true);
    }, 2500);
  }

  // Sincronização periódica a cada 8s para entrega de dados quando em primeiro plano
  setInterval(() => {
    if (state.user && state.online && !state.syncing) sync();
  }, 8000);

  // Primeira sincronização se logado
  if (state.user && state.online) sync();
}

window.addEventListener('DOMContentLoaded', start);


