"""Regression and loopback HTTP tests. Never write to the real knowledge base."""

import json, threading, tempfile, unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch
import app, graph, local_model


def example():
    return json.loads((app.ROOT / "example.json").read_text("utf-8"))


class Rules(unittest.TestCase):
    def setUp(self):
        self.d = graph.validate(example())

    def test_seed_counts_and_connectivity(self):
        s = graph.stats(self.d)
        self.assertEqual(
            (s["nodes"], s["edges"], len(s["categories"]), s["components"]),
            (65, 100, 14, 1),
        )

    def test_legacy_data(self):
        n = graph.validate(
            dict(nodes=[dict(id="a", name="A", category="B", note="旧笔记")], edges=[])
        )["nodes"][0]
        self.assertEqual(
            (n["mastery"], n["definition"], n["note"]), ("未学习", "", "旧笔记")
        )

    def test_notebook_idempotent(self):
        p = dict(
            action="import",
            filename="demo.ipynb",
            notebook=json.loads((app.ROOT / "demo.ipynb").read_text("utf-8")),
        )
        graph.act(self.d, p)
        content = app.encode(self.d)
        graph.act(self.d, p)
        self.assertEqual(len(self.d["nodes"]), 70)
        self.assertEqual(len(self.d["edges"]), 104)
        self.assertEqual(content, app.encode(self.d))
        self.assertNotIn(b"radius", content)

    def test_markdown_links_and_fences(self):
        p = dict(
            action="import",
            filename="课.md",
            markdown="# A\n## B\n[[C]] 和 [[C|别名]]\n~~~\n# D\n[[E]]\n~~~\n`[[F]]`",
        )
        graph.act(self.d, p)
        graph.act(self.d, p)
        self.assertEqual(
            [n["name"] for n in self.d["nodes"][65:]], ["课", "A", "B", "C"]
        )
        self.assertEqual(
            [e["label"] for e in self.d["edges"][100:]], ["包含", "包含", "提及"]
        )

    def test_cross_subject_wikilinks(self):
        graph.act(
            self.d,
            dict(
                action="import",
                category="Python 程序设计",
                filename="evaluation.md",
                markdown=(app.ROOT / "evaluation.md").read_text("utf-8"),
            ),
        )
        self.assertEqual(len(self.d["nodes"]), 69)
        self.assertEqual(len(self.d["edges"]), 105)
        self.assertEqual(self.d["edges"][-1]["target"], "ka016")

    def test_empty_and_code_only(self):
        for book in [
            None,
            {"cells": []},
            {"cells": [{"cell_type": "code", "source": "print(42)"}]},
        ]:
            with self.assertRaises(ValueError):
                graph.act(self.d, dict(action="import", notebook=book))

    def test_invalid_graph(self):
        for edge in [
            dict(source="ka001", target="ka001"),
            dict(source="missing", target="ka001"),
            self.d["edges"][0],
        ]:
            with self.assertRaises(ValueError):
                graph.validate(
                    dict(nodes=self.d["nodes"], edges=self.d["edges"] + [edge])
                )

    def test_limits(self):
        for changes in [
            dict(x=float("nan")),
            dict(mastery="ok"),
            dict(name="x" * 101),
            dict(category=" "),
            dict(id="ka002"),
        ]:
            d = example()
            d["nodes"][0].update(changes)
            with self.assertRaises(ValueError):
                graph.validate(d)

    def test_isolated_and_parallel_edges(self):
        d = dict(
            nodes=[dict(id=i) for i in "abc"],
            edges=[dict(source="a", target="b"), dict(source="b", target="a")],
        )
        for n in d["nodes"]:
            n["category"] = "学科"
        s = graph.stats(d)
        self.assertEqual(s["components"], 2)
        self.assertEqual(s["degree"], dict(a=1, b=1, c=0))

    def test_optional_model(self):
        with patch("local_model.HTTPConnection") as conn:
            with self.assertRaises(ValueError):
                local_model.suggest(None, "文本")
            conn.assert_not_called()
            resp = conn.return_value.getresponse.return_value
            resp.status = 200
            resp.read.return_value = b'{"response":"Draft"}'
            self.assertEqual(local_model.suggest("unit", "text"), "Draft")
            conn.assert_called_once_with("127.0.0.1", 11434, timeout=60)
            resp.status = 500
            with self.assertRaises(ValueError):
                local_model.suggest("unit", "text")


