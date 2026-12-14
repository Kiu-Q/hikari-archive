import importlib.util
import plistlib
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "prepare_gyp", Path(__file__).resolve().parents[1] / "tools/prepare-macos-gyp.py")
gyp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gyp)

FIXTURE = '''def XcodeVersion():
    return CLTVersion()

def CLTVersion():
    return re.search(regex, output).groupdict()["version"]

def GetStdoutQuiet(args):
    return args
'''


class ToolchainProbe(unittest.TestCase):
    def test_prefers_structured_clt_receipt(self):
        def run(*args):
            return plistlib.dumps({"pkg-version": "26.1.0.0.1.22"}) if args[0].endswith("pkgutil") else b"26.2\n"
        self.assertEqual(gyp.detect_clt(run), ("26.1.0.0.1.22", "Apple CLT receipt"))

    def test_missing_receipts_uses_modern_sdk(self):
        def run(*args):
            return b"26.2\n" if args[-1] == "--show-sdk-version" else b""
        self.assertEqual(gyp.detect_clt(run)[0], "26.2")

    def test_does_not_guess_older_or_unknown_release(self):
        for value in (b"15.5\n", b"garbled"):
            self.assertIsNone(gyp.detect_clt(lambda *args: value)[0])

    def test_patches_only_legacy_clt_function(self):
        scope = {}
        output = gyp.patch(FIXTURE, "26.2")
        exec(compile(output, "<legacy test fixture>", "exec"), scope)
        self.assertEqual(scope["XcodeVersion"](), "26.2")
        self.assertEqual(scope["GetStdoutQuiet"](["unused"]), ["unused"])
        self.assertEqual(gyp.patch(output, "26.2"), output)


if __name__ == "__main__":
    unittest.main()
