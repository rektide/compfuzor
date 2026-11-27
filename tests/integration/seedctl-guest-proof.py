#!/usr/bin/env python3
"""Disposable amd64 OVMF first-install and independent boot proofs."""

import argparse
import base64
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import uuid


class ProofError(RuntimeError):
    pass


def require(condition, message):
    if not condition:
        raise ProofError(message)


def save(path, value):
    with path.open('x', encoding='utf-8') as out:
        json.dump(value, out, indent=2)
        out.write('\n')


def copy_image(path, dest):
    path = path.absolute()
    require(stat.S_ISREG(path.lstat().st_mode), f'{path}: not a regular file (symlinks are not accepted)')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        before = os.fstat(fd)
        require(stat.S_ISREG(before.st_mode) and before.st_size >= 512 and before.st_size % 512 == 0,
                f'{path}: not a nonempty, sector-aligned regular image')

        def stable():
            def identity(s):
                return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns

            require(identity(path.lstat()) == identity(before), f'{path}: input changed during copy')
            attached = subprocess.check_output(['losetup', '--associated', str(path)], text=True)
            require(not attached.strip(), f'{path}: detach host loops first')

        stable()
        pinned = f'/proc/self/fd/{fd}'
        info = json.loads(subprocess.check_output(['qemu-img', 'info', '--output=json', pinned], pass_fds=(fd,)))
        require(info['format'] == 'raw', f'{path}: expected raw, found {info["format"]}')
        subprocess.run(['cp', '--reflink=auto', '--sparse=auto', '--', pinned, dest], pass_fds=(fd,), check=True)
        dest.chmod(0o600)
        stable()
        return {'path': str(path), 'bytes': before.st_size, 'dev': before.st_dev, 'inode': before.st_ino,
                'mtimeNs': before.st_mtime_ns}
    finally:
        os.close(fd)


def read_channel(path, run, label):
    require(path.exists() and path.stat().st_size, f'{label}: no volatile guest verdict')
    require(path.stat().st_size <= 1 << 20, f'{label}: proof channel exceeds 1 MiB')
    frame = f'SEEDCTL-PROOF {run} {label} '
    data = path.read_text(encoding='utf-8')
    lines = data.splitlines()
    require(data.endswith('\n') and all(line.startswith(frame) for line in lines),
            f'{label}: truncated, stale, or unexpected proof frame')
    records = {}
    for line in lines[:-1]:
        kind, _, rest = line[len(frame):].partition(' ')
        name, _, body = rest.partition(' ')
        require(kind == 'DATA' and re.fullmatch(r'[a-z-]+', name) and name not in records,
                f'{label}: invalid or duplicate proof record: {name}')
        record = json.loads(body)
        require(isinstance(record, dict), f'{label}: {name} is not a JSON object')
        records[name] = record
        save(path.parent / f'{label}-{name}.json', record)
    require(lines[-1] == frame + 'PASS', f'{label}: expected guest PASS, got {lines[-1][len(frame):]}')
    return records


