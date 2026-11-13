#!/usr/bin/env python3
"""Log selected Windows settings APIs without invoking device/firmware controls."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import threading
import time


def arguments(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--settings-pid', action='append', type=int, default=[])
    parser.add_argument('--wmi-pid', action='append', type=int, default=[])
    parser.add_argument('--seconds', type=int, default=1800)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(argv)
    pids = args.settings_pid + args.wmi_pid
    if not pids or any(pid <= 0 for pid in pids):
        parser.error('Supply at least one positive --settings-pid or --wmi-pid')
    if len(set(pids)) != len(pids):
        parser.error('Select each PID only once')
    if args.seconds <= 0:
        parser.error('--seconds must be positive')
    return args


def observe(args, device, waiter=None):
    root = Path(__file__).resolve().parent
    stop = Path(str(args.output) + '.stop')
    sessions, scripts = [], []
    lock = threading.Lock()
    waiter = waiter or threading.Event()
    # Exclusive creation: never overwrite earlier evidence.
    with args.output.open('x', encoding='utf-8') as log:
        def record(value):
            value['observed_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            line = json.dumps(value)
            with lock:
                log.write(line + '\n')
                log.flush()
                print(line, flush=True)

        try:
            if stop.exists():
                raise FileExistsError(f'Choose a new output: stop marker already exists: {stop}')
            record({'kind': 'observer-start', 'seconds': args.seconds,
                    'settings_pids': args.settings_pid, 'wmi_pids': args.wmi_pid,
                    'frida': getattr(args, 'frida_version', None)})
            attached = 0
            for profile, pids in [('settings', args.settings_pid), ('wmi', args.wmi_pid)]:
                source = (root / f'{profile}.js').read_text(encoding='utf-8')
                for pid in pids:
                    session = device.attach(pid)
                    sessions.append(session)
                    script = session.create_script(source)
                    scripts.append(script)
                    script.on('message', lambda message, data, p=pid, k=profile:
                              record({'pid': p, 'profile': k, 'message': message}))
                    script.load()
                    attached += 1
                    record({'kind': 'attached', 'pid': pid, 'profile': profile,
                            'script_sha256': hashlib.sha256(source.encode()).hexdigest()})
            record({'kind': 'observer-armed', 'attached_count': attached, 'stop_file': str(stop)})
            deadline = time.monotonic() + args.seconds
            while time.monotonic() < deadline and not stop.exists():
                waiter.wait(min(1, max(0, deadline - time.monotonic())))
        finally:
            for session in sessions:
                try:
                    session.detach()
                except Exception as error:
                    record({'kind': 'detach-error', 'error': str(error)})
            record({'kind': 'observer-stopped'})


def main():
    args = arguments()
    import frida  # Installed only on the Windows observation host.
    args.frida_version = frida.__version__
    observe(args, frida.get_local_device())


if __name__ == '__main__':
    main()
