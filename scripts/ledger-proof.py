#!/usr/bin/env python3
"""Trusted synthetic harness for a local Canton sandbox; never a public BFF.

Writes actual JSON API requests/responses and asserts semantic outcomes.
No token, bank reference, photograph or real person is used.
"""
import datetime as dt
import hashlib
import json
from pathlib import Path
import uuid
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parent.parent
URL = "http://127.0.0.1:17575"
RUN = uuid.uuid4().hex[:10]
records = []


def request(label, path, body=None, reject=False):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(URL + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            status, raw = response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read().decode()
    try:
        result = json.loads(raw)
    except json.JSONDecodeError:
        result = raw
    records.append({"label": label, "path": path, "request": body, "status": status, "response": result})
    (ROOT / "docs/PROOF/ledger-api-run.json").write_text(json.dumps({"environment": "Canton 3.6.3 single-participant sandbox; unauthenticated trusted synthetic harness, not LocalNet or production", "runId": RUN, "records": records}, indent=2) + "\n")
    if reject:
        assert 400 <= status < 500, (label, status, result)
        assert isinstance(result, dict) and result.get("code"), (label, "No structured ledger rejection", result)
    else:
        assert status == 200, (label, status, result)
    print(f"{label}: HTTP {status}", flush=True)
    return result


def submit(label, actors, command, reject=False, command_id=None):
    return request(label, "/v2/commands/submit-and-wait-for-transaction", {"commands": {
        "commandId": command_id or f"retainflow-{RUN}-{uuid.uuid4().hex[:12]}",
        "userId": "participant_admin", "actAs": actors, "commands": [command],
    }}, reject)


def exercise(label, actors, contract_id, choice, arguments, reject=False):
    # Canton JSON values encode Daml Int as decimal strings, not JSON numbers.
    arguments = {key: str(value) if key == "milestoneIndex" else value for key, value in arguments.items()}
    return submit(label, actors, {"ExerciseCommand": {"templateId": "#retainflow:RetainFlow.Agreement:Agreement", "contractId": contract_id, "choice": choice, "choiceArgument": arguments}}, reject)


def created(result):
    events = [event["CreatedEvent"] for event in result["transaction"]["events"] if "CreatedEvent" in event]
    assert len(events) == 1, result
    assert result["transaction"]["updateId"]
    return events[0]["contractId"], events[0]["createArgument"]


version = request("Actual node version", "/v2/version")
assert version["version"] == "3.6.3"
client, worker, outsider = [request(f"Allocate {role}", "/v2/parties", {"partyIdHint": f"rf-{RUN}-{role}"})["partyDetails"]["party"] for role in ["brother-client", "hired-painter", "outsider"]]
terms = {
    "projectId": f"fictional-painting-{RUN}",
    "scope": "Fictional rehearsal: paint one room at the client's own property",
    "materialsResponsibility": "Client supplies primer, paint and filler",
    "laborResponsibility": "Hired worker supplies tools, labor and cleanup",
    "disputePath": "Both parties agree correction or payment; no mandatory reviewer",
    "totalKobo": "12000000",
    "milestones": [
        {"title": title, "amountKobo": amount, "acceptanceCriteria": criterion, "dueDate": "2030-01-17"}
        for title, amount, criterion in [
            ("Preparation", "3000000", "Cracks filled, surfaces sanded, fittings protected"),
            ("Painting", "6000000", "Primer and two even coats with no runs"),
            ("Inspection", "3000000", "Touch-ups accepted and site cleaned"),
        ]
    ],
}
proposal_result = submit("Client creates proposal", [client], {"CreateCommand": {
    "templateId": "#retainflow:RetainFlow.Agreement:Proposal",
    "createArguments": {"client": client, "contractor": worker, "terms": terms, "expiresAt": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=7)).isoformat()},
}})
proposal, _ = created(proposal_result)
accept_command = {"ExerciseCommand": {"templateId": "#retainflow:RetainFlow.Agreement:Proposal", "contractId": proposal, "choice": "Accept", "choiceArgument": {}}}
submit("Reject client accepting for worker", [client], accept_command, reject=True)
active, _ = created(submit("Worker separately accepts", [worker], accept_command))
submit("Reject duplicate acceptance", [worker], accept_command, reject=True)

digest = hashlib.sha256(b"RetainFlow synthetic evidence fixture. No real photograph.").hexdigest()
for index in range(3):
    stale = active
    active, _ = created(exercise(f"Worker submits milestone {index + 1}", [worker], active, "SubmitWork", {"milestoneIndex": index, "sha256": digest, "storageReference": f"private:synthetic-{RUN}-{index}", "notes": "Synthetic fixture, not real work evidence"}))
    exercise("Reject worker self-approval", [worker], active, "ApproveWork", {"milestoneIndex": index}, reject=True)
    if index == 0:
        active, _ = created(exercise("Client requests correction", [client], active, "RequestCorrection", {"milestoneIndex": index, "reason": "Rehearsal: sand window reveal"}))
        active, _ = created(exercise("Worker resubmits corrected evidence", [worker], active, "SubmitWork", {"milestoneIndex": index, "sha256": digest, "storageReference": "private:synthetic-revision", "notes": "Rehearsal correction"}))
        active, _ = created(exercise("Client records dispute", [client], active, "OpenDispute", {"raisedBy": client, "milestoneIndex": index, "reason": "Rehearsal: coverage disputed"}))
        exercise("Reject dispute bypass", [client], active, "ApproveWork", {"milestoneIndex": index}, reject=True)
        active, _ = created(exercise("Worker responds", [worker], active, "RespondToDispute", {"respondedBy": worker, "milestoneIndex": index, "reason": "Rehearsal: both inspect"}))
        active, _ = created(exercise("Both jointly settle dispute (trusted test harness)", [client, worker], active, "ResolveDispute", {"milestoneIndex": index, "approve": True, "reason": "Synthetic joint inspection accepted"}))
    else:
        active, _ = created(exercise("Client approves; obligation created", [client], active, "ApproveWork", {"milestoneIndex": index}))
    exercise("Reject stale command", [client], stale, "ApproveWork", {"milestoneIndex": index}, reject=True)
    active, _ = created(exercise("Client self-reports fictional payment", [client], active, "ReportPayment", {"milestoneIndex": index, "reference": "REHEARSAL-NO-MONEY-MOVED"}))
    reported = active
    active, _ = created(exercise("Worker acknowledges fictional report", [worker], active, "AcknowledgePayment", {"milestoneIndex": index}))
    exercise("Reject duplicate receipt", [worker], reported, "AcknowledgePayment", {"milestoneIndex": index}, reject=True)

exercise("Reject outsider command", [outsider], active, "CloseJob", {}, reject=True)
closed, snapshot = created(exercise("Both close the synthetic job", [client, worker], active, "CloseJob", {}))
assert all(p["stage"] == "PaymentAcknowledged" for p in snapshot["progress"])
exercise("Reject duplicate finalization", [client, worker], active, "CloseJob", {}, reject=True)
print(f"Verified synthetic closed-job contract: {closed}", flush=True)
