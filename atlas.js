'use strict';
const $ = id => document.getElementById(id),
    ns = 'http://www.w3.org/2000/svg';
let data = {
        nodes: [],
        edges: [],
        stats: {}
    },
    selected = null,
    category = null,
    query = '',
    pos = Object.create(null),
    view = {
        x: 0,
        y: 0,
        k: 1
    },
    drag = null,
    timer, depth = 0,
    base = 1,
    busy = false,
    labels = 'auto',
    glow = true;
const fixed = new Map(Object.entries({
    'Python 程序设计': '#52d8c1',
    '人工智能': '#b39aff',
    '机器学习': '#72adff',
    '深度学习': '#928aff',
    '计算机视觉': '#54c6fc',
    '脑机接口': '#ff9da3',
    '神经科学': '#e792e7',
    'EEG 信号处理': '#ffbc83',
    'Few-shot Learning': '#72e1e1',
    '工商管理': '#efaf69',
    '战略管理': '#ffdb77',
    '政治学': '#ef8bb8',
    '历史学': '#bdabf9',
    '英语学习': '#9ddd91'
}));
const color = c => fixed.get(c) || 'hsl(' + ([...c].reduce((v, x) => v * 31 + x.codePointAt(0), 0) >>> 0) % 360 + ' 70% 72%)';
const icons = {
    menu: 'M3 5h18M3 12h18M3 19h18',
    search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
    upload: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
    download: 'M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5',
    network: 'M14.5 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M22 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M10.5 7l-5 8.5m8-8.5 5 8.5M7 18h10',
    stats: 'M4 20V11M12 20V4M20 20V8',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3Q12 12 12 14m0 3h.01',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19',
    sliders: 'M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    x: 'M6 6l12 12M18 6 6 18',
    fit: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
    edit: 'M4 16l13-13 4 4-13 13-5 1zM14 6l4 4',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};

function el(tag, text, cls) {
    let e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e
}

function svgEl(tag, attrs) {
    let e = document.createElementNS(ns, tag);
    for (let [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e
}

function button(text, fn, cls) {
    let b = el('button', text, cls);
    b.type = 'button';
    b.onclick = fn;
    return b
}

function field(label, id, kind = 'input', value = '') {
    let f = $('form'),
        l = el('label', label);
    l.htmlFor = id;
    let input = el(kind);
    input.id = id;
    if (kind === 'input') input.type = 'text';
    input.value = value;
    f.append(l, input);
    return input
}

function selectField(label, id, value) {
    let s = field(label, id, 'select');
    for (let n of data.nodes) {
        let o = el('option', n.name + ' · ' + n.category);
        o.value = n.id;
        s.append(o)
    }
    if (value) s.value = value;
    return s
}

function icon(key) {
    const s = svgEl('svg', {
        viewBox: '0 0 24 24',
        class: 'icon',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': key === 'stats' ? 2.6 : 1.7,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': true
    });
    s.append(svgEl('path', {
        d: icons[key]
    }));
    return s
}
document.querySelectorAll('[data-icon]').forEach(e => e.prepend(icon(e.dataset.icon)));

function tool(key, title, fn) {
    let b = button('', fn);
    b.append(icon(key));
    b.title = title;
    b.setAttribute('aria-label', title);
    return b
}

function notify(t) {
    if ($('dialog').open && $('error')) {
        $('error').textContent = t;
        return
    }
    $('toast').textContent = t;
    $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => $('toast').hidden = true, 3400)
}
let byId = new Map(),
    adj = new Map(),
    hubs = new Set(),
    shown = [],
    shownIds = new Set();
const get = i => byId.get(i);

function indexGraph() {
    byId = new Map(data.nodes.map(n => [n.id, n]));
    adj = new Map(data.nodes.map(n => [n.id, new Set()]));
    for (let e of data.edges) {
        adj.get(e.source).add(e.target);
        adj.get(e.target).add(e.source)
    }
    const heads = new Map();
    for (let n of data.nodes) {
        let prev = heads.get(n.category);
        if (!prev || adj.get(prev).size < adj.get(n.id).size) heads.set(n.category, n.id)
    }
    hubs = new Set(heads.values());
}
async function request(payload) {
    const r = await fetch('/api/action', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            ...payload,
            revision: data.revision
        })
    });
    const j = await r.json();
    if (!r.ok) throw Error(j.error);
    return j
}
async function api(payload) {
    if (busy) {
        notify('请等待上次保存完成');
        return false
    }
    busy = true;
    try {
        const j = await request(payload);
        data = j;
        indexGraph();
        if (!get(selected)) {
            selected = null;
            depth = 0
        }
        if (payload.action === 'add_node') {
            selected = data.nodes.at(-1).id;
            depth = 0;
            category = null
        }
        if (payload.action === 'edit_node' && category) category = get(payload.id).category;
        if (['restore', 'import'].includes(payload.action)) {
            selected = category = null;
            depth = 0;
            pos = Object.create(null)
        }
        if (category && !data.nodes.some(n => n.category === category)) category = null;
        layout();
        render(payload.action !== 'move');
        $('dialog').close();
        notify(payload.action === 'restore' ? '已恢复知识库，导入前数据已备份' : j.message);
        return true
    } catch (e) {
        notify(e.message);
        return false
    } finally {
        busy = false
    }
}
// Existing coordinates are authoritative. Place new nodes around nearby concepts.
function layout() {
    const grid = new Map();
    const key = p => Math.floor(p.x / 82) + ',' + Math.floor(p.y / 82);
    const occupied = p => {
        for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) {
                const cell = grid.get(key({
                    x: p.x + 82 * dx,
                    y: p.y + 82 * dy
                }));
                if (cell?.some(o => Math.hypot(o.x - p.x, o.y - p.y) < 78)) return true
            }
        return false
    };

    function mark(p) {
        let cell = key(p);
        if (!grid.has(cell)) grid.set(cell, []);
        grid.get(cell).push(p)
    }
    for (let n of data.nodes) {
        if (n.x != null) pos[n.id] = {
            x: n.x,
            y: n.y
        };
        if (pos[n.id]) mark(pos[n.id])
    }
    for (let n of data.nodes) {
        if (pos[n.id]) continue;
        let anchor = [...adj.get(n.id)].map(id => pos[id]).find(Boolean) || pos[data.nodes.find(m => m.category === n.category && pos[m.id])?.id] || {
            x: 540,
            y: 340
        };
        let i = 0,
            p;
        do {
            let a = 2.39996 * i,
                r = 52 * Math.sqrt(i++);
            p = {
                x: anchor.x + r * Math.cos(a),
                y: anchor.y + r * Math.sin(a)
            }
        } while (occupied(p));
        pos[n.id] = p;
        mark(p)
    }
}

