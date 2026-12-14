// Optional Windows debug/WebView2 regression. See docs/architecture/development.md.
// The test temporarily changes display preferences and restores them in finally.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const rapid = process.argv.includes('--rapid');
const cycles = rapid ? 32 : 16;
let traceSession;
const animationData = [];
(async () => {
    let b;
    for (let i = 0; i < 40; i++) {
        try {
            b = await chromium.connectOverCDP('http://127.0.0.1:9222');
            break;
        }
        catch {
            await new Promise(r => setTimeout(r, 250));
        }
    }
    if (!b)
        throw Error('CDP unavailable');
    const p = b.contexts()[0].pages()[0];
    p.setDefaultTimeout(10000);
    await p.waitForSelector('.popover-shell');
    await p.evaluate(async () => { const { getCurrentWindow } = await import('/node_modules/.vite/deps/@tauri-apps_api_window.js'); window.__testWindow = getCurrentWindow(); await (await import("/node_modules/.vite/deps/@tauri-apps_api_core.js")).invoke("set_tray_test_mode", { enabled: true }); Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); window.dispatchEvent(new Event('focus')); });
    let saved;
    try {
        saved = await p.evaluate(async () => ({ panels: await (await import('/src/services/trayPanels.ts')).getTrayPanels(), widgets: await (await import('/src/services/trayWidgets.ts')).getTrayWidgets() }));
        fs.mkdirSync('tmp', { recursive: true });
        fs.writeFileSync('tmp/tray-canvas-preferences-backup.json', JSON.stringify(saved));
        await p.evaluate(async () => { await (await import('/src/services/trayPanels.ts')).setTrayPanels({ left: false, right: false, summaryPinned: false }); const s = await import('/src/services/trayWidgets.ts'); const v = await s.getTrayWidgets(); await s.setTrayWidgets({ widgets: v.widgets.map(w => ({ ...w, enabled: w.id === 'growth' })) }); });
        // Load preferences without losing the native test window's geometry.
        await p.reload();
        await p.waitForSelector('.popover-shell');
        await p.evaluate(async () => { const { getCurrentWindow } = await import('/node_modules/.vite/deps/@tauri-apps_api_window.js'); window.__testWindow = getCurrentWindow(); await (await import("/node_modules/.vite/deps/@tauri-apps_api_core.js")).invoke("set_tray_test_mode", { enabled: true }); Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); window.dispatchEvent(new Event('focus')); });
        await p.waitForTimeout(600);
        const native = () => p.evaluate(async () => ({ position: await window.__testWindow.innerPosition(), size: await window.__testWindow.innerSize(), focused: await window.__testWindow.isFocused(), visible: await window.__testWindow.isVisible() }));
        const before = await native();
        assert.equal(before.visible, true, "native test window must be visible");
        if (process.argv.includes('--trace')) {
            traceSession = await b.newBrowserCDPSession();
            traceSession.on('Tracing.dataCollected', v => { for (const e of v.value)
                if (e.name === 'Animation' && e.args?.data)
                    animationData.push(e.args.data); });
            await traceSession.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', options: 'record-as-much-as-possible' });
        }
        await p.evaluate(() => { window.__samples = []; window.__sampling = true; let prior; function sample(t) { const r = document.querySelector('.popover-main').getBoundingClientRect(); const s = document.querySelector('.popover-shell').getBoundingClientRect(); window.__samples.push({ x: r.x, bottom: r.bottom, w: r.width, dt: prior === undefined ? 0 : t - prior, left: s.left, right: s.right, top: s.top, height: s.height }); prior = t; if (window.__sampling)
            requestAnimationFrame(sample); } requestAnimationFrame(sample); });
        for (let i = 0; i < cycles; i++) {
            const label = ['활동 통계', '시스템 메트릭', '위젯 서랍', '위젯 서랍', '시스템 메트릭', '활동 통계'][i % 6];
            await p.getByRole('button', { name: label, exact: true }).evaluate(el => el.click());
            await p.waitForTimeout(rapid ? (i % 4 === 0 ? 35 : 90) : 600);
        }
        await p.waitForTimeout(700);
        const after = await native();
        const result = await p.evaluate(() => { window.__sampling = false; const a = window.__samples; const xs = a.map(x => x.x), ys = a.map(x => x.bottom), ds = a.map(x => x.dt).filter(x => x > 0).sort((a, b) => a - b); return { frames: a.length, mainXDrift: Math.max(...xs) - Math.min(...xs), mainBottomDrift: Math.max(...ys) - Math.min(...ys), mainWidths: [...new Set(a.map(x => x.w))], minShellLeft: Math.min(...a.map(x => x.left)), maxShellRight: Math.max(...a.map(x => x.right)), medianFrameMs: ds[Math.floor(ds.length * .5)], p95FrameMs: ds[Math.floor(ds.length * .95)], meanFrameMs: ds.reduce((a, b) => a + b, 0) / ds.length, longFrames: ds.filter(d => d > 35).length, bodyBackground: getComputedStyle(document.body).backgroundColor, error: document.querySelector('.tray-layout-error')?.textContent ?? null }; });
        assert.equal(after.visible, true);
        assert.deepEqual({ position: after.position, size: after.size }, { position: before.position, size: before.size }, 'native window position and size must not change');
        assert.ok(result.mainXDrift < .1, JSON.stringify(result));
        assert.ok(result.mainBottomDrift < .1, JSON.stringify(result));
        assert.deepEqual(result.mainWidths, [318]);
        assert.equal(result.bodyBackground, 'rgba(0, 0, 0, 0)');
        assert.equal(result.error, null);
        assert.ok(result.minShellLeft >= 0);
        assert.ok(result.maxShellRight <= before.size.width + 1);
        if (traceSession) {
            const done = new Promise(r => traceSession.once('Tracing.tracingComplete', r));
            await traceSession.send('Tracing.end');
            await done;
            result.compositorFailureProperties = [...new Set(animationData.flatMap(e => e.unsupportedProperties || []))];
            assert.ok(!result.compositorFailureProperties.includes("clip-path"), "tray mask must not fail compositor animation");
        }
        console.log(JSON.stringify({ nativeBefore: before, nativeAfter: after, transitions: cycles, ...result }));
    }
    finally {
        if (saved)
            await p.evaluate(async (s) => { await (await import('/src/services/trayPanels.ts')).setTrayPanels(s.panels); await (await import('/src/services/trayWidgets.ts')).setTrayWidgets(s.widgets); clearInterval(window.__testShow); await (await import("/node_modules/.vite/deps/@tauri-apps_api_core.js")).invoke("set_tray_test_mode", { enabled: false }); }, saved);
        await p.reload().catch(() => { });
        await b.close();
    }
})().catch(e => { console.error(e); process.exit(1); });
