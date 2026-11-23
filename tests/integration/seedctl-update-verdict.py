#!/usr/bin/env python3
"""Join the offline and guest evidence without reading the images or device secrets."""
import json
import re
import sys
from pathlib import Path


work = Path(sys.argv[1])


def receipt(name):
    return json.loads((work / f"{name}.json").read_text())


def boot(phase):
    s = (work / f"{phase}-serial.log").read_text(errors="replace")
    assert re.search(rf"^SEED4_PASS={phase}$", s, re.M)
    assert re.search(r"^SEED4_EXIT=0$", s, re.M)
    live = re.search(r"SEED4_LIVE=(\{[^\n]+\})$", s, re.M)
    assert live, f"missing guest observations for {phase}"
    return json.loads(live[1])


def pair(guest):
    return tuple(guest[k] for k in ["kernel", "entry", "root", "id", "uuid"])


boots = {phase: boot(phase) for phase in ["g1", "g2", "g1-again"]}
g1, g2, restored = boots.values()
assert pair(g1) == pair(restored)
assert g1["kernel"] != g2["kernel"] and g1["id"] != g2["id"] and g1["uuid"] != g2["uuid"]
assert all(x["deviceConfig"] == "matched privately" for x in [g2, restored])
proof = receipt("bridge")
ready, cold, guest = receipt("ready-g2"), proof["cold"], proof["guest"]
obs = guest["observed"]
assert obs["boot"] == "pass" and obs["deviceConfig"] == "matched" and obs["userspace"] == "multi-user.target"
assert proof["binding"] == ready["binding"] and cold["slotGeneration"] == ready["slotGeneration"]
assert cold["run"] == guest["run"] and cold["readySha256"] == guest["readySha256"]
assert (obs["kernel"], obs["entry"], obs["rootId"], obs["slotUuid"]) == (*pair(g1)[:2], *pair(g2)[3:])
for phase, selected, ret in [("forward", g2, g1), ("rollback", restored, g2)]:
    disk = receipt(f"{phase}-status")
    assert disk["truth"]["espState"]["pin"] == selected["entry"]
    assert disk["truth"]["defaultRoot"]["id"] == selected["id"]
    assert disk["checked"]["selected"]["selectorsMatch"]
    assert disk["update"]["previous"]["pair"]["slotUuid"] == ret["uuid"]
    assert disk["update"]["tip"] == receipt("received-g2")["tip"]
    assert disk["update"]["tip"]["parent"]["readOnly"]
delta = receipt("received-g3")["tip"]
assert delta["used"]["path"] == receipt("received-g2")["tip"]["path"]
assert delta["used"]["streamUuid"] == receipt("received-g2")["tip"]["sender"]["streamUuid"]
assert delta["parent"]["receivedUuid"] == delta["sender"]["streamUuid"] and delta["parent"]["readOnly"]
assert receipt("final-status")["checked"]["selected"]["pair"]["slotUuid"] == restored["uuid"]
faults = re.findall(r"^SEED4_FAULT_PASS=(\S+)$", (work / "faults.log").read_text(), re.M)
assert len(set(faults)) == 12
print(json.dumps({"boots": boots, "bridge": {"run": guest["run"], "candidate": proof["binding"]["candidate"]},
                  "deliveredAfterRollback": {"bytes": delta["bytes"], "used": delta["used"]["streamUuid"],
                                             "stream": delta["sender"]["streamUuid"]}, "faults": faults}, indent=2))