function visibleNodes() {
    let ids = new Set([selected]);
    if (depth)
        for (let h = 0; h < depth; h++)
            for (let i of [...ids])
                for (let v of adj.get(i) || []) ids.add(v);
    shown = data.nodes.filter(n => (!category || n.category === category) && (!depth || ids.has(n.id)));
    shownIds = new Set(shown.map(n => n.id))
}

function matches(n) {
    return !query || [n.name, n.category, n.definition, n.note].some(s => s.toLowerCase().includes(query.toLowerCase()))
}

function setView() {
    $('viewport').setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    $('percent').textContent = Math.round(view.k / base * 100) + '%'
}

function fit() {
    let w = $('svg').clientWidth,
        h = $('svg').clientHeight;
    if (!shown.length || !w || !h) return;
    let xs = shown.map(n => pos[n.id].x),
        ys = shown.map(n => pos[n.id].y);
    let x = Math.min(...xs),
        y = Math.min(...ys),
        dx = Math.max(...xs) - x,
        dy = Math.max(...ys) - y;
    base = Math.max(.001, Math.min(1.6, (w - Math.min(136, w * .24)) / Math.max(dx, 1), (h - Math.min(186, h * .34)) / Math.max(dy, 1)));
    view = {
        k: base,
        x: w / 2 - (x + dx / 2) * base,
        y: h / 2 - 5 - (y + dy / 2) * base
    }
}

function sky() {
    const c = $('sky'),
        ctx = c.getContext('2d'),
        w = c.clientWidth,
        h = c.clientHeight;
    c.width = w * 2;
    c.height = h * 2;
    ctx.scale(2, 2);
    let seed = 42;
    const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
    for (let i = 0; i < w * h / 740; i++) {
        ctx.fillStyle = 'rgba(160,184,235,' + (.12 + .46 * rand()) + ')';
        ctx.beginPath();
        ctx.arc(w * rand(), h * rand(), .25 + rand() ** 4 * .76, 0, 7);
        ctx.fill()
    }
}

