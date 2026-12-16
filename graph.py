"""Knowledge graph rules. All mutations are applied to an isolated request copy."""

from collections import Counter, deque
from pathlib import Path
import re, uuid

LEVELS = ("未学习", "学习中", "已掌握")


def uid():
    return uuid.uuid4().hex[:12]


def clean(value, limit):
    if not isinstance(value, str):
        raise ValueError("请输入文本。")
    value = value.strip()
    if len(value) > limit:
        raise ValueError(f"内容超过 {limit} 字符，请分段保存。")
    value.encode("utf-8")
    return value


def node_fields(p):
    n = {
        k: clean(p.get(k, ""), limit)
        for k, limit in [
            ("name", 100),
            ("category", 60),
            ("definition", 2000),
            ("note", 50000),
        ]
    }
    if not n["name"] or not n["category"]:
        raise ValueError("名称与学科不能为空。")
    n["mastery"] = p.get("mastery", LEVELS[0])
    if n["mastery"] not in LEVELS:
        raise ValueError("无效的掌握程度。")
    return n


def coords(p):
    if any(
        type(p.get(k)) not in (float, int) or not -100000 <= p[k] <= 100000
        for k in ("x", "y")
    ):
        raise ValueError("无效的节点坐标。")
    return {k: p[k] for k in ("x", "y")}


def edge_fields(p, ids):
    a, b = p["source"], p["target"]
    if a not in ids or b not in ids or a == b:
        raise ValueError("请选择两个不同的有效知识点。")
    return dict(source=a, target=b, label=clean(p.get("label", ""), 80) or "关联")


def validate(raw):
    if not isinstance(raw, dict) or not all(
        isinstance(raw.get(k), list) for k in ("nodes", "edges")
    ):
        raise ValueError("需要含 nodes 和 edges 数组的图谱 JSON。")
    if len(raw["nodes"]) > 3000 or len(raw["edges"]) > 15000:
        raise ValueError("超过 3000 节点或 15000 条关系。")
    nodes = []
    edges = []
    ids = set()
    names = set()
    seen = set()
    for p in raw["nodes"]:
        i = clean(p["id"], 100)
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", i) or i in ids:
            raise ValueError("节点 ID 无效或重复。")
        n = node_fields(p)
        key = (n["category"], n["name"])
        if key in names:
            raise ValueError("该学科已有同名知识点。")
        if "x" in p or "y" in p:
            n.update(coords(p))
        ids.add(i)
        names.add(key)
        nodes.append(dict(id=i, **n))
    for p in raw["edges"]:
        e = edge_fields(p, ids)
        key = tuple(e.values())
        if key in seen:
            raise ValueError("该关系已存在。")
        seen.add(key)
        edges.append(e)
    return dict(nodes=nodes, edges=edges)


def stats(d):
    adj = {n["id"]: set() for n in d["nodes"]}
    for e in d["edges"]:
        if e["source"] in adj and e["target"] in adj:
            adj[e["source"]].add(e["target"])
            adj[e["target"]].add(e["source"])
    unseen = set(adj)
    components = 0
    while unseen:
        components += 1
        q = deque([unseen.pop()])
        while q:
            for v in adj[q.popleft()] & unseen:
                unseen.remove(v)
                q.append(v)
    return dict(
        nodes=len(adj),
        edges=len(d["edges"]),
        categories=dict(Counter(n["category"] for n in d["nodes"])),
        components=components,
        degree={k: len(v) for k, v in adj.items()},
    )