class LocalHTTP(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        cls.worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.worker.join()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / "graph.json"
        self.enterContext(patch.object(app, "DATA", self.data))
        self.rev = self.call()[1]["revision"]

    def call(self, p=None, path=None, origin=None):
        client = HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        headers = {"Content-Type": "application/json"}
        if origin:
            headers["Origin"] = origin
        if p is None:
            client.request("GET", path or "/api/state")
        else:
            client.request(
                "POST", "/api/action", app.encode(dict(revision=self.rev, **p)), headers
            )
        res = client.getresponse()
        j = json.loads(res.read())
        client.close()
        return res.status, j

    def ok(self, action, **fields):
        code, j = self.call(dict(action=action, **fields))
        self.assertEqual(code, 200, j.get("error"))
        self.rev = j["revision"]
        return j

    def test_duplicate_id_bypass_regression(self):
        before = self.data.read_bytes()
        self.assertEqual(
            self.call(dict(action="add_node", **example()["nodes"][0]))[0], 400
        )
        self.assertEqual(before, self.data.read_bytes())

    def test_crud(self):
        i = self.ok("add_node", name="A", category="B")["nodes"][-1]["id"]
        self.ok("move", id=i, x=12, y=9)
        n = self.ok("edit_node", id=i, name="C", mastery="已掌握")["nodes"][-1]
        self.assertEqual((n["x"], n["name"], n["mastery"]), (12, "C", "已掌握"))
        e = dict(source=i, target="ka001", label="试验")
        self.ok("add_edge", **e)
        e2 = dict(source="ka002", target=i, label="关联")
        self.assertIn(e2, self.ok("edit_edge", old=e, **e2)["edges"])
        self.assertNotIn(e2, self.ok("delete_edge", **e2)["edges"])
        self.ok("add_edge", **e)
        s = self.ok("delete_node", id=i)["stats"]
        self.assertEqual((s["nodes"], s["edges"]), (65, 100))

    def test_preview_restore_backups(self):
        old = self.call(path="/api/export")[1]
        self.ok("restore", graph=dict(nodes=[], edges=[]), preview=True)
        self.assertEqual(self.call(path="/api/export")[1], old)
        self.ok("restore", graph=dict(nodes=[], edges=[]))
        self.ok("add_node", name="A", category="B")
        self.assertEqual(
            json.loads(self.data.with_suffix(".before-import.json").read_bytes()), old
        )
        self.assertEqual(
            json.loads(self.data.with_suffix(".bak.json").read_bytes())["nodes"], []
        )
        self.ok("restore", graph=old)
        self.assertEqual(self.call(path="/api/export")[1], old)

    def test_conflict_and_origin(self):
        rev = self.rev
        self.ok("add_node", name="sample", category="B")
        self.rev = rev
        self.assertEqual(self.call(dict(action="delete_node", id="ka001"))[0], 409)
        self.assertEqual(self.call({}, origin="https://example.org")[0], 403)

    def test_bad_import_no_write(self):
        old = self.data.read_bytes()
        for p in [
            dict(action="restore", graph={"nodes": None}),
            dict(action="import", markdown="# A\n# " + "x" * 101),
            dict(action="restore", graph={"nodes": [{}], "edges": []}),
        ]:
            self.assertEqual(self.call(p)[0], 400)
            self.assertEqual(self.data.read_bytes(), old)

    def test_corrupt_data_preserved(self):
        self.data.write_bytes(b"{")
        self.assertEqual(self.call()[0], 500)
        self.assertEqual(self.data.read_bytes(), b"{")


if __name__ == "__main__":
    unittest.main()