function paintDefs() {
    $('defs').replaceChildren();
    const g = svgEl('radialGradient', {
        id: 'aura'
    });
    for (let [offset, a] of [
            [0, .54],
            [.33, .19],
            [1, 0]
        ]) g.append(svgEl('stop', {
        offset,
        'stop-color': 'white',
        'stop-opacity': a
    }));
    const mask = svgEl('mask', {
        id: 'fade',
        maskContentUnits: 'objectBoundingBox'
    });
    mask.append(svgEl('circle', {
        cx: .5,
        cy: .5,
        r: .5,
        fill: 'url(#aura)'
    }));
    $('defs').append(g, mask)
}

function draw() {
    let nodes = $('nodes'),
        links = $('links');
    nodes.replaceChildren();
    links.replaceChildren();
    const k = view.k,
        near = adj.get(selected) || new Set();
    const factor = Math.max(.72, Math.min(1.25, Math.sqrt(k)));
    for (let e of data.edges) {
        if (!shownIds.has(e.source) || !shownIds.has(e.target)) continue;
        let a = get(e.source),
            b = get(e.target),
            p = pos[a.id],
            q = pos[b.id],
            active = selected && (e.source === selected || e.target === selected);
        let same = a.category === b.category;
        let line = svgEl('line', {
            x1: p.x,
            y1: p.y,
            x2: q.x,
            y2: q.y,
            stroke: active ? color(get(selected).category) : same ? color(a.category) : '#8195c6',
            'stroke-opacity': active ? .88 : selected ? .12 : same ? .43 : .33,
            'stroke-width': (active ? 1.65 : 1) / k
        });
        let t = svgEl('title', {});
        t.textContent = `${a.name} → ${b.name}：${e.label}`;
        line.dataset.from = a.id;
        line.dataset.to = b.id;
        line.append(t);
        links.append(line)
    }
    const occupied = [],
        texts = [];
    for (let n of shown) {
        let p = pos[n.id],
            hub = hubs.has(n.id),
            active = n.id === selected,
            c = color(n.category);
        let r = (hub ? 10 + Math.min(6, adj.get(n.id).size * .5) : 3.3 + Math.min(4, adj.get(n.id).size * .8)) * factor;
        const g = svgEl('g', {
            transform: `translate(${p.x} ${p.y}) scale(${1/k})`,
            class: 'node' + (hub ? ' hub' : ''),
            tabindex: '0',
            role: 'button',
            'aria-label': n.name,
            opacity: query && !matches(n) ? .12 : selected && !active && !near.has(n.id) ? .44 : 1,
            'data-id': n.id
        });
        g.append(svgEl('circle', {
            r: Math.max(12, r + 3),
            fill: 'transparent'
        }));
        if (glow) g.append(svgEl('circle', {
            r: r * 3.6,
            fill: c,
            mask: 'url(#fade)',
            'pointer-events': 'none'
        }));
        if (active || hub) g.append(svgEl('circle', {
            r: r + 4,
            fill: 'none',
            stroke: active ? '#fff' : c,
            'stroke-opacity': active ? .95 : .3
        }));
        g.append(svgEl('circle', {
            class: 'core',
            r,
            fill: c,
            stroke: '#fff',
            'stroke-opacity': .42,
            'stroke-width': .8
        }));
        let title = svgEl('title', {});
        title.textContent = n.name;
        g.append(title);
        g.onkeydown = e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                choose(n.id)
            }
        };
        nodes.append(g);
        let x = p.x * k,
            y = p.y * k;
        occupied.push([x - r - 1, y - r - 1, x + r + 1, y + r + 1]);
        texts.push({
            n,
            g,
            r,
            x,
            y,
            hub,
            priority: active ? 10 : near.has(n.id) ? 7 : hub ? 5 : 0
        })
    }
    // Place important names first and hide colliding minor labels at low zoom.
    for (let {
            n,
            g,
            r,
            x,
            y,
            hub,
            priority
        }
        of texts.sort((a, b) => b.priority - a.priority)) {
        if (labels === 'hubs' && !priority) continue;
        let size = hub ? Math.min(17, Math.max(13, 15 * factor)) : Math.min(14, Math.max(11, 12 * factor));
        let str = Array.from(n.name);
        if (str.length > 19) str = str.slice(0, 18).concat('…');
        let width = str.reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 1 : .59) * size, 0) + 5;
        let box, dy;
        for (let y0 of [r + 6, -r - size - 7]) {
            dy = y0;
            box = [x - width / 2, y + dy - 1, x + width / 2, y + dy + size + 3];
            if (!occupied.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) break;
            box = null
        }
        if (!box && !priority && labels === 'auto') continue;
        if (box) occupied.push(box);
        let text = svgEl('text', {
            y: box ? dy + size : r + size + 6,
            'font-size': size,
            'text-anchor': 'middle'
        });
        text.textContent = str.join('');
        g.append(text)
    }
    setView()
}