def boot(work, args, run, label, disks, guest_args):
    vars_name = f'{label}-vars.fd'
    shutil.copyfile(args.ovmf_dir / 'OVMF_VARS_4M.fd', work / vars_name)
    script = Path(__file__).with_suffix('.sh').read_bytes()
    stem = f'seedctl-proof-{run}'
    service = f'''[Unit]
ConditionPathExists=!/etc/initrd-release
After=multi-user.target
[Service]
Type=oneshot
TimeoutStartSec=infinity
ImportCredential={stem}
ExecStart=/bin/bash ${{CREDENTIALS_DIRECTORY}}/{stem} {' '.join([run, label, *guest_args])}
'''
    timer = f'[Unit]\nConditionPathExists=!/etc/initrd-release\n[Timer]\nOnActiveSec=1s\nUnit={stem}.service\n'
    # Hardware virtualization when the host has it; this host's firmware locks
    # SVM off (dmesg: "kvm_amd: SVM not supported" though cpuid shows svm), so
    # the fallback is TCG, where a full desktop boot takes minutes.
    accel = ['-accel', 'kvm'] if os.access('/dev/kvm', os.R_OK | os.W_OK) else ['-accel', 'tcg,thread=multi']
    command = ['qemu-system-x86_64', '-no-user-config', '-nodefaults', '-machine', 'q35',
               *accel, '-cpu', 'max', '-smp', '4', '-m', '4G',
               '-nic', 'none', '-display', 'none', '-monitor', 'none', '-no-reboot', '-qmp', 'stdio',
               '-drive', 'if=pflash,format=raw,readonly=on,file=OVMF_CODE.fd',
               '-drive', f'if=pflash,format=raw,file={vars_name}',
               '-serial', f'file:{label}-serial.log',
               '-chardev', f'file,id=proof,path={label}-channel.log', '-device', 'virtio-serial-pci,id=proofbus',
               '-device', 'virtserialport,bus=proofbus.0,chardev=proof,name=org.compfuzor.seedctl.proof']
    for index, (image, serial) in enumerate(disks):
        drive = f'disk{index}'
        command += ['-drive', f'if=none,id={drive},format=raw,file={image}',
                    '-device', f'nvme,drive={drive},serial={serial}' + (',bootindex=1' if index == 0 else '')]
    for name, body in [(stem, script), (f'systemd.extra-unit.{stem}.service', service.encode()),
                       (f'systemd.extra-unit.{stem}.timer', timer.encode()),
                       (f'systemd.unit-dropin.multi-user.target~{stem}', f'[Unit]\nWants={stem}.timer\n'.encode())]:
        command += ['-smbios', f'type=11,value=io.systemd.credential.binary:{name}={base64.b64encode(body).decode()}']
    save(work / f'{label}-qemu.argv.json', command)
    qmp_path = work / f'{label}-qmp.jsonl'
    with qmp_path.open('xb') as qmp, (work / f'{label}-qemu.log').open('xb') as err:
        with subprocess.Popen(command, cwd=work, stdin=subprocess.PIPE, stdout=qmp, stderr=err) as proc:
            try:
                try:
                    proc.stdin.write(b'{"execute":"qmp_capabilities"}\n')
                    proc.stdin.flush()
                except BrokenPipeError:
                    pass  # QEMU could already have failed to launch; see its log.
                rc = proc.wait(timeout=args.timeout)
            except BaseException:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
                raise
    try:
        records = read_channel(work / f'{label}-channel.log', run, label)
    except ProofError as e:
        raise ProofError(f'{e} (QEMU exit {rc}; see {label}-serial.log and {label}-qemu.log)') from e
    shutdown = [e['data'] for e in map(json.loads, qmp_path.read_text().splitlines()) if e.get('event') == 'SHUTDOWN']
    require(rc == 0 and len(shutdown) == 1 and shutdown[0].get('guest') is True and
            shutdown[0].get('reason') == 'guest-shutdown',
            f'{label}: PASS was not followed by clean guest poweroff (exit {rc}, QMP {shutdown})')
    return records


def first_install(records, args):
    boundaries = ('received', 'ready', 'selected')
    layout = ('layout-plan', 'layout') if not args.prelaid else ()
    require(tuple(records) == ('live', *layout, 'inspect', 'plan-show', *boundaries), 'A: unexpected artifact sequence')
    live, saved = records['live'], records['inspect']['saved']
    intent, plan_id = saved['intent'], saved['id']
    show = records['plan-show']
    require(re.fullmatch(r'install-v1-[a-f0-9]{64}', plan_id) and show['id'] == plan_id and show['intent'] == intent,
            'A: plan show differs from saved inspection')
    gpt = intent['target']['gpt']
    require(intent['method'] == 'live' and intent['source']['disk']['gpt'] == live['diskGpt'] != gpt and
            intent['source']['fs'] == live['fsUuid'] and intent['live']['slotId'] == live['rootId'] and
            intent['live']['slotUuid'] == live['rootUuid'] and intent['boot']['id'] == live['entry'] and
            live['serial'] == args.a_serial and intent['generation'] == args.generation and intent['tag'] == args.tag,
            'A: saved plan does not bind the declared live source and install request')
    if layout:
        require(records['layout-plan']['saved']['id'] == records['layout']['id'] and records['layout']['after']['gpt'] == gpt,
                'A: layout and install target identities differ')
    last = records['selected']
    for boundary in boundaries:
        result = records[boundary]
        require(result['phase'] == boundary and result['mountsReleased'] is True and result['planId'] == plan_id and
                result['attempt'] == last['attempt'] and result['received'] == last['received'],
                f'A: {boundary} diverged from the saved plan/attempt/receive or left mounts')
    pair = last['current']
    require(pair['slot'] == intent['slot'] and pair['entry'] == intent['boot']['entry']['path'] and
            pair['pin'] == intent['boot']['id'] and pair['kernel'] == live['kernel'],
            'A: selection differs from reviewed slot/entry/kernel')
    return plan_id, last['attempt'], pair_tuple(pair, gpt, 'first')


