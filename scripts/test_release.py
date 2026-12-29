"""Exercise the Linux cutover in temporary directories only."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import release


class CutoverTest(unittest.TestCase):
    def test_failed_health_restores_old_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            current, new = root / "live", root / "new"
            for path in (current, new):
                path.mkdir()
                (path / "index.html").write_text(path.name)
            added = root / "added"
            added.write_text("new")
            removed = root / "removed"
            removed.write_text("old")

            def unhealthy():
                self.assertEqual((current / "index.html").read_text(), "new")
                raise RuntimeError("simulated outage")

            with patch.object(release, "restart") as restart, patch.object(release, "check_site") as check:
                with self.assertRaisesRegex(RuntimeError, "simulated outage"):
                    release.activate([(current, new), (root / "next", added),
                                      (removed, root / "previous")], True, unhealthy)
                self.assertEqual(restart.call_count, 2)
                check.assert_called_once()
            self.assertEqual((current / "index.html").read_text(), "live")
            self.assertFalse((root / "next").exists())
            self.assertEqual(removed.read_text(), "old")


if __name__ == "__main__":
    unittest.main()
