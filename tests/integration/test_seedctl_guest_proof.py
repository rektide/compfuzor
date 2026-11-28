"""Fast, no-QEMU checks at the host verdict boundary."""

import importlib.util
from pathlib import Path

import pytest


SPEC = importlib.util.spec_from_file_location('guest_proof', Path(__file__).with_name('seedctl-guest-proof.py'))
PROOF = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PROOF)
FRAME = 'SEEDCTL-PROOF new-run b-g2 '


@pytest.mark.parametrize(('content', 'message'), [
    ('', 'no volatile guest verdict'),
    ('SEEDCTL-PROOF old-run b-g2 PASS\n', 'stale'),
    (FRAME + 'FAIL setup\n', 'expected guest PASS'),
    (FRAME + 'PASS', 'truncated'),
    ((FRAME + 'PASS\n') * 2, 'invalid or duplicate'),
    ((FRAME + 'DATA live {}\n') * 2 + FRAME + 'PASS\n', 'invalid or duplicate'),
])
def test_verdict_refusals(tmp_path, content, message):
    channel = tmp_path / 'channel.log'
    channel.write_text(content)
    with pytest.raises(PROOF.ProofError, match=message):
        PROOF.read_channel(channel, 'new-run', 'b-g2')


def test_verdict_saves_exact_named_records(tmp_path):
    channel = tmp_path / 'channel.log'
    channel.write_text(FRAME + 'DATA live {"rootId":257}\n' + FRAME + 'PASS\n')
    assert PROOF.read_channel(channel, 'new-run', 'b-g2') == {'live': {'rootId': 257}}
    assert (tmp_path / 'b-g2-live.json').is_file()


def test_boot_compares_firmware_entry_id_not_the_esp_path():
    entry = 'debian-test.conf'
    pair = dict(rootId=257, slotUuid='slot-id', slot='image/guest/amd64/20261128-0615', kernel='test', pin=entry,
                entry=f'loader/entries/{entry}')
    expected = dict(diskGpt='disk-gpt', rootId=257, rootUuid='slot-id', slot=pair['slot'], kernel='test',
                    entry=entry, selection='first')
    live = dict(expected, serial='DISK-B', machineIdSha256='machine-hash', fsUuid='fs-id', espPartUuid='esp-id')
    status = {'evidence': {'pair': dict(pending=None, switching=None, active=None, current={'firstPair': True})},
              'checked': {'selected': dict(selectorsMatch=True, pair=pair)}, 'notes': [],
              'disk': {'identity': {'gpt': 'disk-gpt'}}}
    assert PROOF.verify_boot({'live': live, 'status': status}, expected, 'DISK-B')['entry'] == entry
    live['entry'] = pair['entry']
    with pytest.raises(PROOF.ProofError, match='entry differs'):
        PROOF.verify_boot({'live': live, 'status': status}, expected, 'DISK-B')
