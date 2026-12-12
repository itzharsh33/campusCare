"""Run live retrieval and use observed source IDs to measure corpus coverage."""
import argparse
import json
from pathlib import Path
from statistics import median
from time import monotonic

from app.config import ServiceError
from app.orchestration import answer_question, resolve_concerns, search
from app.provider import client
from app.retrieval import evidence_for
from app.schemas import Scope


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--answers", action="store_true", help="Generate answers to measure source match and unsupported-question handling")
    args = parser.parse_args()
    client()
    cases = json.loads((Path(__file__).parent.parent / "data/evaluation/questions.json").read_text(encoding="utf-8"))
    hits = {"vector": 0, "hybrid": 0}
    demonstrated = {"vector": [], "hybrid": [], "answer": []}
    citations = observed_citations = unsupported = need_next_step = good_next_steps = 0
    for case in cases:
        question, expected = case["question"], set(case["expected"])
        scope = Scope(question=question, userId="offline-evaluation", collection="UNIVERSITY")
        if expected:
            began = monotonic()
            vectors = evidence_for(scope, [(question, None)], mode="vector")
            demonstrated["vector"].append(monotonic()-began)
            began = monotonic()
            hybrid = search(scope, resolve_concerns(scope))
            demonstrated["hybrid"].append(monotonic()-began)
            for label, result in (("vector", vectors), ("hybrid", hybrid)):
                hits[label] += bool(expected.intersection(item.citation.documentId for item in result))
        if args.answers:
            began = monotonic()
            answer = answer_question(scope)
            demonstrated["answer"].append(monotonic()-began)
            if expected:
                citations += sum(item.documentId in expected for item in answer.citations)
                observed_citations += len(answer.citations)
                need_next_step += 1
                good_next_steps += bool(answer.nextSteps)
            else:
                unsupported += answer.insufficientEvidence
    supported = sum(bool(case["expected"]) for case in cases)
    result = {label: {"hits": hits[label], "supported_questions": supported, "median_latency_seconds": round(median(demonstrated[label]), 3)} for label in hits}
    if args.answers:
        result["answers"] = {"citations_matching_expected_document": citations, "observed_citations": observed_citations, "unsupported_reported_as_insufficient": unsupported, "unsupported_questions": len(cases)-supported, "answers_with_next_step": good_next_steps, "questions_with_expected_evidence": need_next_step, "median_latency_seconds": round(median(demonstrated["answer"]), 3)}
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except ServiceError as error:
        raise SystemExit(f"Live evaluation stopped: {error.code}.") from None
