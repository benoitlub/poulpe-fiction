"""Pure, bounded comparison. Model choices are names, never executable text."""
import json
from pathlib import Path


def compare(rows, rules, choose, prior=()):
    """Rows are (features, expected label). Only a strict error subset qualifies."""
    if len(rows) < 3 or len(rules) < 2:
        raise ValueError("insufficient evidence")

    def errors(rule):
        return {i for i, (x, y) in enumerate(rows) if rule(x) != y}

    baseline = errors(rules["reference"])
    options = [name for name in rules if name != "reference"]
    # Reuse only a known pattern. Each application has to pass its own tests.
    options.sort(key=lambda name: name not in prior)
    attempts = []
    best = None
    for _ in range(min(2, len(options))):
        name = choose(tuple(options), tuple(attempts))
        if name not in options:
            raise ValueError("unknown choice")
        options.remove(name)
        misses = errors(rules[name])
        attempts.append(dict(rule=name, errors=len(misses),
                             regressions=len(misses-baseline)))
        if misses < baseline and (best is None or len(misses) < best["errors"]):
            best = attempts[-1]
        if not misses:
            break
    return dict(cases=len(rows), reference_errors=len(baseline), trials=attempts,
                selected=best["rule"] if best else None,
                decision="human_review" if best else "no_change")


def lessons(records):
    return [entry["selected"] for entry in records
            if entry.get("decision") == "human_review"]


def read_history(path):
    if not Path(path).exists():
        return []
    value = json.loads(Path(path).read_text())
    if value["version"] != 1 or not isinstance(value["history"], list):
        raise ValueError("invalid experiment history")
    return value["history"][-10:]


def record(history, reports, output):
    # Identical runs are not independent confirmations.
    batches = list(history)
    if not batches or batches[-1] != reports:
        batches.append(reports)
    payload = dict(version=1, history=batches[-10:],
                   patterns=sorted(set(lessons(reports.values()))))
    path = Path(output)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, sort_keys=True, indent=2)+"\n")
    tmp.replace(path)
