"""Check packaged adapter selection without starting any provider."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class AdapterEntryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def run_stub(self, relative, source):
        adapter = self.root / Path(relative).name
        shutil.copyfile(Path(__file__).resolve().parents[1] / relative, adapter)
        implementation = adapter.with_name(adapter.stem + "_impl.py")
        implementation.write_text(source, encoding="utf-8")
        marker = self.root / (adapter.stem + ".marker")
        return subprocess.run(
            [sys.executable, "-I", str(adapter), str(marker), "request.json"],
            capture_output=True, check=False, timeout=10, cwd=self.root,
        ), marker

    def test_fixed_sibling_runs_as_main_with_request(self):
        for module in ("pwntools/layout.py", "pwntools/recorded_crash.py", "pwndbg/launch.py"):
            with self.subTest(module=module):
                result, marker = self.run_stub(module, """
import sys
assert __name__ == "__main__"
assert __file__.endswith("_impl.py")
assert sys.argv[-1] == "request.json"
""")
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertFalse(marker.exists())

    def test_typed_resource_markers_survive_loading(self):
        for module, failure, status, value in (
            ("pwntools/layout.py", "MemoryError()", 75, b"M"),
            ("pwntools/recorded_crash.py", "OSError(27, 'full')", 76, b"F"),
            ("pwndbg/launch.py", "OSError(12, 'allocation')", 75, b"M"),
        ):
            with self.subTest(module=module):
                result, marker = self.run_stub(module, "raise " + failure)
                self.assertEqual(result.returncode, status, result.stderr)
                self.assertEqual(marker.read_bytes(), value)

    def test_linked_implementation_is_rejected(self):
        adapter = self.root / "layout.py"
        shutil.copyfile(Path(__file__).with_name("layout.py"), adapter)
        target = self.root / "other.py"
        target.write_text("raise SystemExit(0)", encoding="utf-8")
        try:
            (self.root / "layout_impl.py").symlink_to(target)
        except OSError as error:
            self.skipTest(str(error))
        result = subprocess.run([sys.executable, "-I", str(adapter)], capture_output=True, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"regular adapter", result.stderr)
