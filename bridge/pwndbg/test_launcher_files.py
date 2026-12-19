"""Check file admission with inert fixtures and no debugger installation."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class LauncherFiles(unittest.TestCase):
    def test_only_regular_siblings_are_loaded(self):
        bridge = Path(__file__).resolve().parents[1]
        for relative in ("pwndbg/launch.py", "pwntools/layout.py", "pwntools/recorded_crash.py"):
            with self.subTest(path=relative), tempfile.TemporaryDirectory() as tmp:
                script = Path(tmp) / Path(relative).name
                script.write_bytes((bridge / relative).read_bytes())
                sibling = script.with_name(script.stem + "_impl.py")
                command = [sys.executable, "-I", str(script)]
                sibling.write_text("assert __name__ == '__main__'", encoding="utf8")
                subprocess.run(command, check=True, timeout=10)
                target = sibling.rename(Path(tmp) / "other.py")
                try:
                    sibling.symlink_to(target)
                except OSError:
                    if sys.platform != "win32":
                        raise
                    self.skipTest("Windows symlink permission unavailable")
                result = subprocess.run(command, capture_output=True, timeout=10)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(b"Expected a regular implementation file", result.stderr)
