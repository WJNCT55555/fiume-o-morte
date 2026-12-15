/* UI 验证：用无头 Chrome 通过 CDP 加载页面，收集控制台错误、模拟操作、截图。
   用法： node tools/verify_ui.js [outDir]                                  */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'build_ui');
fs.mkdirSync(OUT, { recursive: true });

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => { try { return fs.existsSync(p); } catch (e) { return false; } });

if (!CHROME) { console.error('找不到 Chrome/Edge'); process.exit(2); }

const PORT = 9333;
const profile = path.join(os.tmpdir(), 'fiume-verify-' + Date.now());
const args = [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--allow-file-access-from-files',
  '--window-size=1680,1100',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profile,
  'about:blank'
].filter(a => !(process.env.FIUME_STRICT_FILE && a === '--allow-file-access-from-files'));

const chrome = spawn(CHROME, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const preview = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
  'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
  { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', d => { chromeErr += d.toString(); });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function httpJson(url) {
  const res = await fetch(url);
  return res.json();
}

async function waitForDevtools(timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await httpJson('http://127.0.0.1:' + PORT + '/json/version');
      if (v && v.webSocketDebuggerUrl) return v;
    } catch (e) { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('DevTools 未就绪');
}

async function waitForPreview(timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) return; } catch (e) { /* starting */ }
    await sleep(250);
  }
  throw new Error('Vite preview 未就绪');
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = []; }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = e => rej(new Error('ws error')); });
    const c = new CDP(ws);
    ws.onmessage = ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && c.pending.has(msg.id)) {
        const { res, rej } = c.pending.get(msg.id); c.pending.delete(msg.id);
        msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
      } else if (msg.method) {
        c.handlers.forEach(h => h(msg));
      }
    };
    return c;
  }
  send(method, params) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); rej(new Error('timeout ' + method)); } }, 30000);
    });
  }
  on(fn) { this.handlers.push(fn); }
  close() { try { this.ws.close(); } catch (e) {} }
}

