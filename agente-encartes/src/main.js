'use strict';
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, dialog } = require('electron');
const path = require('path');
const crypto = require('crypto');
const { createServer } = require('./server');

let win = null;
let tray = null;
let ctx = null;
let quitting = false;
const token = process.env.AGENTE_TOKEN || crypto.randomBytes(24).toString('hex');
const ICON = path.join(__dirname, 'ui', 'icon.png');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Navegador Chromium oculto usado na captura do Compre Sem Fila. Lê a página
// como um cliente comum veria (inclusive conteúdo carregado por JavaScript) e
// registra as respostas JSON que a página baixa.
async function browserLoader(url, opts) {
  const w = new BrowserWindow({
    show: false,
    width: 1366,
    height: 900,
    webPreferences: { partition: 'persist:captura', sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  const wc = w.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  const jsonBodies = [];
  const pending = new Map();
  let bytes = 0;
  try {
    // O depurador só responde depois que existe um documento carregado.
    await wc.loadURL('about:blank');
    wc.debugger.attach('1.3');
    await Promise.race([wc.debugger.sendCommand('Network.enable'), sleep(5000).then(() => { throw new Error('cdp'); })]);
    wc.debugger.on('message', async (_e, method, params) => {
      if (method === 'Network.responseReceived') {
        const mt = (params.response && params.response.mimeType) || '';
        if (/json/.test(mt) && params.response.status === 200) pending.set(params.requestId, true);
      } else if (method === 'Network.loadingFinished' && pending.has(params.requestId)) {
        pending.delete(params.requestId);
        if (jsonBodies.length >= 80 || bytes > 30e6) return;
        try {
          const r = await wc.debugger.sendCommand('Network.getResponseBody', { requestId: params.requestId });
          const body = r.base64Encoded ? Buffer.from(r.body, 'base64').toString('utf8') : r.body;
          bytes += body.length;
          jsonBodies.push(JSON.parse(body));
        } catch (_) {}
      }
    });
  } catch (_) {
    /* sem depurador: segue só com a leitura da página */
  }

  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado ao carregar a página')), 90_000));
  const run = (async () => {
    await wc.loadURL(url, { userAgent: wc.getUserAgent().replace(/Electron\/\S+\s/, '').replace(/agente-encartes\/\S+\s/i, '') });
    await sleep(opts.waitMs);
    for (let i = 0; i < 6; i++) {
      await wc.executeJavaScript('window.scrollBy(0, document.body.scrollHeight); true').catch(() => {});
      await sleep(900);
    }
    await sleep(1200);
    const items = await wc.executeJavaScript(`(${opts.extract.toString()})(${JSON.stringify(opts.selectors || {})}, ${Number(opts.maxItems) || 200})`);
    return { items: items || [], json: jsonBodies };
  })();
  try {
    return await Promise.race([run, timeout]);
  } finally {
    try {
      wc.debugger.detach();
    } catch (_) {}
    w.destroy();
  }
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    title: 'Agente de Encartes',
    icon: ICON,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.loadURL(`http://127.0.0.1:${ctx.port}/?t=${token}`);
  // Links externos (WhatsApp, sites) abrem no navegador/app padrão.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|whatsapp):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`http://127.0.0.1:${ctx.port}`)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  win.on('close', (e) => {
    // Fechar a janela mantém o agente trabalhando na bandeja.
    if (!quitting) {
      e.preventDefault();
      win.hide();
      if (tray && process.platform === 'win32' && !app.__notified) {
        app.__notified = true;
        tray.displayBalloon({ title: 'Agente de Encartes', content: 'O agente continua trabalhando aqui na bandeja. Clique com o botão direito para sair.' });
      }
    }
  });
  win.on('closed', () => (win = null));
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  const refresh = () => {
    const active = ctx.store.data.agent.active;
    tray.setToolTip(`Agente de Encartes — ${active ? 'ativo' : 'pausado'}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Abrir painel', click: showWindow },
        { label: active ? 'Pausar agente' : 'Ativar agente', click: () => ctx.agent.setActive(!active) },
        { type: 'separator' },
        { label: 'Sair', click: () => { quitting = true; app.quit(); } },
      ])
    );
  };
  refresh();
  ctx.store.listeners.add(() => {
    clearTimeout(buildTray._t);
    buildTray._t = setTimeout(refresh, 500);
  });
  tray.on('click', showWindow);
}

app.whenReady().then(async () => {
  try {
    ctx = await createServer({
      dataDir: process.env.AGENTE_DATA || path.join(app.getPath('userData'), 'dados'),
      port: Number(process.env.AGENTE_PORT) || 0,
      loader: browserLoader,
      token,
      onOpenPath: (p) => shell.openPath(p),
    });
  } catch (e) {
    dialog.showErrorBox('Agente de Encartes', `Não foi possível iniciar: ${e.message}`);
    app.exit(1);
    return;
  }
  if (!process.argv.includes('--hidden')) createWindow();
  try {
    buildTray();
  } catch (_) {}
  if (process.platform === 'win32') {
    let last = null;
    const syncLogin = () => {
      const want = ctx.store.settings.agent.openAtLogin === true;
      if (want !== last) {
        last = want;
        app.setLoginItemSettings({ openAtLogin: want, args: ['--hidden'] });
      }
    };
    syncLogin();
    ctx.store.listeners.add(syncLogin);
  }
});

app.on('before-quit', () => {
  quitting = true;
  if (ctx) ctx.store.saveNow();
});
app.on('window-all-closed', () => {
  /* continua na bandeja */
});
