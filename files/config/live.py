"""Compare a compiled JSON map with settings read through an app's control API."""

import json


def json_equal(want, have):
    # Python considers False == 0 and True == 1, including in containers.
    if isinstance(want, bool) or isinstance(have, bool):
        return want is have
    if isinstance(want, dict) and isinstance(have, dict):
        return want.keys() == have.keys() and all(json_equal(want[k], have[k]) for k in want)
    if isinstance(want, list) and isinstance(have, list):
        return len(want) == len(have) and all(json_equal(a, b) for a, b in zip(want, have))
    return want == have


def plan_settings(desired, actual, *, deferred, blocked):
    """Report only declared keys; no-op writes aren't required even on read-only keys."""
    rows = []
    for key, value in sorted(desired.items()):
        row = {"kind": "setting", "key": key, "desired": value}
        if key in actual:
            row["actual"] = actual[key]
        if key in deferred:
            row.update(status="deferred", reason=deferred[key])
        elif key not in actual:
            row.update(status="error", reason="not in the live settings registry")
        elif json_equal(value, actual[key]):
            row.update(status="match")
        elif key in blocked:
            row.update(status="error", reason=blocked[key])
        else:
            row.update(status="drift")
        rows.append(row)
    return rows


def report(rows, *, as_json=False, unmanaged=None):
    counts = {status: sum(r["status"] == status for r in rows)
              for status in ("match", "drift", "deferred", "error")}
    if as_json:
        output = {"counts": counts, "items": rows}
        if unmanaged is not None:
            output["unmanaged_settings"] = unmanaged
        print(json.dumps(output, ensure_ascii=False))
    else:
        for row in rows:
            status = row["status"]
            if status == "match":
                continue
            have = json.dumps(row["actual"], ensure_ascii=False) if "actual" in row else "(missing)"
            want = json.dumps(row["desired"], ensure_ascii=False)
            reason = f" ({row['reason']})" if "reason" in row else ""
            key = json.dumps(row["key"], ensure_ascii=False)
            print(f"{status.upper()} {row['kind']} {key}: live {have}; wanted {want}{reason}")
        print(", ".join(f"{count} {status}" for status, count in counts.items()))
        if unmanaged is not None:
            for key in unmanaged:
                print(f"UNMANAGED {key}")
    return 2 if counts["error"] else 1 if counts["drift"] else 0