(async () => {
  const problems = [];
  let cdp;
  try {
    await waitForPreview();
    await waitForDevtools();
    const tab = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
    cdp = await CDP.connect(tab.webSocketDebuggerUrl);

    cdp.on(msg => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        problems.push('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text) +
          ' @' + (d.url || '') + ':' + (d.lineNumber + 1));
      } else if (msg.method === 'Runtime.consoleAPICalled' && /error|warning/.test(msg.params.type)) {
        const txt = (msg.params.args || []).map(a => a.value != null ? a.value : (a.description || a.type)).join(' ');
        if (!/DevTools|Autofill|font/i.test(txt)) problems.push('CONSOLE.' + msg.params.type + ': ' + txt);
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (e.level === 'error' && !/fonts\.googleapis|fonts\.gstatic|net::ERR_INTERNET|Failed to load resource/i.test(e.text)) {
          problems.push('LOG: ' + e.text + ' ' + (e.url || ''));
        }
      }
    });

    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1100, deviceScaleFactor: 1, mobile: false });

    const url = 'http://127.0.0.1:4173/';
    await cdp.send('Page.navigate', { url });
    await sleep(3200);

    async function evalJs(expr) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    }
    async function shot(name, clip) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    }
    async function viewport(width, height = 900) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(160);
    }
    // Use real pointer events so a hidden or covered control cannot pass via .click().
    async function clickVisible(selector) {
      const point = await evalJs(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el || el.matches(':disabled')) return null;
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const r = el.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
        return el.contains(document.elementFromPoint(x, y)) ? {x,y} : null;
      })()`);
      if (!point) throw new Error('控件不可点击 ' + selector);
      for (const type of ['mousePressed', 'mouseReleased'])
        await cdp.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      await sleep(100);
    }
    // Measure inner containers too. A clipped label can leave the outer page at its target width.
    async function checkWidth(label, selector) {
      const failures = await evalJs(`(() => {
        const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
        const limit = document.documentElement.clientWidth;
        if (!nodes.length) return ['缺少检查目标'];
        return nodes.filter(el => {
          const r = el.getBoundingClientRect();
          return !r.width || !r.height || r.left < -2 || r.right > limit + 2 ||
            el.scrollWidth > el.clientWidth + 2 || getComputedStyle(el).visibility === 'hidden';
        }).map(el => el.className + ' (' + el.clientWidth + '/' + el.scrollWidth + ')');
      })()`);
      if (failures.length) problems.push(label + ' 宽度或可见性异常 ' + failures.slice(0, 5).join(', '));
    }

    // 1. 启动画面
    let boot;
    for (let attempt = 0; attempt < 40; attempt++) {
      boot = await evalJs(`(() => {
        const r = document.getElementById('root');
        return { booted: !!window.Fiume?.Engine && !!r?.firstElementChild, rootChildren: r ? r.children.length : -1,
                 bootErr: r && r.querySelector('.boot') ? r.querySelector('.boot').textContent : null,
                 title: (document.querySelector('.splash__t')||{}).textContent || null,
                 modes: [...document.querySelectorAll('.start-difficulty .pick')].map(x => ({ id:x.dataset.difficulty, name: x.querySelector('.pick__n')?.textContent, selected: x.getAttribute('aria-pressed') })),
                 force: document.querySelector('.start-force__pick.is-on .start-force__name')?.textContent || null,
                 forces: document.querySelectorAll('.start-force__pick').length,
                 lockedForces: document.querySelectorAll('.start-force__pick:disabled').length,
                 emblems: [...document.querySelectorAll('.start-force__emblem')].filter(img => img.complete && img.naturalWidth > 0).length,
                 leader: document.querySelector('.start-leader__plaque')?.textContent || null,
                 leaderPortrait: (() => { const img = document.querySelector('.start-leader__portrait img'); return !!img && img.complete && img.naturalWidth > 0 && img.getAttribute('src')?.includes('Portrait_gabriele_d_annunzio.png'); })(),
                 leaderFrame: (() => { const f = document.querySelector('.start-leader__frame'); return !!f && getComputedStyle(f).backgroundImage.includes('leader_frame.png'); })(),
                 columns: (() => { const f = document.querySelector('.start-force')?.getBoundingClientRect(), l = document.querySelector('.start-leader')?.getBoundingClientRect(), d = document.querySelector('.start-difficulty')?.getBoundingClientRect(); return !!f && !!l && !!d && f.right <= l.left && l.right <= d.left; })(),
                 removedTextVisible: /意大利卡尔纳罗摄政 · 1920|史实起点|52 000 人|史实线：|史料与致谢|史料基线：/.test(document.querySelector('.stage-full')?.textContent || '') };
      })()`);
      if (boot.booted || boot.bootErr) break;
      await sleep(250);
    }
    console.log('启动检查:', JSON.stringify(boot));
    if (!boot.booted || boot.bootErr) problems.push('BOOT: ' + (boot.bootErr || 'start screen did not load'));
    if (boot.removedTextVisible || !boot.columns) problems.push('START: 开局布局异常');
    if (boot.force !== '军团' || boot.forces !== 3 || boot.lockedForces !== 2 || boot.emblems !== 3)
      problems.push('START: 阵营数量、徽章或默认选择错误');
    if (!boot.leader?.includes('邓南遮') || !boot.leaderPortrait || !boot.leaderFrame)
      problems.push('START: 领袖姓名、肖像或相框错误');
    const modes = { historical: '史实', open: '普通', sandbox: '沙盒' };
    if (boot.modes.length !== Object.keys(modes).length || Object.entries(modes).some(([id, name]) =>
        !boot.modes.some(m => m.id === id && m.name === name && m.selected === String(id === 'historical'))))
      problems.push('START: 三档难度或默认史实模式错误');
    await shot('01-start.png');

    /* The Autonomists and the Socialists are modelled but locked: they must still
       be on screen (the roster shows the whole spectrum) and must not be
       selectable, and clicking one must leave the Legion selected. */
    for (const [id, name, filename] of [['AUT', '自治党', '01-start-aut.png'], ['PSI', '社会党', '01-start-psi.png']]) {
      const probe = await evalJs(`(() => {
        const pick = document.querySelector('.start-force__pick[data-party="${id}"]');
        if (!pick) return { missing: true };
        const emblem = pick.querySelector('.start-force__emblem');
        const before = document.querySelector('.start-force__pick.is-on .start-force__name')?.textContent || '';
        pick.click();
        return { disabled: pick.disabled === true, locked: pick.classList.contains('is-locked'),
                 label: pick.querySelector('.start-force__name')?.textContent || '',
                 emblemLoaded: !!emblem && emblem.complete && emblem.naturalWidth > 0,
                 before, after: document.querySelector('.start-force__pick.is-on .start-force__name')?.textContent || '' };
      })()`);
      console.log(`   锁定席位 ${id} (${name}):`, JSON.stringify(probe));
      if (probe.missing || !probe.disabled || !probe.locked) problems.push('START: ' + name + ' must be shown as locked');
      if (!probe.label?.includes(name) || !probe.label.includes('尚未开放'))
        problems.push('START: ' + name + ' 缺少阵营名称或锁定说明');
      if (!probe.emblemLoaded) problems.push('START: ' + name + ' emblem must still render while locked');
      if (probe.before !== probe.after || !probe.after.includes('军团')) {
        problems.push('START: clicking locked ' + name + ' must not change the selected force');
      }
      await shot(filename);
    }

    for (const id of ['open', 'sandbox', 'historical']) {
      await clickVisible('.start-difficulty [data-difficulty="' + id + '"]');
      const selected = await evalJs(`[...document.querySelectorAll('.start-difficulty [aria-pressed="true"]')].map(b=>b.dataset.difficulty)`);
      if (selected.length !== 1 || selected[0] !== id) problems.push('START: 无法选中' + modes[id]);
    }
    for (const width of [960, 768, 390, 320]) {
      await viewport(width);
      await checkWidth('开局 ' + width + 'px', '.stage-full__in, .splash__copy, .splash__t, .start-force__pick, .start-leader__details, .start-difficulty__choices, .start-difficulty .pick');
      const layout = await evalJs(`(() => {
        // At narrow widths the decorative desktop frame no longer backs the text.
        const panels = [...document.querySelectorAll('.splash > .frame:not(.splash__art), .start-setup .frame')];
        const choices = document.querySelector('.start-difficulty__choices');
        const buttons = [...choices.querySelectorAll('.pick')].map(el => el.getBoundingClientRect());
        const rows = new Set(buttons.map(b => Math.round(b.top))).size;
        return {
          backed: panels.length === 4 && panels.every(el => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'),
          rows, gapBelow: choices.getBoundingClientRect().bottom - buttons.at(-1).bottom
        };
      })()`);
      if (!layout.backed) problems.push('START: ' + width + 'px 开局文字缺少底色');
      if (layout.rows !== (width <= 700 ? 3 : 1) || layout.gapBelow < -1 || layout.gapBelow > 24)
        problems.push('START: ' + width + 'px 难度按钮被截断或有多余空行');
      await evalJs(`document.querySelector('.start-setup').scrollIntoView({block:'start', behavior:'instant'})`);
      await shot('01-start-' + width + '.png');
    }
    await viewport(1680, 1100);
    await evalJs('window.scrollTo(0, 0)');

    // 2. 开始游戏
    await clickVisible('.start-play-btn');
    await sleep(900);
    await evalJs(`document.querySelector('.super-event__button')?.click()`);
    await sleep(120);
    await shot('02a-event.png');
    const eventNavigation = await evalJs(`!!document.querySelector('.inline-event .opt') &&
      !!document.querySelector('.navbtn[data-tab="azioni"][aria-current="page"]:enabled') &&
      document.querySelectorAll('.navbtn:enabled').length === 1 && !!document.querySelector('.app[inert] .action-table') &&
      document.querySelector('.event-sheet__header h1')?.textContent==='进军' &&
      document.querySelector('.event-sheet__header time')?.textContent==='1919 年 9 月 12 日' &&
      getComputedStyle(document.querySelector('.event-sheet'),'::before').borderImageSource.includes('event_window_carnaro_greige.png')`);
    if (!eventNavigation) problems.push('GAME: pending events must keep only Actions selected and enabled');
    // A touch preview can be cancelled without resolving the decision.
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true, maxTouchPoints:1});
    await evalJs(`document.querySelector('.inline-event .opt:enabled').click()`);
    await sleep(100);
    const touchPreview = await evalJs(`(() => {
      const dialog=document.querySelector('dialog.event-inspect[open]');
      const count=dialog?.querySelectorAll('.effect-float__line').length;
      const bg=dialog && getComputedStyle(dialog).backgroundColor;
      dialog?.querySelector('.effect-float__heading button').click();
      return count>0 && bg==='rgb(251, 244, 226)';
    })()`);
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await sleep(100);
    if (!touchPreview || !await evalJs(`!document.querySelector('.event-inspect') && !!document.querySelector('.event-sheet')`))
      problems.push('GAME: touch preview must allow cancelling the choice');
    // Resolve the decisions before inspecting the action table.
    let evCount = 0;
    for (let i = 0; i < 8; i++) {
      const ok = await evalJs(`(() => {
        const major=document.querySelector('.super-event__button');
        if(major){major.click();return 'acknowledge';}
        const choice=document.querySelector('.inline-event .opt:not(:disabled)');
        if(choice){choice.click();return 'opt';}
        const m = document.querySelector('.scrim.show .modal');
        if (!m) return false;
        // 事件看板 → 点第一条待决事件
        const row = m.querySelector('.evrow.is-current:not([disabled])') || m.querySelector('.evrow:not([disabled])');
        if (row) { row.click(); return 'board'; }
        // 决策弹窗 → 选第一个可用项
        const o = [...m.querySelectorAll('button.opt')].find(b => !b.disabled);
        if (o) { o.click(); return 'opt'; }
        // 兜底关闭
        const close = [...m.querySelectorAll('.btn')].find(b => b.textContent.trim() === '关闭');
        if (close) { close.click(); return 'close'; }
        return false;
      })()`);
      if (!ok) break;
      if (ok === 'opt') evCount++;
      await sleep(650);
    }
    console.log('已解决初始事件数:', evCount);
    await evalJs(`document.querySelector('.super-event__button')?.click()`);
    await sleep(120);
    await shot('02-game.png');

    const g1 = await evalJs(`(() => {
      const t = document.querySelector('.resbar');
      return { hasTopbar: !!t, stats: [...document.querySelectorAll('.resslot')].map(s=>s.textContent.trim().slice(0,30)),
               leftPanels: document.querySelectorAll('.col--l .frame').length,
               rightPanels: document.querySelectorAll('.col--r .frame').length,
               nav: [...document.querySelectorAll('.navbtn')].map(t=>t.getAttribute('data-tab')),
               tagArtwork: getComputedStyle(document.querySelector('.navbtn')).backgroundImage.includes('tag_header.png') };
    })()`);
    console.log('主界面:', JSON.stringify(g1));
    if (g1.nav.join(',') !== 'azioni,mappa,crisi,economia,arengo,diplomazia,leggi,popolazione' || !g1.tagArtwork)
      problems.push('GAME: eight tag-header navigation tabs are missing or misordered');
    if (!evCount || !await evalJs(`!!document.querySelector('.app:not([inert]) .action-table') &&
        !!document.querySelector('.navbtn[data-tab="azioni"].is-on') && !document.querySelector('.navbtn:disabled') &&
        !!document.querySelector('.agenda-done > div')`))
      problems.push('GAME: resolving the final decision must restore Actions and the list of resolved events');

    // Use a state with every active spirit to catch clipped values and ensure
    // the numbers shown by the side panel match the selector output.
    const spiritFixture = await evalJs(`(() => {
      const F=window.Fiume, s=F.Engine.createState('1919-09','historical',91);
      Object.assign(s.laws,{orario:2,lavoro:3,ordine:2,portofranco:2,lingua:2,scuola:2});
      Object.assign(s.flags,{charter_promulgated:true,worker_control:true,smuggle:true});
      const wrap=document.createElement('div'); wrap.id='spirit-fixture'; wrap.className='col col--r';
      wrap.style.cssText='position:fixed;z-index:8500;top:20px;right:20px;width:360px;max-height:calc(100vh - 40px);overflow:auto;background:#17120f';
      wrap.appendChild(F.UI.SidePanel.spiritsBlock(s)); document.body.appendChild(wrap);
      wrap.querySelector('.sec__hd').click();
      const rows=[...wrap.querySelectorAll('.spirit__effect')].map(x=>({label:x.querySelector('.spirit__label')?.textContent,value:x.querySelector('.spirit__v')?.textContent,clipped:x.scrollWidth>x.clientWidth+2}));
      return {count:wrap.querySelectorAll('.spirit').length,markerCount:wrap.querySelectorAll('.spirit__marker').length,rows};
    })()`);
    console.log('国家精神数值:', JSON.stringify(spiritFixture));
    if (spiritFixture.count !== 7 || spiritFixture.markerCount !== 2 ||
        spiritFixture.rows.some(x => x.clipped || !/[+−]\d/.test(x.value || '')) ||
        !spiritFixture.rows.some(x => x.label === '救济支出' && x.value === '+6.0 K£/半月'))
      problems.push('SPIRITS: numeric effects or layout are incorrect');
    await shot('02d-national-spirits.png');
    await evalJs(`document.querySelector('#spirit-fixture')?.remove()`);

    // The same preview overlay serves an inline historical event and a card
    // menu. Exercise real pointer movement: the panel should track X while
    // staying attached directly below the hovered choice.
    const eventFixture = await evalJs(`(() => {
      const F=window.Fiume, s=F.Engine.createState('1919-09','historical',7);
      s.currentEvent='ev_1919_09_marcia';
      const wrap=document.createElement('div'); wrap.id='effect-preview-fixture';
      wrap.className='inline-event';
      wrap.style.cssText='position:fixed;z-index:8500;top:30px;left:50%;transform:translateX(-50%)';
      wrap.appendChild(F.Views.eventModal(s,{resolveEvent:function(){}}));
      document.body.appendChild(wrap);
      const r=wrap.querySelector('.event-sheet').getBoundingClientRect();
      const o=wrap.querySelector('button.opt').getBoundingClientRect();
      return {sheetWidth:r.width, x:o.left+45, x2:o.left+145, y:o.top+o.height/2, bottom:o.bottom};
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: eventFixture.x, y: eventFixture.y });
    await sleep(100);
    const eventHover1 = await evalJs(`(() => { const e=document.querySelector('.effect-float'); const r=e.getBoundingClientRect();
      return {shown:getComputedStyle(e).display!=='none', left:r.left, top:r.top,
        paper:getComputedStyle(e).backgroundColor==='rgb(251, 244, 226)' &&
          getComputedStyle(e).borderColor==='rgb(43, 33, 24)' &&
          getComputedStyle(e.querySelector('.effect-float__line')).fontSize==='11.5px',
        sourceHidden:getComputedStyle(document.querySelector('#effect-preview-fixture .opt__p')).display==='none'}; })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: eventFixture.x2, y: eventFixture.y });
    await sleep(100);
    const eventHover2 = await evalJs(`document.querySelector('.effect-float').getBoundingClientRect().left`);
    if (eventFixture.sheetWidth > 822 || !eventHover1.shown || !eventHover1.paper || !eventHover1.sourceHidden ||
        Math.abs(eventHover1.top - eventFixture.bottom - 4) > 2 || eventHover2 < eventHover1.left + 45)
      problems.push('16:9 事件宽度或鼠标跟随效果预览错误');
    await shot('02b-event-hover.png');

    // Leave room to scroll the sheet in either direction and force the
    // first Persia choice's effects to overflow the remaining viewport.
    const longChoice = await evalJs(`(() => {
      const F=window.Fiume, s=F.Engine.createState('1919-09','historical',7);
      s.currentEvent='ev_1919_10_persia';
      const wrap=document.querySelector('#effect-preview-fixture');
      wrap.replaceChildren(F.Views.eventModal(s,{resolveEvent(){}}));
      const sheet=wrap.querySelector('.event-sheet__narrative'), option=wrap.querySelector('button.opt');
      sheet.style.maxHeight='190px';
      sheet.scrollTop=sheet.scrollHeight-sheet.clientHeight-40;
      wrap.style.top=wrap.offsetTop+innerHeight-option.getBoundingClientRect().bottom-200+'px';
      const r=option.getBoundingClientRect(), next=wrap.querySelectorAll('button.opt')[1].getBoundingClientRect();
      return {x:r.left+r.width/2, y:r.top+r.height/2, panelY:r.bottom+50, page:sheet.scrollTop,
        nextX:next.left+20, nextY:next.top+next.height/2};
    })()`);
    await sleep(100);
    async function previewInput(x, y, deltaY) {
      await cdp.send('Input.dispatchMouseEvent', deltaY
        ? { type:'mouseWheel', x, y, deltaX:0, deltaY } : { type:'mouseMoved', x, y });
      await sleep(150);
      return evalJs(`(() => {
        const e=document.querySelector('.effect-float'), sheet=document.querySelector('#effect-preview-fixture .event-sheet__narrative');
        const r=e.getBoundingClientRect();
        return { visible:r.height>0, scroll:e.scrollTop, page:sheet.scrollTop, top:r.top,
          lastVisible:e.lastElementChild.getBoundingClientRect().bottom<=r.bottom };
      })()`);
    }
    const firstPreview = await previewInput(longChoice.x, longChoice.y);
    const scrolled = await previewInput(longChoice.x, longChoice.y, 1000);
    await previewInput(longChoice.x, longChoice.panelY);
    const atEnd = await previewInput(longChoice.x, longChoice.panelY, 120);
    const atStart = await previewInput(longChoice.x, longChoice.panelY, -1000);
    if (firstPreview.lastVisible || !scrolled.lastVisible || scrolled.scroll <= 0 ||
        !atEnd.lastVisible || atStart.scroll !== 0 ||
        [scrolled, atEnd, atStart].some(p => !p.visible || p.page !== longChoice.page || p.top !== firstPreview.top))
      problems.push('事件长效果预览滚动失败或带动了事件正文');
    await previewInput(longChoice.x, longChoice.y, 1000);
    const nextPreview = await previewInput(longChoice.nextX, longChoice.nextY);
    if (!nextPreview.visible || nextPreview.scroll !== 0 || nextPreview.top === firstPreview.top)
      problems.push('切换选项时效果预览未重置');
    await previewInput(longChoice.x, longChoice.y-160);
    const outside = await previewInput(longChoice.x, longChoice.y-160, -100);
    if (outside.visible || outside.page >= longChoice.page) problems.push('移出效果预览后无法滚动事件正文');
    await evalJs(`document.querySelector('#effect-preview-fixture')?.remove()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });

    const cardFixture = await evalJs(`(() => {
      const F=window.Fiume, s=F.Engine.createState('1919-09','historical',7);
      s.pendingCard='az_legione_finanziaria'; s.hand=['az_legione_finanziaria'];
      const node=F.Views.cardModal(s,{resolveCardOption:function(){}});
      node.id='effect-card-fixture'; document.body.appendChild(node);
      const o=node.querySelector('button.opt').getBoundingClientRect();
      return {x:o.left+45,y:o.top+o.height/2,bottom:o.bottom};
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cardFixture.x, y: cardFixture.y });
    await sleep(100);
    const cardHover = await evalJs(`(() => { const e=document.querySelector('.effect-float'), r=e.getBoundingClientRect();
      return {shown:getComputedStyle(e).display!=='none', top:r.top,
        sourceHidden:getComputedStyle(document.querySelector('#effect-card-fixture .opt__p')).display==='none'}; })()`);
    if (!cardHover.shown || !cardHover.sourceHidden || Math.abs(cardHover.top - cardFixture.bottom - 4) > 2)
      problems.push('卡牌效果预览未接在选项下方');
    await shot('02c-card-hover.png');
    await evalJs(`document.querySelector('#effect-card-fixture')?.remove()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });

    // Exercise the advisor flow through React, including store updates and
    // callbacks on all three seats. Restore the original test save afterward.
    const advisorProblemsStart = problems.length;
    await evalJs(`(() => {
      const F=window.Fiume;
      F.Sel.Save.save(F.Sel.Save.load('auto'),4);
      const s=F.Engine.createState('1919-09','historical',7);
      s.currentEvent=null; s.phase='action'; s.ap=2; s.arms=0;
      s.advisors.active=['keller','carli','grossich'];
      F.Sel.Save.save(s,'auto');
    })()`);
    async function resumeFixture() {
      await cdp.send('Page.reload');
      await sleep(700);
      for (let attempt=0; attempt<30; attempt++) {
        const resumed=await evalJs(`(() => {
          const b=[...document.querySelectorAll('.scrim.show button')].find(b=>b.textContent.trim()==='继续');
          if(!b) return false; b.click(); return true;
        })()`);
        if(resumed) { await sleep(180); return; }
        await sleep(150);
      }
      throw new Error('Fixture resume dialog did not appear');
    }
    await resumeFixture();
    for (const width of [1680, 1280, 960, 390]) {
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:false});
      await evalJs(`document.querySelector('.advslots').scrollIntoView({block:'center'})`);
      await sleep(220);
      const advisorCards=await evalJs(`(() => {
        const cards=[...document.querySelectorAll('.advslot--full')];
        const frame=document.querySelector('.advslots').closest('.frame'),r=frame.getBoundingClientRect();
        const slot=document.querySelector('.slot').getBoundingClientRect();
        const aligned=[...document.querySelectorAll('.advslots > *')].every(card=>{
          const b=card.getBoundingClientRect();
          return Math.abs(b.width-slot.width)<1 && Math.abs(b.height-slot.height)<1;
        });
        return {aligned,cards:cards.map(card=>{
          const portrait=card.querySelector('.advslot__portrait'),img=portrait.querySelector('img');
          return {name:card.querySelector('.advslot__n')?.textContent,faction:card.querySelector('.advslot__f')?.textContent,
            portraitShare:portrait.getBoundingClientRect().height/card.getBoundingClientRect().height,
            loaded:img?.complete&&img.naturalWidth>0,biography:!!card.querySelector('.advslot__bio'),
            clipped:card.scrollWidth>card.clientWidth+2};
        }),clip:{x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1},
          overflow:document.documentElement.scrollWidth>innerWidth+2};
      })()`);
      console.log('顾问卡片 '+width+'px:',JSON.stringify(advisorCards.cards));
      if(!advisorCards.aligned) problems.push('ADVISORS: '+width+'px advisor seats and deck must match hand slots');
      if(advisorCards.cards.length!==3||advisorCards.overflow||advisorCards.cards.some(c=>!c.name||!c.faction||!c.loaded||c.biography||c.clipped||c.portraitShare<.6))
        problems.push('ADVISORS: '+width+'px portrait cards must show readable names/factions, prominent images and no inline biography');
      await shot('02h-advisor-cards-'+width+'.png',advisorCards.clip);
    }
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:1680,height:1100,deviceScaleFactor:1,mobile:false});
    await evalJs(`(() => {const F=window.Fiume,s=F.Sel.Save.load('auto');s.advisors.active=['keller','carli','micheletti'];F.Sel.Save.save(s,'auto');})()`);
    await resumeFixture();
    await evalJs(`document.querySelectorAll('.advslot--full')[0].click()`);
    await sleep(160);
    const advisorOpen=await evalJs(`(() => {
      const F=window.Fiume,s=F.Sel.Save.load('auto'),m=document.querySelector('.modal--advisor');
      return {title:m?.querySelector('.modal__ttl').textContent,count:m?.querySelectorAll('.opt--advisor').length,
        ap:s.ap,last:s.advisors.lastAction,focus:document.activeElement?.className};
    })()`);
    if(advisorOpen.title!=='圭多·凯勒'||advisorOpen.count!==3||advisorOpen.ap!==2||advisorOpen.last!==-99||!advisorOpen.focus.includes('opt'))
      problems.push('ADVISORS: opening a seat must show its menu and focus a choice without spending AP');
    const advisorPointer=await evalJs(`(() => { const r=document.querySelector('.opt--advisor').getBoundingClientRect(); return {x:r.left+70,y:r.top+r.height/2}; })()`);
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...advisorPointer});
    await sleep(100);
    const advisorPreview=await evalJs(`(() => { const e=document.querySelector('.effect-float'); return getComputedStyle(e).display!=='none'&&e.textContent.includes('行动力 −1'); })()`);
    if(!advisorPreview) problems.push('ADVISORS: pointer hover must show the selected directive’s effects');
    await shot('02e-advisor-hover.png');
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await shot('02e-advisor-menu.png');
    await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
    await sleep(130);
    if(await evalJs(`!!document.querySelector('.modal--advisor')`)) problems.push('ADVISORS: Escape must close the menu');
    await evalJs(`document.querySelectorAll('.advslot--full')[1].click()`);
    await sleep(130);
    const secondAdvisor=await evalJs(`document.querySelector('.modal--advisor .modal__ttl')?.textContent`);
    if(secondAdvisor!=='马里奥·卡利') problems.push('ADVISORS: the second seat opens the wrong advisor');
    await evalJs(`document.querySelector('.modal--advisor .modal__ft .btn--primary').click()`);
    await sleep(100);
    await evalJs(`document.querySelectorAll('.advslot--full')[2].click()`);
    await sleep(130);
    const militaryMenu=await evalJs(`(() => { const m=document.querySelector('.modal--advisor'),o=m.querySelectorAll('.opt--advisor');
      return {title:m.querySelector('.modal__ttl').textContent,count:o.length,locked:o[0].disabled,reason:o[0].querySelector('.opt__lock')?.textContent,other:o[1].disabled}; })()`);
    if(militaryMenu.title!=='彼得罗·米凯莱蒂'||militaryMenu.count!==2||!militaryMenu.locked||!militaryMenu.reason?.includes('6')||militaryMenu.other)
      problems.push('ADVISORS: the military advisor must show an arms requirement without blocking his other directive');
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:false});
    await sleep(160);
    const advisorMobile=await evalJs(`(() => { const m=document.querySelector('.modal--advisor'),r=m.getBoundingClientRect();
      return {left:r.left,right:r.right,overflow:m.scrollWidth>m.clientWidth+2||m.querySelector('.modal__bd').scrollWidth>m.querySelector('.modal__bd').clientWidth+2}; })()`);
    if(advisorMobile.left<0||advisorMobile.right>392||advisorMobile.overflow) problems.push('ADVISORS: 390px menu has horizontal overflow');
    await shot('02f-advisor-mobile.png');
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:1680,height:1100,deviceScaleFactor:1,mobile:false});
    await evalJs(`document.querySelector('.modal--advisor .modal__ft .btn--primary').click()`);
    await sleep(100);
    await evalJs(`document.querySelectorAll('.advslot--full')[0].click()`);
    await sleep(100);
    await evalJs(`document.querySelectorAll('.modal--advisor .opt--advisor')[1].click()`);
    await sleep(160);
    const advisorUsed=await evalJs(`(() => {const s=window.Fiume.Sel.Save.load('auto'); return {ap:s.ap,last:s.advisors.lastAction,log:s.log.at(-1).zh,closed:!document.querySelector('.modal--advisor')};})()`);
    if(advisorUsed.ap!==1||advisorUsed.last!==0||advisorUsed.log!=='圭多·凯勒：侦察封锁线'||!advisorUsed.closed)
      problems.push('ADVISORS: selecting a directive must execute that choice, spend 1 AP and close the menu');
    await evalJs(`document.querySelectorAll('.advslot--full')[1].click()`);
    await sleep(100);
    const sharedCooldown=await evalJs(`(() => {
      const m=document.querySelector('.modal--advisor'), clock=m.querySelector('.advisor-clock');
      return [...m.querySelectorAll('.opt--advisor')].every(o=>o.disabled) &&
        clock?.textContent.includes('6 回合') && clock.textContent.includes('12 月上半月') &&
        clock.querySelectorAll('.advisor-clock__steps i').length===6 && !clock.querySelector('.is-filled');
    })()`);
    if(!sharedCooldown) problems.push('ADVISORS: cooling advisors must remain inspectable and show the shared cooldown');
    await shot('02g-advisor-cooldown.png');
    await evalJs(`document.querySelector('.advisor-menu__fire').click()`);
    await sleep(120);
    const advisorFired=await evalJs(`(() => {const s=window.Fiume.Sel.Save.load('auto');return !s.advisors.active.includes('carli')&&s.advisors.lastAction===0&&document.querySelectorAll('.advslot--empty').length===1&&!document.querySelector('.modal--advisor');})()`);
    if(!advisorFired) problems.push('ADVISORS: dismissal must free the seat without resetting cooldown');
    const inertSlots=await evalJs(`(() => {
      const seat=document.querySelector('.advslot--empty');
      seat.click();
      return seat.tabIndex<0 && !seat.matches('button,[role=button]') &&
        seat.textContent.trim()==='III' && !document.querySelector('.advslot__status') &&
        [...document.querySelectorAll('.advslot__seat')].map(el=>el.textContent).join(',')==='I 在任,II 在任' &&
        [...document.querySelectorAll('.slot--empty')].every(el=>!el.textContent.trim());
    })()`);
    await sleep(100);
    if(!inertSlots || await evalJs(`!!document.querySelector('.modal--roster')`))
      problems.push('ADVISORS: empty seats show only their numeral, occupied seats have ribbons, hand slots stay blank');
    // Compare the printed cards with the current game, including all four filters.
    async function checkRoster(filter, lang, columns) {
      const label = '顾问名册 ' + lang + ' ' + filter + ' ' + columns + '列';
      await checkWidth(label, '.modal--roster, .roster-toolbar, .roster-tabs, .modal--roster .advisor-clock, .modal--roster .modal__bd, .roster-card, .roster-identity, .roster-name, .roster-faction, .roster-card__caption, .roster-card__bio');
      const roster = await evalJs(`(async () => {
        const F=window.Fiume, m=document.querySelector('.modal--roster'), lang=m.lang;
        const list=F.Sel.advisors(F.Sel.Save.load('auto'));
        const groups={
          unlocked:list.filter(a=>a.active || a.unlocked), assigned:list.filter(a=>a.active),
          candidates:list.filter(a=>!a.active && a.unlocked), locked:list.filter(a=>!a.active && !a.unlocked)
        };
        const tabs=[...m.querySelectorAll('[data-filter]')], filter=m.querySelector('[aria-pressed=true]').dataset.filter;
        const cards=[...m.querySelectorAll('.roster-card')];
        await Promise.all(cards.map(c=>c.querySelector('img')?.decode().catch(()=>{})));
        const matched=cards.every(c=>{
          const a=groups[filter].find(a=>a.id===c.dataset.advisor), pic=c.querySelector('img');
          const ribbon=c.querySelector('.advslot__seat'), name=c.querySelector('strong');
          const tag=c.querySelector('.roster-faction'), bio=c.querySelector('.roster-card__bio');
          const print=c.querySelector('.roster-identity'), range=document.createRange();
          range.selectNodeContents(bio);
          const lines=[...range.getClientRects()], first=lines[0], last=lines.at(-1);
          const r=pic?.getBoundingClientRect(), n=name.getBoundingClientRect(), f=tag.getBoundingClientRect();
          const color=document.createElement('span').style;
          color.color=a?.factionColor;
          return a && pic?.naturalWidth && Math.abs(pic.offsetWidth/pic.offsetHeight-.75)<.02 &&
            getComputedStyle(pic).filter===(filter==='locked'?'grayscale(1)':'none') &&
            getComputedStyle(print,'::after').backgroundImage.includes('roster_paperclip.svg') &&
            pic.offsetWidth>=${columns===3 ? 100 : 83} && n.top>=r.bottom-3 && Math.abs(n.left+n.right-r.left-r.right)<16 &&
            first.left>=r.right && f.top>=n.bottom && Math.abs(f.left+f.right-r.left-r.right)<16 &&
            getComputedStyle(tag).color===color.color &&
            lines.every(line=>line.top>=f.bottom || line.bottom<=f.top || line.left>=f.right) &&
            Math.max(last.bottom,f.bottom)<=c.querySelector('.roster-card__meta').getBoundingClientRect().top &&
            name.textContent===a[lang] && bio.textContent===a.bio[lang] &&
            tag.textContent===(lang==='zh'?a.factionZh:a.factionIt) &&
            (a.active ? ribbon?.textContent.trim().startsWith(F.Core.roman(a.seat)+' ') : !ribbon);
        });
        const size={viewport:innerWidth, width:m.offsetWidth, height:m.offsetHeight,
          card:cards[0]?.offsetWidth, portrait:cards[0]?.querySelector('img')?.offsetWidth};
        return {lang,filter,matched,size, rowsize:getComputedStyle(m.querySelector('.roster-grid')).gridTemplateColumns.split(' ').length,
          compact:innerWidth<=1100 || (size.width<=Math.min(innerWidth*.92,1200) &&
            size.height<=Math.min(innerHeight*.88,800) && size.card<=375),
          counts:tabs.length===4 && tabs.every(b=>+b.querySelector('b').textContent===groups[b.dataset.filter].length)
            && cards.length===groups[filter].length && new Set(cards.map(c=>c.dataset.advisor)).size===cards.length,
          cooling:m.querySelectorAll('.advisor-clock.is-cooling .advisor-clock__steps i').length===6};
      })()`);
      if(filter==='unlocked') console.log(label, roster.size);
      if(roster.filter!==filter || roster.lang!==lang || roster.rowsize!==columns || !roster.counts || !roster.matched || !roster.cooling || !roster.compact)
        problems.push(label + ' 名片、状态或冷却异常 ' + JSON.stringify(roster));
    }
    await clickVisible('.advdeck');
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await checkRoster('unlocked', 'zh', 3);
    await shot('02i-advisor-roster.png');
    const venturiColor=await evalJs(`getComputedStyle(document.querySelector('.roster-card[data-advisor="hostventuri"] .roster-faction')).color`);
    await clickVisible('.roster-card[data-advisor="hostventuri"]');
    if (!await evalJs(`document.querySelector('.roster-file h3')?.textContent==='乔瓦尼·奥斯蒂·文图里' &&
      document.querySelector('.roster-file .roster-profile .roster-faction')?.textContent==='法西斯派' &&
      getComputedStyle(document.querySelector('.roster-file .roster-faction')).color===${JSON.stringify(venturiColor)} &&
      document.querySelectorAll('.roster-file__option').length===2 && !!document.querySelector('.roster-hire:enabled')`))
      problems.push('ADVISORS: 文图里的档案、派系、指令或任命按钮有误');
    await shot('02i-roster-hostventuri.png');
    await clickVisible('.roster-file__back');
    for (const filter of ['assigned','candidates','locked']) {
      await clickVisible('.roster-tabs [data-filter="'+filter+'"]');
      await checkRoster(filter,'zh',3);
    }
    await shot('02i-roster-locked.png');
    await clickVisible('.roster-card[data-advisor="deambris"]');
    if (!await evalJs(`!!document.querySelector('.roster-hire:disabled') && document.querySelector('.roster-file__warning')?.textContent.includes('抵达阜姆') &&
      getComputedStyle(document.querySelector('.roster-file img')).filter==='grayscale(1)'`))
      problems.push('ADVISORS: a locked file must explain the condition and prevent hiring');
    await clickVisible('.roster-file__back');
    await checkRoster('locked','zh',3);
    await clickVisible('.roster-tabs [data-filter="unlocked"]');
    for (const [width,height,cols] of [[1280,768,3],[1101,720,3],[960,900,2],[844,390,2],[320,640,1],[390,900,1]]) {
      await viewport(width, height);
      await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
      await checkRoster('unlocked','zh',cols);
      await shot('02i-roster-zh-'+width+'.png');
      if (height < 500) {
        await clickVisible('.roster-card:last-child');
        if (!await evalJs(`document.querySelector('.modal--roster').scrollTop===0 && !!document.querySelector('.roster-file')`))
          problems.push('ADVISORS: landscape file must open at its heading');
        await clickVisible('.roster-file__back');
        if (!await evalJs(`document.querySelector('.modal--roster').scrollTop>0 && document.activeElement.matches('.roster-card:last-child')`))
          problems.push('ADVISORS: landscape roster lost its scroll position');
      }
    }
    const scrollBefore = await evalJs(`(() => {
      const bd=document.querySelector('.modal--roster .modal__bd');
      bd.scrollTop=bd.scrollHeight; return bd.scrollTop;
    })()`);
    await clickVisible('.roster-card:last-child');
    await checkWidth('顾问档案 390px', '.roster-file, .roster-file__identity, .roster-file__option');
    await shot('02i-roster-file-390.png');
    for (const type of ['keyDown','keyUp']) await cdp.send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape'});
    await sleep(120);
    if (!scrollBefore || !await evalJs(`document.activeElement.matches('.roster-card:last-child') &&
      Math.abs(document.querySelector('.modal--roster .modal__bd').scrollTop-${scrollBefore})<2`))
      problems.push('ADVISORS: Escape should restore the previous card and scroll position');
    await clickVisible('.roster-close');
    for (const lang of ['it','zh']) {
      await clickVisible('.settings-trigger');
      await clickVisible('.langbtn[data-language="' + lang + '"]');
      await clickVisible('.modal--set .modal__ft button');
      if (lang==='it') {
        await clickVisible('.advdeck');
        for (const [width,cols] of [[320,1],[1101,3],[1366,3]]) {
          await viewport(width);
          await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
          await checkRoster('unlocked',lang,cols);
          await shot('02i-roster-it-'+width+'.png');
        }
        await clickVisible('.roster-close');
      }
    }
    await viewport(1680,1100);
    await clickVisible('.advdeck');
    await clickVisible('.roster-card[data-advisor="carli"]');
    if(!await evalJs(`document.querySelector('.roster-file h3')?.textContent==='马里奥·卡利' && document.querySelectorAll('.advslot--full').length===2 &&
      getComputedStyle(document.querySelector('.roster-file img')).filter==='none'`))
      problems.push('ADVISORS: inspecting a candidate must not appoint them');
    await shot('02i-advisor-file.png');
    await clickVisible('.roster-hire');
    if(!await evalJs(`document.querySelectorAll('.advslot--full').length===3 && !document.querySelector('.advdeck').disabled &&
      document.querySelector('.advisor-clock').textContent.includes('6 回合')`))
      problems.push('ADVISORS: hiring must keep the roster openable and preserve the shared delay');
    // Old saves can still contain Blasich in a seat and retain his story flags.
    await evalJs(`(() => {
      const F=window.Fiume,s=F.Sel.Save.load('auto');
      s.advisors.active=['keller','blasich','carli']; s.flags.blasich_contact=true;
      F.Sel.Save.save(s,'auto');
    })()`);
    await resumeFixture();
    if (!await evalJs(`(() => {
      const F=window.Fiume, s=F.Sel.Save.load('auto');
      return s.advisors.active.join(',')==='keller,carli' && s.advisors.lastAction===0 && s.flags.blasich_contact &&
        !F.Sel.advisors(s).some(a=>a.id==='blasich') && document.querySelectorAll('.advslot--full').length===2 &&
        document.querySelector('.advslot--empty')?.textContent.trim()==='III';
    })()`)) problems.push('ADVISORS: removing Blasich should free his seat without resetting cooldown or story progress');
    // Keep the single-directive scenario even though the remaining advisors have two or three.
    await evalJs(`(() => {const a=window.Fiume.World.ADVISORS.find(a=>a.id==='keller'); a.actions=a.actions.slice(0,1);})()`);
    await clickVisible('.advslot--full');
    if(await evalJs(`document.querySelectorAll('.modal--advisor .opt--advisor').length!==1`)) problems.push('ADVISORS: a single directive must still open a menu');

    // Resolve the Persia through the event dispatcher. Check the same photo in
    // colour after it was checked in greyscale in the opening roster.
    const reachedPersia = await evalJs(`(() => {
      const F=window.Fiume, E=F.Engine;
      let s=E.createState('1919-09','historical',5);
      for(let i=0;i<40 && !s.ending;i++){
        if(s.flags.persia && !s.currentEvent) {
          F.Sel.Save.save(s,'auto');
          return true;
        }
        if(s.currentEvent) {
          const ev=E.EVENT_BY_ID[s.currentEvent];
          const option=ev.options.find(o=>!o.condition || o.condition(s));
          s=E.dispatch(s,{type:'RESOLVE_EVENT',optionId:option.id}).state;
        } else s=E.dispatch(s,{type:'ADVANCE'}).state;
      }
      return false;
    })()`);
    if (!reachedPersia) throw new Error('ADVISORS: 波斯号事件未解锁朱列蒂');
    await resumeFixture();
    await clickVisible('.advdeck');
    await clickVisible('.roster-card[data-advisor="giulietti"]');
    if (!await evalJs(`document.querySelector('.roster-file h3')?.textContent==='朱塞佩·朱列蒂' &&
        !!document.querySelector('.roster-hire:enabled') && getComputedStyle(document.querySelector('.roster-file img')).filter==='none'`))
      problems.push('ADVISORS: 朱列蒂解锁后应能任命并恢复彩色');
    await shot('02i-roster-giulietti.png');
    await clickVisible('.roster-file__back');
    await clickVisible('.roster-card[data-advisor="hostventuri"]');
    await clickVisible('.roster-hire');
    await clickVisible('.advslot--full');
    if (!await evalJs(`document.querySelector('.modal--advisor .modal__ttl')?.textContent==='乔瓦尼·奥斯蒂·文图里' &&
        document.querySelectorAll('.modal--advisor .opt--advisor:enabled').length===2`))
      problems.push('ADVISORS: 文图里受任后应能打开两项指令');
    await clickVisible('.modal--advisor .opt--advisor:enabled');
    if (!await evalJs(`window.Fiume.Sel.Save.load('auto').log.at(-1).zh==='乔瓦尼·奥斯蒂·文图里：拨付城防经费' &&
      !!document.querySelector('.advisor-clock.is-cooling')`))
      problems.push('ADVISORS: 文图里指令应写入日志并开始顾问团冷却');
    await evalJs(`(() => {const F=window.Fiume;F.Sel.Save.save(F.Sel.Save.load(4),'auto');})()`);
    await resumeFixture();

    console.log('顾问专项:', problems.length === advisorProblemsStart ? '双语名册、档案、筛选、任免、指令、AP、共享冷却与响应式布局全部通过 ✓' : problems.slice(advisorProblemsStart));
    if (process.env.FIUME_VERIFY_ADVISORS_ONLY) {
      const advisorProblems = [...new Set([
        ...problems.slice(advisorProblemsStart),
        ...problems.filter(p => /^(EXCEPTION:|CONSOLE\.|LOG:)/.test(p)),
      ])];
      advisorProblems.forEach(p => console.error(p));
      console.log('顾问截图目录: ' + OUT);
      cdp.close();
      process.exitCode = advisorProblems.length ? 1 : 0;
      return;
    }

    async function checkTopBar(width, sandbox) {
      await viewport(width, 1000);
      await evalJs('scrollTo(0,0)');
      const label = (sandbox ? '沙盒 ' : '史实 ') + width + 'px';
      const buttons = await evalJs(`[...document.querySelectorAll('.resbar__motto button')].map(b => ({
        settings:b.matches('.settings-trigger'), sandbox:b.matches('.sandbox-trigger'), enabled:!b.disabled
      }))`);
      if (buttons.length !== (sandbox ? 2 : 1) || !buttons.every(b=>b.enabled) ||
          !buttons.some(b=>b.settings) || buttons.some(b=>b.sandbox) !== sandbox)
        problems.push(label + ' 的设置或沙盒按钮不符 ' + JSON.stringify(buttons));
      await checkWidth(label + ' 顶栏', '.resbar, .resbar__motto, .resbar__motto button, .masthead__t');
      if (await evalJs('document.documentElement.scrollWidth > innerWidth + 2'))
        problems.push(label + ' 页面横向溢出');
      await shot((sandbox ? '02-sandbox-' : '02-game-') + width + '.png');
      await clickVisible('.settings-trigger');
      await checkWidth(label + ' 设置', '.modal--set .modal__bd, .setlang, .langbtn, .setbtn');
      await clickVisible('.modal--set .modal__ft button');
      if (sandbox) {
        await clickVisible('.sandbox-trigger');
        await clickVisible('.modal--sandbox .btn--primary');
      }
      if (await evalJs("!!document.querySelector('.scrim.show')")) problems.push(label + ' 弹窗未关闭');
    }

    for (const width of [1280, 960, 390]) await checkTopBar(width, false);
    // Slot 4 holds the untouched historical game from before the advisor fixtures.
    await evalJs(`(() => {
      const F=window.Fiume, s=F.Engine.createState('1919-09','sandbox',7);
      s.currentEvent=null; s.phase='action'; F.Sel.Save.save(s,'auto');
    })()`);
    await resumeFixture();
    for (const width of [1280, 960, 390]) await checkTopBar(width, true);
    await viewport(1680, 1100);
    await evalJs("window.Fiume.Sel.Save.save(window.Fiume.Sel.Save.load(4),'auto')");
    await resumeFixture();

    // Select every real tab and confirm the active page before saving its screenshot.
    const svgInfo = {};
    for (const key of g1.nav) {
      await clickVisible('.navbtn[data-tab="' + key + '"]');
      await sleep(300);
      const active = await evalJs("document.querySelector('.navbtn[aria-current=page]')?.dataset.tab");
      if (active !== key) problems.push('导航没有切换到 ' + key);
      await shot('03-tab-' + key + '.png');
      if (key === 'economia') {
        const readings = await evalJs(`({
          kpis:document.querySelectorAll('.eco-kpi').length,
          measures:document.querySelectorAll('.ecoport-grid .ecometric').length,
          budgets:document.querySelectorAll('.ecobudget').length
        })`);
        if (readings.kpis !== 4 || readings.measures !== 6 || readings.budgets !== 2)
          problems.push('经济指标或预算图表数量错误 ' + JSON.stringify(readings));

        for (const [width, lang] of [[1680,'zh'], [390,'zh'], [390,'it'], [320,'it'], [320,'zh']]) {
          await viewport(width, width === 1680 ? 1100 : 900);
          const label = '经济 ' + lang + ' ' + width + 'px';
          await clickVisible('.settings-trigger');
          await clickVisible('.langbtn[data-language="' + lang + '"]');
          const library = await evalJs(`(() => {
            const grid=document.querySelector('.modal--set .library .eco-formulas__grid');
            const fold=grid?.closest('details');
            if (!fold) return null;
            const groups=[...grid.children].map(g=>g.querySelectorAll('.eco-formula').length);
            const rows=[...grid.querySelectorAll('.eco-formula')];
            return {groups,open:fold.open,
              language:document.querySelector('.langbtn[aria-current=true]')?.dataset.language,
              income:grid.textContent.includes(window.Fiume.UI.T('lib.eco.incomeTax')),
              complete:rows.every(r=>r.querySelector('.eco-formula__math')?.textContent.trim() &&
                r.querySelector('.eco-formula__heading .num')?.textContent.trim())};
          })()`);
          if (!library || library.language !== lang || library.groups.join(',') !== '4,4,7' ||
              !library.income || !library.complete || !library.open)
            problems.push(label + ' 图书馆公式错误 ' + JSON.stringify(library));
          if (library) {
            // Chromium may retain the layout height of hidden <details> children.
            for (const open of [false, true]) {
              await clickVisible('.modal--set details:has(.library) > summary');
              const toggled = await evalJs(`(() => {
                const lib=document.querySelector('.library'), fold=lib.closest('details');
                return fold.open===${open} && lib.checkVisibility()===${open} &&
                  (fold.offsetHeight > fold.querySelector('summary').offsetHeight + 2)===${open};
              })()`);
              if (!toggled) problems.push(label + (open ? ' 图书馆无法展开' : ' 图书馆无法折叠'));
            }
            await checkWidth(label + ' 设置和公式', '.modal--set .modal__bd, .setlang, .langbtn, .setbtn, .library, .setfold__bd:has(.library), .eco-formula__heading, .eco-formula__math');
            await evalJs("document.querySelector('.library').scrollIntoView({block:'start'})");
            await shot('03-library-' + lang + '-' + width + '.png');
            const reached = await evalJs(`(() => {
              const grid=document.querySelector('.library .eco-formulas__grid');
              const last=[...grid.querySelectorAll('.eco-formula__math')].at(-1);
              if (!last) return false;
              last.scrollIntoView({block:'center',behavior:'instant'});
              const r=last.getBoundingClientRect();
              return last.contains(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2));
            })()`);
            if (!reached) problems.push(label + ' 无法滚动到最后一项经济公式');
          }
          await clickVisible('.modal--set .modal__ft button');
          await checkWidth(label, '.eco-dashboard, .eco-kpi, .eco-kpi__label, .eco-kpi__note, .ecobudgets, .ecobudget, .ecoleg, .ecoleg__k');
          await evalJs("document.querySelector('.eco-dashboard').scrollIntoView({block:'start'})");
          await shot('03-economy-' + lang + '-' + width + '.png');
          if (width === 320) {
            await evalJs("document.querySelector('.ecobudgets').scrollIntoView({block:'start'})");
            await shot('03-budget-' + lang + '-320.png');
          }
        }
        await viewport(1680, 1100);
        await evalJs('scrollTo(0,0)');
      }
      if (key === 'diplomazia') {
        const diplomacy = await evalJs(`(() => {
          const F=window.Fiume, state=F.Sel.Save.load('auto');
          const dip=F.Sel.diplo(state), forces=F.Sel.forze(state);
          const all=selector=>[...document.querySelectorAll(selector)];
          const countries=all('.relation-entry--state'), movements=all('.forze-pillar'), postures=all('.diplo-posture');
          const meterMatches=(el,value)=>el?.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')===String(Math.max(0,value));
          const beam=document.querySelector('.forze-entablature'), head=document.querySelector('.forze-pillar__head');
          return {
            countries:countries.length, movements:movements.length, postures:postures.length,
            groups:all('.diplo-relations__group').length,
            statesOK:countries.length===dip.list.length && dip.list.every(a=>
              meterMatches(countries.find(el=>el.dataset.actor===a.id),a.value)),
            forcesOK:movements.length===forces.front.length && forces.front.every(f=>
              meterMatches(movements.find(el=>el.dataset.force===f.id),f.value)),
            postureOK:postures.length===dip.postures.length && dip.postures.every(p=>
              postures.find(el=>el.dataset.posture===p.id)?.getAttribute('aria-pressed')===String(p.active)),
            meters:all('.diplo-dossier [role="meter"]').length,
            officerOK:meterMatches(beam, forces.officer.value) && !document.querySelector('.forze-relations__officer'),
            beamAbove:beam && head && head.getBoundingClientRect().top-beam.getBoundingClientRect().bottom>=15,
            selected:all('.forze-pillar[aria-pressed="true"]').length,
            current:all('.diplo-posture[aria-pressed="true"]').length
          };
        })()`);
        console.log('外交指标核对:', JSON.stringify(diplomacy));
        if (!diplomacy.statesOK || diplomacy.countries !== 7 || diplomacy.groups !== 3)
          problems.push('外交关系分组、国家或关系值不符');
        if (!diplomacy.forcesOK || diplomacy.movements !== 5 || diplomacy.selected !== 1 ||
            !diplomacy.officerOK || !diplomacy.beamAbove ||
            diplomacy.meters !== diplomacy.countries + diplomacy.movements + 1)
          problems.push('开局政治力量、军官团或外交刻度不符');
        if (!diplomacy.postureOK || diplomacy.postures !== 4 || diplomacy.current !== 1)
          problems.push('外交姿态或当前选择错误');
        await evalJs(`document.querySelector('.forze-pillar[data-force="sindacalisti"]').click()`);
        await sleep(120); // React applies the UI-only selection on the next render.
        const pillarSelection = await evalJs(`(() => {
          const target=document.querySelector('.forze-pillar[data-force="sindacalisti"]');
          return {selected:target.getAttribute('aria-pressed'),name:document.querySelector('.forze-dossier__identity strong')?.textContent,
            distance:document.querySelector('.forze-dossier__distance strong')?.textContent};
        })()`);
        console.log('政治力量详情选择:', JSON.stringify(pillarSelection));
        if (pillarSelection.selected !== 'true' || pillarSelection.name !== '意大利革命工团主义者' ||
            !pillarSelection.distance?.includes('还差')) problems.push('政治力量柱子的详情选择错误');
        await evalJs(`scrollTo(0,0)`);
        await shot('03-tab-diplomazia-pillars.png');
        const porticoClip = await evalJs(`(() => {const r=document.querySelector('.forze-relations').getBoundingClientRect();
          return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1};})()`);
        await shot('03-diplomazia-entablature.png',porticoClip);
        await evalJs(`document.querySelector('.forze-pillar[data-force="sindacalisti"]').focus()`);
        await cdp.send('Input.dispatchKeyEvent', {type:'keyDown',key:'ArrowLeft',code:'ArrowLeft'});
        await cdp.send('Input.dispatchKeyEvent', {type:'keyUp',key:'ArrowLeft',code:'ArrowLeft'});
        await sleep(120);
        const pillarKeyboard = await evalJs(`({selected:document.querySelector('.forze-pillar[aria-pressed="true"]')?.getAttribute('data-force'),focused:document.activeElement?.getAttribute('data-force')})`);
        if (pillarKeyboard.selected !== 'corradini' || pillarKeyboard.focused !== 'corradini')
          problems.push('政治力量柱子的键盘焦点或选择错误');
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false });
        await sleep(220);
        const diplomacyMobile = await evalJs(`(() => {
          const grid = document.querySelector('.diplo-relations-grid').getBoundingClientRect();
          const posture = document.querySelector('.diplo-postures').getBoundingClientRect();
          return { gridRight:grid.right, postureRight:posture.right,
            porticoRight:document.querySelector('.forze-portico').getBoundingClientRect().right,
            pillarsFit:[...document.querySelectorAll('.forze-pillar')].every(p=>p.scrollWidth<=p.clientWidth+2),
            // Check the frame and its text-bearing panels at mobile widths.
            beamFits:[...document.querySelectorAll('.forze-entablature,.forze-entablature__frieze,.forze-entablature__reading,.forze-entablature__inscription,.forze-entablature__meta')].every(p=>p.scrollWidth<=p.clientWidth+2),
            gridColumns:getComputedStyle(document.querySelector('.diplo-relations-grid')).gridTemplateColumns.split(' ').length,
            postureColumns:getComputedStyle(document.querySelector('.diplo-postures__grid')).gridTemplateColumns.split(' ').length };
        })()`);
        if (diplomacyMobile.gridRight > 392 || diplomacyMobile.postureRight > 392 ||
          diplomacyMobile.gridColumns !== 1 || diplomacyMobile.postureColumns !== 1 ||
          diplomacyMobile.porticoRight > 392 || !diplomacyMobile.pillarsFit || !diplomacyMobile.beamFits)
          problems.push('390px 外交关系或外交姿态布局溢出');
        await evalJs(`document.querySelector('.diplo-dossier')?.scrollIntoView({ block: 'start', behavior: 'instant' })`);
        await shot('03-tab-diplomazia-390.png');
        // The normal opening has five movements. Exercise narrow columns in both
        // languages before switching to the later six-movement fixture.
        for (const lang of ['it', 'zh']) {
          await clickVisible('.settings-trigger');
          await clickVisible('.langbtn[data-language="' + lang + '"]');
          await clickVisible('.modal--set .modal__ft button');
          const localized = await evalJs(`(() => {
            const cards=[...document.querySelectorAll('.diplo-posture')];
            return document.querySelector('.diplo-dossier').lang==='${lang}' &&
              cards.every(card=>card.querySelector('p')?.textContent.trim() &&
                ('${lang}'!=='it' || !/[一-龥]/.test(card.textContent)));
          })()`);
          if (!localized) problems.push('外交姿态语言错误 ' + lang);
          for (const width of [768, 390, 320]) {
            await viewport(width);
            await checkWidth('外交 ' + lang + ' ' + width + 'px',
              '.diplo-dossier, .diplo-column .banner, .diplo-posture, .forze-portico, .forze-pillar, .forze-pillar__head, .forze-pillar__monogram, .forze-dossier');
            await evalJs("document.querySelector('.forze-portico').scrollIntoView({block:'start'})");
            await shot('03-portico-' + lang + '-' + width + '.png');
          }
        }
        await viewport(390);
        // The visible scale starts at zero; a negative relationship keeps its
        // signed reading and an empty shaft without changing the game state.
        const pillarEdges = await evalJs(`(() => {
          const F=window.Fiume,s=F.Engine.createState('1919-09','historical',37);
          s.flags.comintern_door=true;
          Object.assign(s.forze,{fascisti:80,socialisti:-40,anarchici:0,comunisti:100,corradini:60,sindacalisti:79.5,forzearmate:60});
          const before=JSON.stringify(s),original=document.querySelector('.diplo-dossier');
          const node=F.Views.game(s,{tab:'diplomazia'},{}).querySelector('.diplo-dossier');
          window.__forzeOriginal=original; original.replaceWith(node);
          const read=id=>{const p=node.querySelector('.forze-pillar[data-force="'+id+'"]');
            return {value:p.querySelector('[role="meter"]').getAttribute('aria-valuenow'),
              reading:p.querySelector('.forze-pillar__head strong').textContent,
              height:parseFloat(p.querySelector('.forze-pillar__fill').style.height),
              bottom:parseFloat(p.querySelector('.forze-pillar__fill').style.bottom)};};
          const first=node.querySelector('.forze-pillar');first.focus();
          first.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
          return {count:node.querySelectorAll('.forze-pillar').length,negative:read('socialisti'),zero:read('anarchici'),
            maximum:read('comunisti'),atGate:node.querySelectorAll('.forze-pillar.is-at-gate').length,
            officer:{gate:node.querySelector('.forze-entablature').classList.contains('is-at-gate'),
              value:node.querySelector('.forze-entablature [role="meter"]').getAttribute('aria-valuenow'),
              width:parseFloat(node.querySelector('.forze-entablature__fill').style.width)},
            keyboard:node.querySelector('.forze-pillar[aria-pressed="true"]')?.getAttribute('data-force'),
            unchanged:JSON.stringify(s)===before,
            fits:[...node.querySelectorAll('.forze-pillar')].every(p=>p.scrollWidth<=p.clientWidth+2)};
        })()`);
        console.log('政治力量柱图边界:',JSON.stringify(pillarEdges));
        if (pillarEdges.count !== 6 || pillarEdges.negative.value !== '0' || pillarEdges.negative.reading !== '−40.0' ||
          pillarEdges.negative.height !== 0 || pillarEdges.negative.bottom !== 0 ||
          pillarEdges.zero.height !== 0 || pillarEdges.maximum.height !== 100 ||
          pillarEdges.atGate !== 2 || !pillarEdges.officer.gate || pillarEdges.officer.value !== '60' ||
          pillarEdges.officer.width!==60 ||
          pillarEdges.keyboard !== 'socialisti' || !pillarEdges.unchanged || !pillarEdges.fits)
          problems.push('政治力量柱图的负值、零点、达标线、键盘选择或六派布局错误');
        await evalJs(`document.querySelector('.forze-relations')?.scrollIntoView({block:'start',behavior:'instant'})`);
        await shot('03-tab-diplomazia-six-390.png');
        const porticoMobileClip = await evalJs(`(() => {const r=document.querySelector('.forze-relations').getBoundingClientRect();
          return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1};})()`);
        await shot('03-diplomazia-entablature-390.png',porticoMobileClip);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1100, deviceScaleFactor: 1, mobile: false });
        await evalJs(`scrollTo(0,0)`);
        await sleep(150);
        await shot('03-tab-diplomazia-six.png');
        await evalJs(`(() => {document.querySelector('.diplo-dossier').replaceWith(window.__forzeOriginal);delete window.__forzeOriginal;})()`);
      }
      if (key === 'leggi') {
        const lawOverview = await evalJs(`(() => ({
          harp: !!document.querySelector('.harp-panel svg'),
          strings: document.querySelectorAll('.harp-panel button[title*="弦："]').length,
          nodes: document.querySelectorAll('.harp-panel button[title*="· 等级 "]').length,
          levels: document.querySelectorAll('.law-course__item').length,
          current: document.querySelectorAll('.law-course__item--current').length,
          title: document.querySelector('.law-dossier h2')?.textContent
        }))()`);
        if (!lawOverview.harp || lawOverview.strings !== 11 || lawOverview.nodes !== 42 ||
          lawOverview.levels !== 4 || lawOverview.current !== 1 ||
          lawOverview.title !== '选举法' ||
          await evalJs(`document.querySelectorAll('.law-frieze__req').length`) !== 0)
          problems.push('法律页竖琴面板、弦数或默认等级路径显示错误');
        await evalJs(`(() => {
          const b = Array.from(document.querySelectorAll('.harp-panel button'))
            .find(x => (x.getAttribute('title') || '').startsWith('第 VII 弦'));
          if (b) b.click();
        })()`);
        await sleep(300);
        const lawSelection = await evalJs(`(() => ({
            title: document.querySelector('.law-dossier h2')?.textContent,
            levels: document.querySelectorAll('.law-course__item').length,
            stances: document.querySelectorAll('.law-stance').length,
            eyebrow: document.querySelector('.law-dossier__eyebrow')?.textContent
        }))()`);
        if (lawSelection.title !== '劳动保障' || lawSelection.levels !== 4 || lawSelection.stances !== 0 ||
          !/第 7 弦/.test(lawSelection.eyebrow || ''))
          problems.push('点击琴弦后条款档案未更新');
        await shot('03-tab-leggi-selected.png');
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false });
        await sleep(250);
        const lawMobileOverflow = await evalJs(`document.documentElement.scrollWidth > window.innerWidth + 2`);
        if (lawMobileOverflow) problems.push('390px 法律页面有横向溢出');
        await evalJs(`document.querySelector('.harp-panel')?.scrollIntoView({ block: 'start', behavior: 'instant' })`);
        await sleep(100);
        await shot('03-tab-leggi-390.png');
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1100, deviceScaleFactor: 1, mobile: false });
      }
      if (key === 'crisi') {
        const crisis = await evalJs(`(() => ({
          meters:document.querySelectorAll('.crisis-hourglass[role="meter"]').length,
          charts:document.querySelectorAll('.crisis-axis svg').length,
          oldBars:document.querySelectorAll('.crisis-axis .bar').length,
          milestones:document.querySelectorAll('.crisis-axis__milestone').length,
          next:document.querySelectorAll('.crisis-axis__next').length,
          layout:[...document.querySelectorAll('.crisis-axis')].every(axis=>{
            const glass=axis.querySelector('.crisis-hourglass').getBoundingClientRect(),
              row=axis.querySelector('.crisis-axis__title-row').getBoundingClientRect(),
              value=axis.querySelector('.crisis-axis__value').getBoundingClientRect();
            return value.top>=row.top && value.bottom<=row.bottom+1 &&
              [...axis.querySelectorAll('.crisis-axis__milestone')].every(m=>m.getBoundingClientRect().left>glass.right);
          }),
          curved:[...document.querySelectorAll('.crisis-hourglass__outline')].every(p=>p.getAttribute('d').includes('C')),
          values:[...document.querySelectorAll('.crisis-hourglass')].map(m=>({min:m.getAttribute('aria-valuemin'),max:m.getAttribute('aria-valuemax'),value:m.getAttribute('aria-valuenow')}))
        }))()`);
        if(crisis.meters!==2 || crisis.charts!==2 || crisis.oldBars!==0 || crisis.milestones!==8 ||
          crisis.next!==0 || !crisis.layout || !crisis.curved ||
          crisis.values.some(m=>m.min!=='0'||m.max!=='100')) problems.push('危机沙漏、右侧里程碑、标题读数或旧提示移除错误');
        await evalJs(`scrollTo(0,0)`);
        const clip = await evalJs(`(() => {const r=document.querySelector('.crisis-pair').getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1};})()`);
        await shot('03-crisis-hourglasses.png',clip);
        // Multiple history samples must not bring the removed sparklines back.
        // Check actual chamber areas at every milestone and both endpoints.
        let chamberArea;
        for(const pressure of [0,25,50,75,100]) {
          const edge = await evalJs(`(() => {
            const F=window.Fiume,s=F.Engine.createState('1919-09','historical',41);
            s.order.coup=${pressure};s.order.subversion=100-${pressure};
            s.series.coup=[5,10,20,${pressure}];s.series.subversion=[0,30,70,100-${pressure}];
            if(${pressure}===50)s.order.coupMilestones=['i25','i50'];
            const before=JSON.stringify(s),temp=F.Views.game(s,{tab:'crisi'},{});
            const pair=temp.querySelector('.crisis-pair');
            function area(poly){const str=poly.getAttribute('points').trim();if(!str)return 0;
              const pts=str.split(/\\s+/).map(p=>p.split(',').map(Number));
              return Math.abs(pts.reduce((sum,p,i)=>{const q=pts[(i+1)%pts.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;}
            return {unchanged:JSON.stringify(s)===before,charts:pair.querySelectorAll('svg').length,
              passed:pair.querySelectorAll('.crisis-axis__milestone.is-passed').length,
              next:pair.querySelectorAll('.crisis-axis__next').length,
              fills:[...pair.querySelectorAll('.crisis-hourglass')].map(m=>{const a=area(m.querySelector('.crisis-hourglass__sand--upper')),b=area(m.querySelector('.crisis-hourglass__sand--lower'));
                return {pressure:Number(m.getAttribute('aria-valuenow')),ratio:b/(a+b),total:a+b};})};
          })()`);
          console.log('危机沙漏边界 '+pressure+':',JSON.stringify(edge));
          if(chamberArea===undefined)chamberArea=edge.fills[0].total;
          if(!edge.unchanged || edge.charts!==2 || edge.next!==0 ||
            edge.fills.some(f=>Math.abs(f.ratio-f.pressure/100)>1e-6 || Math.abs(f.total-chamberArea)>1e-5) ||
            (pressure===50 && edge.passed!==2)) problems.push('沙漏沙量比例、历史节点或状态隔离错误：'+pressure);
        }
        // A representative pair also shows the reached milestone treatment.
        await evalJs(`(() => {
          const F=window.Fiume,s=F.Engine.createState('1919-09','historical',41);
          s.order.coup=50;s.order.subversion=75;
          s.order.coupMilestones=['i25','i50'];s.order.subversionMilestones=['s25','s50','s75'];
          window.__crisisOriginal=document.querySelector('.crisis-pair');
          window.__crisisOriginal.replaceWith(F.Views.game(s,{tab:'crisi'},{}).querySelector('.crisis-pair'));
        })()`);
        await shot('03-crisis-hourglasses-milestones.png',clip);
        await evalJs(`document.querySelector('.crisis-pair').replaceWith(window.__crisisOriginal);delete window.__crisisOriginal;`);
        await cdp.send('Emulation.setDeviceMetricsOverride', {width:390,height:900,deviceScaleFactor:1,mobile:false});
        await sleep(180);
        const mobileCrisis = await evalJs(`(() => {const pair=document.querySelector('.crisis-pair');return {
          right:pair.getBoundingClientRect().right,columns:getComputedStyle(pair).gridTemplateColumns.split(' ').length,
          fits:[...pair.querySelectorAll('.crisis-axis__instrument')].every(x=>x.scrollWidth<=x.clientWidth+2),
          layout:[...pair.querySelectorAll('.crisis-axis')].every(axis=>{
            const glass=axis.querySelector('.crisis-hourglass').getBoundingClientRect();
            return axis.querySelectorAll('.crisis-axis__milestone').length===4 &&
              [...axis.querySelectorAll('.crisis-axis__milestone')].every(m=>m.getBoundingClientRect().left>glass.right);
          })};})()`);
        if(mobileCrisis.right>392 || mobileCrisis.columns!==1 || !mobileCrisis.fits || !mobileCrisis.layout) problems.push('390px 危机沙漏或右侧里程碑布局溢出');
        await evalJs(`document.querySelector('.crisis-pair').scrollIntoView({block:'start',behavior:'instant'})`);
        await shot('03-tab-crisi-390.png');
        await cdp.send('Emulation.setDeviceMetricsOverride', {width:1680,height:1100,deviceScaleFactor:1,mobile:false});
      }
      svgInfo[key] = await evalJs(`(() => ({
        parlSeats: document.querySelectorAll('.parl__seat').length,
        mapPolys: document.querySelectorAll('g.mp').length,
        markers: document.querySelectorAll('g.mk').length,
        svgs: document.querySelectorAll('.board svg').length,
        texts: document.querySelectorAll('.col .banner').length
      }))()`);
    }
    console.log('图表:', JSON.stringify(svgInfo));
    if (!svgInfo.mappa || !svgInfo.mappa.mapPolys) problems.push('地图未渲染多边形');
    await evalJs(`(() => { const b=document.querySelector('.navbtn[data-tab="mappa"]'); if(b)b.click(); })()`);
    await sleep(200);
    const zoomBefore = await evalJs(`document.querySelector('.mapcanvas svg')?.getAttribute('viewBox')`);
    await evalJs(`document.querySelector('.mapcanvas__zoom')?.click()`);
    await sleep(150);
    const zoomCheck = await evalJs(`(() => {
      const map=document.querySelector('.mapcanvas svg');
      const context=!!document.querySelector('.mapcanvas .context-place');
      return { after:map?.getAttribute('viewBox'), context };
    })()`);
    console.log('地图缩放:', JSON.stringify(zoomCheck));
    if (!zoomBefore || zoomBefore === zoomCheck.after || !zoomCheck.context) problems.push('地图缩放或周边地名未生效');
    const periodLayers = await evalJs(`(() => {
      const view=window.Fiume.MapView;
      const first=view.render({date:{y:1919,m:9,d:12}});
      const later=view.render({date:{y:1921,m:6,d:1}});
      return {coastPoints:window.FIUME_GEO_COAST?.shoreline?.length,
        shs1919:!!first.querySelector('.context-territory--shs'),
        italy1921:!!later.querySelector('.context-territory--italy')};
    })()`);
    if (periodLayers.coastPoints < 900 || !periodLayers.shs1919 || !periodLayers.italy1921)
      problems.push('精密海岸或 1921 年卡斯塔夫控制区切换未生效');
    await evalJs(`(() => { const m=document.querySelector('.mapcanvas svg'); const r=m.getBoundingClientRect();
      m.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-120,
        clientX:r.left+r.width*.72,clientY:r.top+r.height*.55})); })()`);
    await sleep(150);
    const wheelAfter = await evalJs(`document.querySelector('.mapcanvas svg')?.getAttribute('viewBox')`);
    if (wheelAfter === zoomCheck.after) problems.push('地图滚轮缩放未生效');
    await evalJs(`document.querySelector('g.mp[data-id="srdoci"]')?.dispatchEvent(new MouseEvent('click', { bubbles:true }))`);
    await sleep(150);
    const districtSelected = await evalJs(`document.querySelector('.district-detail')?.textContent.includes('瑟尔多齐')`);
    if (!districtSelected) problems.push('缩放后地图地区点选未生效');
    

    // Play on the action table only after each overlay has been resolved.
    // Event sheets and major moments live outside the card menu's scrim.
    async function resolveDecisions() {
      for (let i = 0; i < 24; i++) {
        const clicked = await evalJs(`(() => {
          const choice = document.querySelector('.super-event__button') ||
            document.querySelector('.scrim.show .modal button.opt:enabled') ||
            document.querySelector('.inline-event button.opt:enabled');
          if (!choice) return false;
          choice.click();
          return true;
        })()`);
        if (!clicked) return;
        await sleep(80);
      }
      throw Error('事件或卡牌选择未能结束');
    }
    async function advanceTurn() {
      await resolveDecisions();
      for (let k = 0; k < 4; k++) {
        const played = await evalJs(`(() => {
          const button = document.querySelector('.action-table .deck:enabled') ||
            document.querySelector('.slot--full .btn:enabled');
          if (!button) return false;
          button.click();
          return true;
        })()`);
        if (!played) break;
        await sleep(80);
        await evalJs(`document.querySelector('.deckrow:enabled')?.click()`);
        await resolveDecisions();
      }
      const before = await evalJs(`(() => {
        const b = document.querySelector('.app:not([inert]) .agenda-panel button.btn--primary:enabled');
        if (!b) return null;
        const turn = window.Fiume.Sel.Save.load('auto').turn;
        b.click();
        return turn;
      })()`);
      await sleep(120);
      await resolveDecisions();
      return await evalJs(`!!document.querySelector('.ending__t')`) ||
        (before !== null && await evalJs(`window.Fiume.Sel.Save.load('auto').turn`) > before);
    }
    await evalJs(`document.querySelector('.navbtn[data-tab="azioni"]')?.click()`);
    await sleep(150);
    for (let m = 0; m < 10; m++) {
      if (!await advanceTurn()) { problems.push('GAME: 未能在事件结束后推进半个月'); break; }
      if (await evalJs(`!!document.querySelector('.ending__t')`)) break;
    }
    const g2 = await evalJs(`(() => ({
      date: (document.querySelector('.resbar__d1')||{}).textContent,
      ending: !!document.querySelector('.ending__t'),
      endingTitle: (document.querySelector('.ending__t')||{}).textContent || null,
      traffic: window.Fiume.Sel.Save.load('auto')?.economy?.traffic ?? null,
      coup: window.Fiume.Sel.Save.load('auto')?.order?.coup ?? null,
      logLines: document.querySelectorAll('.logline').length
    }))()`);
    console.log('推进后:', JSON.stringify(g2));
    await shot('04-advanced.png');

    // React settings and save manager must remain interactive after the migration.
    const settingsOpened = await evalJs(`(() => { const b=document.querySelector('.settings-trigger'); if (!b) return false; b.click(); return true; })()`);
    await sleep(120);
    const savesOpened = await evalJs(`(() => { const b=[...document.querySelectorAll('.setbtn')].find(x=>x.textContent.includes('存档')); if (!b) return false; b.click(); return true; })()`);
    await sleep(120);
    const saved = await evalJs(`(() => { const b=document.querySelector('.save-list .opt:nth-child(2) button:first-child'); if (!b) return false; b.click(); return true; })()`);
    await sleep(120);
    const loaded = await evalJs(`(() => { const b=document.querySelector('.save-list .opt:nth-child(2) button:nth-child(2)'); if (!b || b.disabled) return false; b.click(); return true; })()`);
    const saveFlow = settingsOpened && savesOpened && saved && loaded ? 'ok' : 'failed';
    console.log('设置与存档:', saveFlow);
    if (saveFlow !== 'ok') problems.push('SAVE FLOW: ' + saveFlow);
    await sleep(400);

    // 5. 从设置打开关于与史料
    await clickVisible('.settings-trigger');
    await clickVisible('.setbtn[data-action="about"]');
    if (!await evalJs(`!!document.querySelector('.modal--wide a[href$="img/manifest.json"]')`))
      problems.push('关于与史料缺少来源链接');
    await shot('05-about.png');
    await clickVisible('.modal--wide .modal__ft button');

    // 6. 跑到结局（快速模式只验证前述关键交互）
    if (!process.env.FIUME_VERIFY_QUICK) {
    let reachedEnding = false;
    for (let m = 0; m < 270; m++) {
      if (await evalJs(`!!document.querySelector('.ending__t')`)) { reachedEnding = true; break; }
      if (!await advanceTurn()) break;
    }
    const g3 = await evalJs(`(() => ({
      ending: !!document.querySelector('.ending__t'),
      title: (document.querySelector('.ending__t')||{}).textContent || null,
      tag: (document.querySelector('.ending__tag')||{}).textContent || null,
      turn: window.Fiume.Sel.Save.load('auto')?.turn ?? null,
      date: (() => { const d=window.Fiume.Sel.Save.load('auto')?.date; return d ? d.y+'-'+d.m : null; })()
    }))()`);
    console.log('结局:', JSON.stringify(g3));
    if (g3.ending) { await shot('06-ending.png'); reachedEnding = true; }
    if (!reachedEnding) problems.push('连续推进未能到达结局');
    }

    cdp.close();
  } catch (e) {
    problems.push('HARNESS: ' + e.message);
    console.error(e);
  } finally {
    try { chrome.kill(); } catch (e) {}
    try { preview.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('\n=== 问题清单 ===');
  if (!problems.length) console.log('无控制台错误 / 异常 ✓');
  else problems.slice(0, 40).forEach(p => console.log(' · ' + p));
  console.log('截图目录: ' + OUT);
  process.exit(problems.length ? 1 : 0);
})();