function dot(c) {
    let d = el('i', undefined, 'dot');
    d.style.setProperty('--c', color(c));
    return d
}

function render(refit = true) {
    visibleNodes();
    let l = $('legend');
    l.replaceChildren();
    let cats = Object.entries(data.stats.categories);
    $('total').textContent = cats.length;
    for (let [c, v] of [
            [null, data.nodes.length], ...cats
        ]) {
        let b = button('', () => {
            category = c;
            selected = null;
            depth = 0;
            $('sidebar').classList.remove('show');
            render()
        });
        if (category === c && !depth) b.classList.add('active');
        b.append(c ? dot(c) : icon('grid'), el('span', c || '全部学科', 'name'), el('span', v, 'count'));
        l.append(b)
    }
    $('title').textContent = depth ? depth + ' 跳局部星图' : category || '全局星图';
    let count = data.edges.filter(e => shownIds.has(e.source) && shownIds.has(e.target)).length;
    $('stats').textContent = shown.length + ' 个知识点　·　' + count + ' 条关系';
    $('empty').hidden = !!shown.length;
    renderDetails();
    renderSearch();
    if (refit) fit();
    draw()
}

function choose(id, jump = false) {
    selected = id;
    if (!id) depth = 0;
    if (jump) category = null;
    render(jump || !!depth || $('details').hidden);
}

function renderDetails() {
    let d = $('details'),
        n = get(selected);
    d.replaceChildren();
    d.hidden = !n;
    if (!n) return;
    let row = el('div', undefined, 'row');
    row.append(el('h3', n.name), tool('x', '关闭详情', () => choose(null)));
    let tags = el('div', undefined, 'tags'),
        tag = el('span', n.category, 'tag');
    tag.style.setProperty('--c', color(n.category));
    let level = el('select');
    level.setAttribute('aria-label', '掌握程度');
    for (let v of ['未学习', '学习中', '已掌握']) level.append(el('option', v));
    level.value = n.mastery;
    level.onchange = async () => {
        if (!await api({
                action: 'edit_node',
                id: n.id,
                mastery: level.value
            })) level.value = n.mastery
    };
    tags.append(tag, level);
    let actions = el('div', undefined, 'actions');
    actions.append(button('编辑', () => openNode(n)), button('添加关系', () => openEdge(n.id)), button('删除', () => {
        if (confirm('删除「' + n.name + '」及其所有关系？')) api({
            action: 'delete_node',
            id: n.id
        })
    }, 'danger'));
    d.append(row, tags, actions, el('h2', '定义'), el('p', n.definition || '暂未填写'), el('h2', '学习笔记'), el('p', n.note || '暂未填写'));
    let modes = el('div', undefined, 'actions');
    ['全局', '1 跳', '2 跳'].forEach((t, i) => modes.append(button(t, () => {
        depth = i;
        category = null;
        render()
    }, i === depth && !category ? 'primary' : '')));
    d.append(el('h2', '探索范围'), modes);
    let edges = data.edges.filter(e => [e.source, e.target].includes(n.id));
    d.append(el('h2', '关联知识（' + edges.length + '）'));
    for (let e of edges) {
        let out = e.source === n.id,
            other = get(out ? e.target : e.source),
            r = el('div', undefined, 'rel'),
            b = button(other.name, () => choose(other.id, true), 'jump');
        b.append(el('small', (out ? '→ ' : '← ') + e.label + ' · ' + other.category));
        r.append(dot(other.category), b, tool('edit', '修改关系', () => openEdge(e.source, e)), tool('x', '删除关系', () => {
            if (confirm('删除这条关系？')) api({
                action: 'delete_edge',
                ...e
            })
        }));
        d.append(r)
    }
    const counts = new Map(),
        near = adj.get(n.id);
    for (let a of near)
        for (let b of adj.get(a))
            if (b !== n.id && !near.has(b)) counts.set(b, (counts.get(b) || 0) + 1);
    if (counts.size) d.append(el('h2', '推荐探索'));
    for (let [id, v] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
        let other = get(id),
            b = button(other.name, () => choose(id, true), 'jump');
        b.append(el('small', v + ' 个共同邻居 · ' + other.category));
        d.append(b)
    }
    d.scrollTop = 0
}

