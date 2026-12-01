#!/usr/bin/env python3
"""Capture actual build/test output, exit status and artifact hashes without tokens."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
proof = ROOT / (sys.argv[1] if len(sys.argv) > 1 else "docs/PROOF")
proof.mkdir(parents=True, exist_ok=True)
results = []
for label, arguments in [("build", ["build"]), ("ide-tests", ["test", "--show-coverage"] )]:
    command = ["bash", "scripts/dpm.sh", *arguments]
    start = datetime.datetime.now(datetime.timezone.utc).isoformat()
    process = subprocess.run(command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    (proof / f"{label}.txt").write_text("\n".join(line.rstrip() for line in process.stdout.splitlines()) + "\n")
    print(process.stdout, end="")
    results.append({"environment": "local compiler" if label == "build" else "Daml IDE reference ledger; not Canton LocalNet", "command": command, "startedAt": start, "exitCode": process.returncode})
    if process.returncode:
        break
artifacts = [{"path": str(p.relative_to(ROOT)), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in (ROOT / "contracts/.daml/dist").glob("*.dar")]
(proof / "checkpoint.json").write_text(json.dumps({"runs": results, "artifacts": artifacts}, indent=2) + "\n")
sys.exit(next((result["exitCode"] for result in results if result["exitCode"]), 0))
