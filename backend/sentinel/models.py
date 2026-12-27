from dataclasses import dataclass, field, asdict
import hashlib
import json


@dataclass
class Series:
    labels: dict[str, str]
    points: list[tuple[float, float]]


@dataclass
class Anomaly:
    category: str
    severity: str
    resource: dict[str, str]
    summary: str
    evidence: dict
    confidence: float = .8
    uncertainty: str = "Metrics indicate a probable condition; cause is unconfirmed."

    @property
    def fingerprint(self):
        identity = {k: v for k, v in self.resource.items() if k not in {"uid", "container_id", "image", "reason", "phase", "condition", "environment"}}
        return hashlib.sha256(json.dumps([self.category, identity], sort_keys=True).encode()).hexdigest()

    def to_dict(self):
        return {**asdict(self), "fingerprint": self.fingerprint}


@dataclass
class Collection:
    series: dict[str, list[Series]] = field(default_factory=dict)
    failures: dict[str, str] = field(default_factory=dict)
    gaps: list[dict] = field(default_factory=list)
    unavailable: list[str] = field(default_factory=list)
    retired_resources: list[dict] = field(default_factory=list)
    interface_inventories: dict[str, dict] = field(default_factory=dict)