function renderSearch() {
    let r = $('results');
    r.replaceChildren();
    r.hidden = !query;
    if (!query) return;
    let found = data.nodes.filter(matches).sort((a, b) => Number(b.name.toLowerCase().includes(query.toLowerCase())) - Number(a.name.toLowerCase().includes(query.toLowerCase())));
    if (!found.length) r.append(el('p', '没有匹配的知识点'));
    for (let n of found) {
        let b = button('', () => {
            clearSearch();
            depth = 0;
            choose(n.id, true)
        });
        b.append(dot(n.category), el('span', n.name), el('small', n.category));
        r.append(b)
    }
}

function clearSearch() {
    query = $('search').value = '';
    renderSearch();
    draw()
}
$('search').oninput = e => {
    query = e.target.value.trim();
    renderSearch();
    draw()
};
$('search').onkeydown = e => {
    if (e.key === 'Enter') $('results').querySelector('button')?.click()
};
document.addEventListener('pointerdown', e => {
    if (query && !e.target.closest('.search')) clearSearch()
});
document.onkeydown = e => {
    if ($('dialog').open) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        $('search').focus()
    }
    if (e.key === 'Escape') {
        if (query) clearSearch();
        else choose(null);
        $('sidebar').classList.remove('show')
    }
};

function point(e) {
    let p = $('svg').createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform($('svg').getScreenCTM().inverse())
}
$('svg').onpointerdown = e => {
    if (e.button !== 0 || drag || busy) return;
    let p = point(e),
        g = e.target.closest('.node'),
        id = g?.dataset.id;
    drag = {
        id,
        x: p.x,
        y: p.y,
        start: {
            ...(id ? pos[id] : view)
        },
        pointer: e.pointerId,
        moved: false
    };
    $('svg').setPointerCapture(e.pointerId)
};
$('svg').onpointermove = e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    let p = point(e),
        dx = p.x - drag.x,
        dy = p.y - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    if (drag.id) {
        let q = pos[drag.id];
        q.x = drag.start.x + dx / view.k;
        q.y = drag.start.y + dy / view.k;
        let target = Array.from($('nodes').children).find(g => g.dataset.id === drag.id);
        target.setAttribute('transform', `translate(${q.x} ${q.y}) scale(${1/view.k})`);
        for (let l of $('links').children) {
            let end = l.dataset.from === drag.id ? '1' : l.dataset.to === drag.id ? '2' : null;
            if (end) {
                l.setAttribute('x' + end, q.x);
                l.setAttribute('y' + end, q.y)
            }
        }
    } else {
        view.x = drag.start.x + dx;
        view.y = drag.start.y + dy;
        setView()
    }
};
$('svg').onpointerup = async e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    let {
        id,
        moved,
        start
    } = drag;
    drag = null;
    if (!moved) choose(id || null);
    else if (id && !await api({
            action: 'move',
            id,
            ...pos[id]
        })) {
        pos[id] = start;
        draw()
    }
};
$('svg').onpointercancel = () => {
    if (drag?.id) pos[drag.id] = drag.start;
    drag = null;
    draw()
};

function zoom(r, p = {
    x: $('svg').clientWidth / 2,
    y: $('svg').clientHeight / 2
}) {
    if (drag) return;
    let k = Math.max(base * .25, Math.min(Math.max(5, base * 5), view.k * r)),
        ratio = k / view.k;
    view.x = p.x - (p.x - view.x) * ratio;
    view.y = p.y - (p.y - view.y) * ratio;
    view.k = k;
    draw()
}
$('svg').addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * .0015), point(e))
}, {
    passive: false
});
$('plus').onclick = () => zoom(1.22);
$('minus').onclick = () => zoom(1 / 1.22);
$('reset').onclick = $('percent').onclick = () => {
    fit();
    draw()
};
$('home').onclick = () => {
    category = selected = null;
    depth = 0;
    $('sidebar').classList.remove('show');
    render()
};
$('menu').onclick = () => $('sidebar').classList.toggle('show');