def pair_tuple(pair, gpt, selection):
    return {'diskGpt': gpt, 'rootId': pair['rootId'], 'rootUuid': pair['slotUuid'], 'slot': pair['slot'],
            'kernel': pair['kernel'], 'entry': pair['pin'], 'selection': selection}


def verify_boot(records, expected, serial):
    continuity = ('continuity',) if expected['selection'] != 'first' else ()
    require(tuple(records) == ('live', 'status', *continuity), 'B: unexpected artifact sequence')
    live, status = records['live'], records['status']
    journal = status['evidence']['pair']
    require(journal and not journal['pending'] and not journal['switching'], 'B: missing pair journal or pending pair')
    selection = journal['active']['selected'] if journal['active'] else 'first' if journal['current'] else None
    checked = status['checked']['selected']
    require(checked and checked['selectorsMatch'] is True, f'B: selected pair readback failed: {status["notes"]}')
    pair = checked['pair']
    require(live['serial'] == serial and live['diskGpt'] == status['disk']['identity']['gpt'] and pair['pin'] == live['entry'] and
            pair['entry'] == f'loader/entries/{live["entry"]}',
            'B: wrong disk or EFI boot entry differs from normal pin')
    observed = pair_tuple(pair, live['diskGpt'], selection)
    for key, value in observed.items():
        if key != 'selection':
            require(live[key] == value, f'B: live {key} {live[key]!r} differs from selected {value!r}')
    observed.update({key: live[key] for key in ('machineIdSha256', 'fsUuid', 'espPartUuid', 'serial')})
    for key, value in expected.items():
        require(observed[key] == value, f'B: expected {key} {value!r}, observed {observed[key]!r}')
    if continuity:
        require(records['continuity'] == {'policy': 'same-machine-v1', 'result': 'matched', 'selected': selection,
                                          'comparedTo': 'old' if selection == 'next' else 'next'},
                'B: device continuity verdict does not bind both slots')
    return observed


