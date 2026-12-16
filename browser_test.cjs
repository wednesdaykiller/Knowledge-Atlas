// Optional end-to-end suite. A fresh private directory and ephemeral port per run.
const {
    chromium
} = require('playwright');
const assert = require('node:assert/strict');
const {
    spawn
} = require('node:child_process');
const {
    once
} = require('node:events');
const fs = require('node:fs'),
    path = require('node:path'),
    os = require('node:os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-check-'));
const server = spawn('python3', ['-B', 'app.py', '--port', '0', '--no-browser', '--data', path.join(tmp, 'test.json')], {
    cwd: __dirname
});
server.stderr.pipe(process.stderr);
(async () => {
    let browser;
    try {
        const [raw] = await once(server.stdout, 'data');
        const url = raw.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
        browser = await chromium.launch({
            channel: 'chrome',
            headless: true
        });
        const p = await browser.newPage({
            viewport: {
                width: 1440,
                height: 900
            },
            acceptDownloads: true
        });
        const errors = [];
        p.setDefaultTimeout(5000);
        p.on('pageerror', err => errors.push(err.message));
        p.on('dialog', async d => {
            await d.accept()
        });
        const click = s => p.locator(s).first().click();
        const fill = (s, t) => p.fill(s, t);
        const button = t => p.getByRole('button', {
            name: t,
            exact: true
        }).first().click();
        const state = async () => await (await p.request.get(url + 'api/export')).json();
        const count = async n => p.waitForFunction(n => document.querySelectorAll('.node').length === n, n);
        const shot = async name => {
            await p.waitForTimeout(450);
            if (process.env.ATLAS_CAPTURE === '1') await p.screenshot({
                path: path.join(__dirname, 'screenshots', name + '.png')
            })
        };
        const save = async () => {
            await click('#form button[type=submit]');
            await p.waitForSelector('#dialog', {
                state: 'hidden'
            })
        };
        const imported = async file => {
            await click('#import');
            await p.setInputFiles('#file', file);
            await save()
        };
        const post = async action => {
            const done = p.waitForResponse(r => r.url().endsWith('/api/action') && r.request().method() === 'POST');
            await action();
            assert.equal((await done).status(), 200);
            await p.waitForTimeout(150)
        };
        await p.goto(url);
        await count(65);
        console.log('Chrome', browser.version());
        const initial = await state();
        assert.equal(initial.edges.length, 100);
        await shot('01-global');
        console.log('PASS 全局图 65 / 100');
        await click('[data-id=ka013] .core');
        await shot('02-details');
        await button('1 跳');
        await count(10);
        await shot('03-local');
        await button('2 跳');
        assert.ok(await p.locator('.node').count() > 10);
        await button('全局');
        await count(65);
        console.log('PASS 详情、一跳与两跳切换');
        await click('#home');
        await click('#analysis');
        assert.match(await p.innerText('#form'), /1 个无向连通分量/);
        await shot('04-statistics');
        await click('#close');
        await p.locator('#legend button').filter({
            hasText: '英语学习'
        }).click();
        await count(4);
        await fill('#search', '测试集调参');
        await click('#results button');
        await count(65);
        assert.equal(await p.innerText('#details h3'), '机器学习');
        await post(() => p.selectOption('#details select', '学习中'));
        await p.reload();
        await count(65);
        assert.equal((await state()).nodes[12].mastery, '学习中');
        console.log('PASS 统计、学科筛选、跨学科笔记搜索、掌握度持久化');
        await p.mouse.move(700, 420);
        await p.mouse.wheel(0, -240);
        await p.waitForTimeout(350);
        assert.notEqual(await p.innerText('#percent'), '100%');
        const transform = () => p.getAttribute('#viewport', 'transform');
        const oldView = await transform();
        await p.mouse.move(280, 200);
        await p.mouse.down();
        await p.mouse.move(315, 235, {
            steps: 5
        });
        await p.mouse.up();
        assert.notEqual(await transform(), oldView);
        await click('#reset');
        const box = await p.locator('[data-id=ka001] .core').boundingBox();
        const x = box.x + box.width / 2,
            y = box.y + box.height / 2;
        await post(async () => {
            await p.mouse.move(x, y);
            await p.mouse.down();
            await p.mouse.move(x + 39, y + 12, {
                steps: 6
            });
            await p.mouse.up()
        });
        await p.reload();
        await count(65);
        assert.ok((await state()).nodes[0].x > initial.nodes[0].x);
        console.log('PASS 缩放、平移、适应画布、节点拖动后刷新');
        await click('#add');
        await fill('#name', '自动化样例');
        await fill('#cat', '测试学科');
        await fill('#definition', '样例定义');
        await save();
        await count(66);
        await button('编辑');
        await fill('#name', '样例修改');
        await save();
        assert.equal(await p.innerText('#details h3'), '样例修改');
        await button('添加关系');
        await fill('#label', '第一条');
        await save();
        await click('[title="修改关系"]');
        await fill('#label', '修订关系');
        await p.selectOption('#target', 'ka002');
        await save();
        assert.equal((await state()).edges.at(-1).label, '修订关系');
        await post(() => click('[title="删除关系"]'));
        assert.equal((await state()).edges.length, 100);
        await post(() => button('删除'));
        await count(65);
        console.log('PASS 知识点与关系增删改');
        const download = p.waitForEvent('download');
        await click('#export');
        let backup = path.join(tmp, 'backup.json');
        await (await download).saveAs(backup);
        assert.deepEqual(JSON.parse(fs.readFileSync(backup)), await state());
        await imported(path.join(__dirname, 'demo.ipynb'));
        await count(70);
        await shot('05-notebook');
        await fill('#search', 'IPO 程序设计方法');
        await click('#results button');
        await button('1 跳');
        await count(5);
        await shot('06-ipo');
        await click('#home');
        await imported(path.join(__dirname, 'demo.ipynb'));
        await count(70);
        await imported(path.join(__dirname, 'evaluation.md'));
        await count(74);
        assert.equal((await state()).edges.length, 109);
        await imported(backup);
        await count(65);
        assert.deepEqual(await state(), JSON.parse(fs.readFileSync(backup)));
        console.log('PASS Notebook 重复导入、Markdown、JSON 下载与完整恢复');
        await p.setViewportSize({
            width: 390,
            height: 844
        });
        await click('#menu');
        await p.locator('#legend button').filter({
            hasText: '英语学习'
        }).click();
        await count(4);
        assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
        await click('[data-id=ka062] .core');
        assert.equal(await p.innerText('#details h3'), '英语学习');
        assert.deepEqual(errors, []);
        console.log('PASS 窄屏筛选与详情、无未捕获页面错误');
    } finally {
        if (browser) await browser.close();
        server.kill('SIGINT');
        fs.rmSync(tmp, {
            recursive: true,
            force: true
        })
    }
})().catch(e => {
    console.error(e);
    process.exitCode = 1
});