function openForm(title) {
    $('dialogTitle').textContent = title;
    $('form').replaceChildren();
    $('form').onsubmit = e => e.preventDefault();
    $('dialog').showModal()
}
$('close').onclick = () => $('dialog').close();

function finish(handler, title = '保存') {
    let actions = el('div', undefined, 'actions'),
        cancel = button('取消', () => $('dialog').close()),
        submit = el('button', title, 'primary'),
        error = el('span');
    error.id = 'error';
    error.setAttribute('role', 'alert');
    submit.type = 'submit';
    actions.append(cancel, submit);
    $('form').append(error, actions);
    $('form').onsubmit = async e => {
        e.preventDefault();
        submit.disabled = true;
        error.textContent = '';
        try {
            await handler()
        } catch (e) {
            notify(e.message)
        } finally {
            submit.disabled = false
        }
    }
}

function categoryField(v) {
    let input = field('学科（选择或输入新学科）', 'cat', 'input', v || category || data.nodes[0]?.category || 'Python 程序设计');
    input.setAttribute('list', 'cats');
    input.required = true;
    let list = el('datalist');
    list.id = 'cats';
    for (let c of Object.keys(data.stats.categories)) list.append(new Option(c, c));
    $('form').append(list);
    return input
}

function openNode(n) {
    openForm(n ? '编辑知识点' : '新建知识点');
    let name = field('名称', 'name', 'input', n?.name || ''),
        cat = categoryField(n?.category),
        definition = field('定义', 'definition', 'textarea', n?.definition || ''),
        note = field('学习笔记', 'note', 'textarea', n?.note || '');
    name.required = true;
    name.focus();
    if (data.model) {
        const ask = button('用本机模型起草定义', async () => {
            if (!confirm('将当前笔记发给本机 Ollama（' + data.model + '）。请确认使用的是本地模型。继续？')) return;
            ask.disabled = true;
            ask.textContent = '生成中…';
            try {
                const result = await request({
                    action: 'suggest',
                    note: note.value
                });
                if (ask.isConnected && $('dialog').open && confirm(result.definition + '\n\n采用这条建议？保存后才会写入知识库。')) definition.value = result.definition
            } catch (e) {
                if (ask.isConnected) notify(e.message)
            } finally {
                ask.disabled = false;
                ask.textContent = '用本机模型起草定义'
            }
        }, 'outline');
        $('form').append(ask)
    }
    finish(() => api({
        action: n ? 'edit_node' : 'add_node',
        id: n?.id,
        name: name.value,
        category: cat.value,
        definition: definition.value,
        note: note.value
    }))
}

function openEdge(id, old) {
    if (data.nodes.length < 2) {
        notify('至少需要两个知识点');
        return
    }
    openForm(old ? '修改知识关系' : '建立知识关系');
    let a = selectField('起点', 'source', id),
        b = selectField('终点', 'target', old?.target || data.nodes.find(n => n.id !== a.value)?.id),
        label = field('关系类型', 'label', 'input', old?.label || '关联');
    finish(() => api({
        action: old ? 'edit_edge' : 'add_edge',
        old,
        source: a.value,
        target: b.value,
        label: label.value
    }))
}

