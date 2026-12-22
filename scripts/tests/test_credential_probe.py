"""The credential probe sees keys that bash profiles hide from non-interactive shells."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


PROBE = Path(__file__).resolve().parents[2] / "skills/threejs-game-director/scripts/probe_asset_credentials.sh"
KEYS = ("TRIPO_API_KEY", "GEMINI_API_KEY", "ELEVENLABS_API_KEY")
GUARD = "case $- in\n  *i*) ;;\n  *) return;;\nesac\n"


class CredentialProbeTests(unittest.TestCase):
    def probe(self, files, **extra_env):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp, "home")
            tools = Path(tmp, "bin")
            home.mkdir()
            tools.mkdir()
            # A PATH without zsh selects the bash branch on every machine.
            for tool in ("bash", "setsid", "true"):
                found = shutil.which(tool)
                if found:
                    (tools / tool).symlink_to(found)
            for name, text in files.items():
                (home / name).write_text(text)
            env = {k: v for k, v in os.environ.items() if k not in KEYS}
            env.update(HOME=str(home), PATH=str(tools), **extra_env)
            result = subprocess.run(
                [str(tools / "bash"), str(PROBE)], env=env, capture_output=True, text=True, timeout=20
            )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("dummy", result.stdout + result.stderr)
        return result.stdout.splitlines()

    def expected(self, *present):
        return [f"{key}={'SET' if key in present else 'MISSING'}" for key in KEYS]

    def test_key_below_interactive_guard_is_found(self):
        lines = self.probe({".bashrc": GUARD + "echo welcome\nexport GEMINI_API_KEY=dummy\n"})
        self.assertEqual(lines, self.expected("GEMINI_API_KEY"))

    def test_bash_profile_key_is_found(self):
        lines = self.probe({".bash_profile": "export TRIPO_API_KEY=dummy\n"})
        self.assertEqual(lines, self.expected("TRIPO_API_KEY"))

    def test_login_profile_key_is_found(self):
        lines = self.probe({".profile": "export TRIPO_API_KEY=dummy\n"})
        self.assertEqual(lines, self.expected("TRIPO_API_KEY"))

    def test_no_keys_reports_missing(self):
        self.assertEqual(self.probe({}), self.expected())

    def test_process_key_survives_a_profile_that_exits(self):
        lines = self.probe({".bashrc": "exit 3\n"}, ELEVENLABS_API_KEY="dummy")
        self.assertEqual(lines, self.expected("ELEVENLABS_API_KEY"))


if __name__ == "__main__":
    unittest.main()
