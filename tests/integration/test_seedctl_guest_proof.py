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