function openImport() {
    openForm('导入知识');
    let file = field('Notebook、Markdown 或图谱 JSON', 'file');
    file.type = 'file';
    file.accept = '.ipynb,.md,.markdown,.json';
    file.required = true;
    let cat = categoryField(),
        info = el('p', '标题生成层级，[[概念]] 生成提及关系。仅提取 Notebook 的 Markdown 单元，不执行代码。');
    $('form').append(info);
    file.onchange = () => {
        let restore = /\.json$/i.test(file.files[0]?.name);
        cat.disabled = restore;
        info.textContent = restore ? 'JSON 将替换整个知识库，确认后会自动备份原数据。' : '按标题和双链提取。同学科同名节点合并，保留已有笔记。'
    };
    finish(async () => {
        let f = file.files[0];
        if (f.size > 15 * 1024 * 1024) throw Error('文件超过 15 MB');
        let text = new TextDecoder('utf-8', {
                fatal: true
            }).decode(await f.arrayBuffer()),
            payload = {
                filename: f.name,
                category: cat.value,
                action: 'import'
            };
        if (/\.json$/i.test(f.name)) {
            payload.action = 'restore';
            payload.graph = JSON.parse(text)
        } else if (/\.ipynb$/i.test(f.name)) payload.notebook = JSON.parse(text);
        else if (/\.(md|markdown)$/i.test(f.name)) payload.markdown = text;
        else throw Error('请选择 .md、.ipynb 或 .json 文件。');
        const preview = await request({
            ...payload,
            preview: true
        });
        let oldIds = new Set(data.nodes.map(n => n.id));
        let list = preview.nodes.filter(n => !oldIds.has(n.id)).map(n => n.name);
        info.textContent = preview.message + (list.length ? '\n' + list.slice(0, 10).join('、') + (list.length > 10 ? '…' : '') : '');
        if (confirm(info.textContent + '\n确认导入？')) await api(payload)
    }, '预览并导入')
}
$('add').onclick = () => openNode();
$('edge').onclick = () => openEdge(selected);
$('import').onclick = openImport;
$('export').onclick = async () => {
    try {
        let r = await fetch('/api/export');
        if (!r.ok) throw Error('导出失败');
        let a = el('a');
        a.href = URL.createObjectURL(await r.blob());
        a.download = 'knowledge_atlas.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    } catch (e) {
        notify(e.message)
    }
};
$('settings').onclick = () => {
    openForm('显示设置');
    let s = field('节点名称', 'labels', 'select');
    for (let [v, t] of [
            ['auto', '自动避让'],
            ['all', '全部显示'],
            ['hubs', '仅主要节点和选中邻居']
        ]) s.append(new Option(t, v));
    s.value = labels;
    let g = field('柔光', 'glow', 'select');
    g.append(new Option('开启', 'yes'), new Option('关闭', 'no'));
    g.value = glow ? 'yes' : 'no';
    finish(() => {
        labels = s.value;
        glow = g.value === 'yes';
        draw();
        $('dialog').close()
    }, '应用')
};
$('analysis').onclick = () => {
    openForm('统计分析');
    const s = data.stats,
        f = $('form');
    const top = [...data.nodes].sort((a, b) => s.degree[b.id] - s.degree[a.id]);
    f.append(el('p', s.nodes + ' 个知识点，' + s.edges + ' 条关系，' + s.components + ' 个无向连通分量。\n已掌握 ' + data.nodes.filter(n => n.mastery === '已掌握').length + ' 个，学习中 ' + data.nodes.filter(n => n.mastery === '学习中').length + ' 个，孤立节点 ' + top.filter(n => !s.degree[n.id]).length + ' 个。'));
    f.append(el('h2', '关联最多的知识点 · 不重复邻居数'));
    for (let n of top.slice(0, 3)) {
        let b = button(n.name + '　' + s.degree[n.id], () => {
            $('dialog').close();
            depth = 0;
            choose(n.id, true)
        }, 'outline');
        f.append(b)
    }
    f.append(el('h2', '学科分布 · 节点数'));
    let cats = Object.entries(s.categories).sort((a, b) => b[1] - a[1]);
    for (let [c, v] of cats) {
        let r = el('div', undefined, 'bar'),
            bar = el('i');
        bar.style.setProperty('--c', color(c));
        bar.style.width = v / cats[0][1] * 100 + '%';
        r.append(el('span', c), bar, el('span', v));
        f.append(r)
    }
};
$('help').onclick = () => {
    openForm('使用知识星图');
    $('form').append(el('p', '点击节点打开详情，按 Esc 返回。拖动节点会保存位置，拖动画布可平移。滚轮以指针为中心缩放。\n\n按 ⌘ K 或 Ctrl K 搜索。节点详情中可以修改掌握程度、编辑关系、切换一跳或两跳范围。箭头表示关系方向。\n\n数据保存在本机。建议定期导出 JSON 到其他位置。恢复 JSON 会替换当前图谱。'))
};
paintDefs();
new ResizeObserver(() => {
    sky();
    fit();
    draw()
}).observe($('svg'));
fetch('/api/state').then(async r => {
    let j = await r.json();
    if (!r.ok) throw Error(j.error);
    data = j;
    indexGraph();
    layout();
    render();
    $('status').textContent = '本地自动保存'
}).catch(e => {
    $('status').textContent = '读取失败';
    $('empty').hidden = false;
    $('empty').textContent = e.message;
    notify(e.message)
});