def token(pattern):
    def parse(value):
        if not re.fullmatch(pattern, value):
            raise argparse.ArgumentTypeError(f'{value!r} must match {pattern}')
        return value
    return parse


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument('--work-dir', required=True, type=Path, help='private mode-0700 output parent')
    common.add_argument('--evidence', required=True, choices=('clean-build', 'clean-derivative', 'fixture'),
                        help='declared input provenance')
    common.add_argument('--b', required=True, type=Path, help='cold raw B input (read-only; boot a copy)')
    common.add_argument('--b-serial', required=True, type=token(r'[A-Za-z0-9_-]{1,20}'))
    common.add_argument('--timeout', type=int, default=1200, help='per guest, in seconds')
    common.add_argument('--ovmf-dir', type=Path, default=Path('/usr/share/OVMF'))
    commands = parser.add_subparsers(dest='mode', required=True)
    install = commands.add_parser('install', parents=[common], help='boot A + blank B, then B alone')
    install.add_argument('--a', required=True, type=Path, help='cold bootable raw A input (read-only; boot a copy)')
    install.add_argument('--a-serial', required=True, type=token(r'[A-Za-z0-9_-]{1,20}'))
    install.add_argument('--generation', required=True, type=token(r'[0-9]{8}'))
    install.add_argument('--tag', required=True, type=token(r'[a-z0-9][a-z0-9-]{0,39}'))
    install.add_argument('--prelaid', action='store_true', help='B already has an empty seed GPT layout')
    probe = commands.add_parser('probe', parents=[common], help='boot B alone and compare to an expected pair')
    probe.add_argument('--label', required=True, type=token(r'[a-z0-9][a-z0-9-]{0,29}'))
    probe.add_argument('--expect', required=True, type=Path, help='expected pair JSON, see seedctl-guest-proof.md')
    args = parser.parse_args()

    os.umask(0o077)
    require(platform.system() == 'Linux' and platform.machine() == 'x86_64' and os.geteuid() != 0,
            'run as a non-root user on x86-64 Linux')
    require(args.timeout > 0, '--timeout must be positive')
    parent = args.work_dir.resolve(strict=True)
    s = parent.stat()
    require(stat.S_ISDIR(s.st_mode) and s.st_uid == os.getuid() and stat.S_IMODE(s.st_mode) == 0o700,
            '--work-dir must be an owned mode-0700 directory')
    work = Path(tempfile.mkdtemp(prefix=f'{args.evidence}-{args.mode}-', dir=parent))
    print(work, flush=True)  # the only stdout line, so CI can capture the output path
    run = str(uuid.uuid4())
    receipt = {'schema': 'seedctl-guest-proof-v1', 'evidence': args.evidence, 'mode': args.mode, 'run': run}
    try:
        shutil.copyfile(args.ovmf_dir / 'OVMF_CODE_4M.fd', work / 'OVMF_CODE.fd')
        inputs = {'b': copy_image(args.b, work / 'B.raw')}
        if args.mode == 'install':
            inputs['a'] = copy_image(args.a, work / 'A.raw')
            require((inputs['a']['dev'], inputs['a']['inode']) != (inputs['b']['dev'], inputs['b']['inode']) and
                    args.a_serial != args.b_serial, 'A and B must be distinct images and serials')
        save(work / 'inputs.json', {**receipt, 'images': inputs, 'bSerial': args.b_serial, **(
            {'aSerial': args.a_serial, 'generation': args.generation, 'tag': args.tag, 'prelaid': args.prelaid}
            if args.mode == 'install' else {'expectedFrom': str(args.expect.absolute())})})
        if args.mode == 'install':
            a = boot(work, args, run, 'a-install', [('A.raw', args.a_serial), ('B.raw', args.b_serial)],
                     ['install', args.b_serial, args.a_serial, args.generation, args.tag, 'prelaid' if args.prelaid else 'blank'])
            plan, attempt, expected = first_install(a, args)
            receipt.update(planId=plan, attempt=attempt)
            label = 'b-g1'
        else:
            expected = json.loads(args.expect.read_text(encoding='utf-8'))
            label = args.label
        required = {'diskGpt', 'rootId', 'rootUuid', 'slot', 'kernel', 'entry', 'selection'}
        optional = {'machineIdSha256', 'fsUuid', 'espPartUuid', 'serial'}
        require(isinstance(expected, dict) and required <= set(expected) <= required | optional and
                expected['selection'] in ('first', 'next', 'old') and type(expected['rootId']) is int and
                expected['rootId'] >= 256 and all(isinstance(expected[k], str) and expected[k] for k in expected if k != 'rootId'),
                '--expect must contain the expected pair tuple, including selection')
        save(work / 'expected.json', expected)
        b = boot(work, args, run, label, [('B.raw', args.b_serial)], ['probe', args.b_serial])
        observed = verify_boot(b, expected, args.b_serial)
        if args.mode == 'install':
            for key in ('machineIdSha256', 'fsUuid', 'rootUuid', 'diskGpt', 'espPartUuid'):
                require(a['live'][key] != observed[key], f'A and B share {key}')
        save(work / 'verdict.json', {**receipt, 'result': 'PASS', 'boot': label, 'guestPoweroff': True,
                                    'observed': observed, 'image': 'B.raw', 'continuity': b.get('continuity')})
    except Exception as error:
        save(work / 'failure.json', {**receipt, 'result': 'FAIL', 'error': str(error)})
        raise


def interrupt(signum, _frame):
    raise ProofError(f'interrupted by {signal.Signals(signum).name}')


if __name__ == '__main__':
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupt)
    try:
        main()
    except (ProofError, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as e:
        sys.exit(f'seedctl guest proof: {e}')
