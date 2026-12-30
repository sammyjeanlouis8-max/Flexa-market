"""Exercise the actual DO deploy shell step with a fake curl; never contact production."""
from pathlib import Path
import os
import subprocess
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github/workflows/deploy.yml"


class DigitalOceanDeployGate(unittest.TestCase):
    def test_deploy_rejects_errors_and_does_not_print_token(self):
        workflow = WORKFLOW.read_text()
        step = workflow.split("- name: Trigger DigitalOcean deployment", 1)[1]
        script = textwrap.dedent(step.split("        run: |\n", 1)[1]
                                 .split("\n      - name:", 1)[0])
        with tempfile.TemporaryDirectory() as directory:
            fake = Path(directory) / "curl"
            fake.write_text(
                '#!/bin/bash\n'
                'if [ "$MOCK_STATUS" = network ]; then exit 7; fi\n'
                'printf "%s\\n%s\\n" \'{"deployment":{"id":"fake-deploy"}}\' "$MOCK_STATUS"\n'
            )
            fake.chmod(0o755)
            for status, expected in (("200", 0), ("201", 0), ("401", 1),
                                     ("403", 1), ("500", 1), ("network", 7)):
                with self.subTest(status=status):
                    token = "fake-test-token-not-a-secret"
                    environment = dict(os.environ, PATH=directory + ":" + os.environ["PATH"],
                        MOCK_STATUS=status, DO_API_TOKEN=token, DO_APP_ID="fake-app",
                        FORCE_BUILD="true", GITHUB_ENV=str(Path(directory) / "github-env"))
                    result = subprocess.run(["bash", "-c", script], env=environment,
                                            capture_output=True, text=True, timeout=10)
                    self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
                    self.assertNotIn(token, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
