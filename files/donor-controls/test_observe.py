import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('observe', Path(__file__).with_name('observe.py'))
observer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(observer)


class Session:
    def __init__(self, fail=False):
        self.detached = False
        self.fail = fail

    def create_script(self, source):
        self.source = source
        return self

    def on(self, event, callback):
        pass

    def load(self):
        if self.fail:
            raise RuntimeError('load failed')

    def detach(self):
        self.detached = True


class Device:
    def __init__(self, session):
        self.session = session

    def attach(self, pid):
        self.pid = pid
        return self.session


class StopOnWait:
    def __init__(self, output):
        self.stop = Path(str(output) + '.stop')

    def wait(self, seconds):
        self.stop.touch(exist_ok=False)


class ObserverTests(unittest.TestCase):
    def args(self, output):
        return observer.arguments(['--settings-pid', '42', '--output', str(output)])

    def test_invalid_scope_or_duration(self):
        for argv in [[], ['--settings-pid', '-1'], ['--wmi-pid', '1', '--seconds', '0'],
                     ['--settings-pid', '1', '--wmi-pid', '1']]:
            with self.subTest(argv=argv), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                observer.arguments(['--output', 'unused.jsonl', *argv])

    def test_stop_detaches_and_records_terminal_event(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'capture.jsonl'
            session = Session()
            with contextlib.redirect_stdout(io.StringIO()):
                observer.observe(self.args(output), Device(session), StopOnWait(output))
            rows = [json.loads(line) for line in output.read_text().splitlines()]
            self.assertTrue(session.detached)
            self.assertEqual(rows[-1]['kind'], 'observer-stopped')
            self.assertIn('observer-armed', [row['kind'] for row in rows])

    def test_load_failure_still_detaches(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'capture.jsonl'
            session = Session(fail=True)
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError, 'load failed'):
                observer.observe(self.args(output), Device(session))
            self.assertTrue(session.detached)
            self.assertNotIn('observer-armed', output.read_text())

    def test_existing_capture_not_overwritten(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'capture.jsonl'
            output.write_text('preserved')
            with self.assertRaises(FileExistsError):
                observer.observe(self.args(output), Device(Session()))
            self.assertEqual(output.read_text(), 'preserved')


if __name__ == '__main__':
    unittest.main()