def import_notes(d, p):
    """Reuse V1's level stack across cells, never evaluate notebook source."""
    title = Path(clean(p.get("filename", "Notebook.ipynb"), 240)).stem
    cat = clean(p.get("category", "Python"), 60) or "Python"
    if "markdown" in p:
        sources = [p["markdown"]]
    else:
        book = p.get("notebook")
        if not isinstance(book, dict) or not isinstance(book.get("cells"), list):
            raise ValueError("无效的 Notebook 文件。")
        sources = []
        for cell in book["cells"]:
            if cell.get("cell_type") == "markdown":
                src = cell.get("source", "")
                sources.append("".join(src) if isinstance(src, list) else src)
    if not any(isinstance(s, str) and s.strip() for s in sources):
        raise ValueError("未找到可导入的 Markdown 正文。")
    index = {n["name"]: n for n in d["nodes"] if n["category"] == cat}
    # Resolve an explicit wiki link across subjects only when its name is unique.
    unique = {}
    for node in d["nodes"]:
        name = node["name"]
        unique[name] = node if name not in unique else None
    links = {(e["source"], e["target"], e["label"]) for e in d["edges"]}

    def ensure(name):
        name = clean(name, 100)
        if name not in index:
            if len(d["nodes"]) >= 3000:
                raise ValueError("节点数量超限。")
            node = dict(
                id=uid(),
                name=name,
                category=cat,
                note="",
                definition="",
                mastery="未学习",
            )
            index[name] = node
            d["nodes"].append(node)
        return index[name]

    def connect(a, b, label):
        key = (a["id"], b["id"], label)
        if a != b and key not in links:
            links.add(key)
            d["edges"].append(dict(source=a["id"], target=b["id"], label=label))

    start = (len(d["nodes"]), len(links))
    current = ensure(title)
    stack = [(0, current)]
    for src in sources:
        fence = None
        lines = []

        def flush():
            text = "\n".join(lines).strip()
            lines.clear()
            old = current["note"]
            if (
                text
                and text not in old.split("\n\n")
                and ("\n\n" + text + "\n\n") not in ("\n\n" + old + "\n\n")
            ):
                current["note"] = clean(old + "\n\n" + text, 50000)

        for line in src.splitlines():
            if fence:
                lines.append(line)
                if re.fullmatch(
                    r" {0,3}" + fence[0] + "{" + str(len(fence)) + r",}\s*", line
                ):
                    fence = None
                continue
            marker = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
            if marker:
                fence = marker[1]
                lines.append(line)
                continue
            m = re.match(r"^ {0,3}(#{1,6})\s+(.+?)\s*$", line)
            if m:
                flush()
                level = len(m[1])
                while stack[-1][0] >= level:
                    stack.pop()
                current = ensure(re.sub(r"\s+#+$", "", m[2]))
                connect(stack[-1][1], current, "包含")
                stack.append((level, current))
            else:
                lines.append(line)
                if not line.startswith(("    ", "\t")):
                    for name in re.findall(
                        r"\[\[([^\[\]|]+?)(?:\|[^\]]*)?\]\]",
                        re.sub(r"`[^`]*`", "", line),
                    ):
                        if name.strip():
                            name = name.strip()
                            target = index.get(name) or unique.get(name) or ensure(name)
                            connect(current, target, "提及")
        flush()
    return f"新增 {len(d['nodes'])-start[0]} 个知识点、{len(links)-start[1]} 条关系。同学科同名笔记已合并。"


def act(d, p):
    action = p.get("action")
    nodes = d["nodes"]
    ids = {n["id"] for n in nodes}
    if action == "add_node":
        nodes.append(dict(id=uid(), **node_fields(p)))
    elif action in ("edit_node", "delete_node", "move"):
        i = p["id"]
        if i not in ids:
            raise ValueError("知识点不存在。")
        n = next(n for n in nodes if n["id"] == i)
        if action == "delete_node":
            nodes.remove(n)
            d["edges"] = [e for e in d["edges"] if i not in (e["source"], e["target"])]
        elif action == "move":
            n.update(coords(p))
        else:
            n.update(node_fields({**n, **p}))
    elif action in ("add_edge", "edit_edge", "delete_edge"):
        if action != "add_edge":
            old = edge_fields(p["old"] if action == "edit_edge" else p, ids)
            if old not in d["edges"]:
                raise ValueError("原关系不存在。")
            d["edges"].remove(old)
        if action != "delete_edge":
            d["edges"].append(edge_fields(p, ids))
    elif action == "import":
        return import_notes(d, p)
    elif action == "restore":
        d.update(validate(p["graph"]))
        return f"恢复 {len(d['nodes'])} 个知识点、{len(d['edges'])} 条关系，将替换当前知识库。"
    else:
        raise ValueError("未知操作。")
    return "已保存到本机"
