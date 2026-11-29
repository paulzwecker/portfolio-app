"""Fetch the SEC snapshots and checksum-pinned primary documents for a reviewed manifest."""

import argparse
import hashlib
import json
import os
import re
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

from preview import filing_url, inspect_filing


def fetch(url, user_agent):
    request = Request(
        url, headers={"User-Agent": user_agent, "Accept-Encoding": "identity"}
    )
    with urlopen(request, timeout=40) as response:
        return response.read()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument(
        "destination", type=Path, help="new directory for an immutable capture"
    )
    args = parser.parse_args()
    agent = os.getenv("SEC_USER_AGENT", "").strip()
    if "@" not in agent:
        parser.error("Set SEC_USER_AGENT to the application name and contact email")
    manifest = json.loads(args.manifest.read_text())
    cik = manifest["cik"]
    if not re.fullmatch(r"[0-9]{10}", cik):
        parser.error("Expected a ten-digit SEC CIK")
    if args.destination.exists():
        parser.error(
            "Destination already exists. Reuse the capture or choose a new directory"
        )
    args.destination.parent.mkdir(parents=True, exist_ok=True)
    requests = [
        ("submissions.json", f"https://data.sec.gov/submissions/CIK{cik}.json", None),
        (
            "companyfacts.json",
            f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json",
            None,
        ),
    ]
    for filing in manifest["filings"]:
        if not re.fullmatch(r"[\w-]+\.htm", filing["document"]) or not re.fullmatch(
            r"[0-9]{10}-[0-9]{2}-[0-9]{6}", filing["accession"]
        ):
            parser.error("Invalid primary document name or accession")
        requests.append((filing["document"], filing_url(cik, filing), filing))
    with TemporaryDirectory(dir=args.destination.parent) as temporary:
        capture = Path(temporary) / "capture"
        capture.mkdir()
        for index, (name, url, filing) in enumerate(requests):
            if index:
                time.sleep(0.2)
            payload = fetch(url, agent)
            if filing is None:
                if int(json.loads(payload)["cik"]) != int(cik):
                    raise ValueError("SEC JSON issuer differs from reviewed manifest")
            else:
                list(inspect_filing(cik, filing, payload))
            (capture / name).write_bytes(payload)
            print(name, hashlib.sha256(payload).hexdigest())
        capture.rename(args.destination)


if __name__ == "__main__":
    main()
