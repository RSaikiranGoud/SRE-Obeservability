import { Badge, Empty, Panel, StaleBanner } from "../ui";
import {
  DIAGNOSIS_STATUS_LABEL,
  FINDING_KIND_LABEL,
  type StoredInvestigationView,
} from "../../services/incidents/investigationView";

function statusTone(status: StoredInvestigationView["diagnosisStatus"]) {
  if (status === "confirmed") return "green";
  if (status === "probable") return "amber";
  if (status === "insufficient_evidence") return "blue";
  return "neutral";
}

export function StoredInvestigation({
  investigation,
  stale = false,
}: {
  investigation: StoredInvestigationView;
  stale?: boolean;
}) {
  if (investigation.diagnosisStatus === "not_investigated") {
    return (
      <Panel title="Stored investigation" subtitle="Read-only backend RCA">
        {stale && (
          <StaleBanner>
            This stored investigation is stale. Refresh to load the latest backend revision.
          </StaleBanner>
        )}
        <Empty
          title="No stored investigation"
          description="The backend has no investigation revision for this incident. Simulated hypotheses were not loaded."
        />
      </Panel>
    );
  }

  return (
    <div className="stored-investigation">
      {stale && (
        <StaleBanner>
          This stored investigation is stale. Refresh to load the latest backend revision.
        </StaleBanner>
      )}
      <Panel
        title="Stored investigation"
        subtitle="Read-only RCA from the backend investigation store"
        action={<Badge>STORED RECORD</Badge>}
      >
        <div className="stored-investigation-meta">
          <Badge tone={statusTone(investigation.diagnosisStatus)}>
            {DIAGNOSIS_STATUS_LABEL[investigation.diagnosisStatus]}
          </Badge>
          {investigation.findingKind !== "none" && (
            <Badge tone={investigation.findingKind === "llm_advisory" ? "purple" : "green"}>
              {FINDING_KIND_LABEL[investigation.findingKind]}
            </Badge>
          )}
          {investigation.advisory && <Badge tone="purple">ADVISORY</Badge>}
        </div>
        <dl className="detail-grid">
          <dt>Incident</dt>
          <dd>
            <code>{investigation.incidentId}</code>
          </dd>
          <dt>Revision</dt>
          <dd>
            {investigation.revision ?? "Unavailable"}
            {investigation.revisionId ? ` · ${investigation.revisionId}` : ""}
          </dd>
          <dt>Investigated</dt>
          <dd>{investigation.createdAt ?? "Unavailable"}</dd>
          <dt>Observed</dt>
          <dd>{investigation.observedAt ?? "Unavailable"}</dd>
          <dt>Confidence</dt>
          <dd>
            {investigation.confidence == null
              ? "Unavailable"
              : `${Math.round(investigation.confidence * 100)}%`}
          </dd>
          <dt>Model</dt>
          <dd>{investigation.modelName ?? investigation.provider ?? "Unavailable"}</dd>
          <dt>Duration</dt>
          <dd>
            {investigation.durationMs == null
              ? "Unavailable"
              : `${Math.round(investigation.durationMs)} ms`}
          </dd>
          <dt>Token usage</dt>
          <dd>
            {investigation.tokenUsage?.total == null
              ? "Unavailable"
              : `${investigation.tokenUsage.total} tokens`}
          </dd>
        </dl>
        {investigation.underlyingCause && (
          <>
            <h3>Primary root cause</h3>
            <p>{investigation.underlyingCause}</p>
          </>
        )}
        {investigation.rootCause && investigation.rootCause !== investigation.underlyingCause && (
          <>
            <h3>Root-cause statement</h3>
            <p>{investigation.rootCause}</p>
          </>
        )}
        {investigation.symptoms.length > 0 && (
          <>
            <h3>Related symptoms</h3>
            <ul className="step-list">
              {investigation.symptoms.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        )}
        {investigation.contributingFactors.length > 0 && (
          <>
            <h3>Contributing factors</h3>
            <ul className="step-list">
              {investigation.contributingFactors.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        )}
        {investigation.correlatedIncidentIds.length > 0 && (
          <>
            <h3>Correlated incidents</h3>
            <ul className="step-list">
              {investigation.correlatedIncidentIds.map((id) => (
                <li key={id}>
                  <code>{id}</code>
                  {investigation.primaryIncidentId === id ? " · primary" : " · symptom"}
                </li>
              ))}
            </ul>
          </>
        )}
        {investigation.impact && (
          <>
            <h3>Observed impact</h3>
            <p>{investigation.impact}</p>
          </>
        )}
        {investigation.uncertainty && (
          <>
            <h3>Uncertainty</h3>
            <p>{investigation.uncertainty}</p>
          </>
        )}
        <p className="fine-print">Executed actions: none</p>
      </Panel>
      <Panel title="Supporting evidence" subtitle="References from the stored RCA snapshot">
        {investigation.supportingEvidence.length ? (
          <ul className="step-list">
            {investigation.supportingEvidence.map((row) => (
              <li key={row.reference}>
                <code>{row.reference}</code>
                <small title={row.resource}>
                  {row.resourceCompact}
                  {row.observedAt ? ` · ${row.observedAt}` : ""} · {row.value}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No supporting evidence"
            description="This investigation revision has no RCA evidence references."
          />
        )}
        {investigation.missingEvidence.length > 0 && (
          <>
            <h3>Missing evidence</h3>
            <ul className="step-list">
              {investigation.missingEvidence.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      <Panel title="Affected infrastructure">
        {investigation.affectedResources.length ? (
          <ul className="step-list">
            {investigation.affectedResources.map((resource, index) => (
              <li key={resource} title={resource}>
                {investigation.affectedResourcesCompact[index] ?? resource}
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No affected resources recorded"
            description="The stored RCA did not list affected infrastructure."
          />
        )}
        {investigation.relatedResources.length > 0 && (
          <>
            <h3>Related resources</h3>
            <ul className="step-list">
              {investigation.relatedResources.map((resource, index) => (
                <li key={resource} title={resource}>
                  {investigation.relatedResourcesCompact[index] ?? resource}
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {(investigation.hypotheses.length > 0 ||
        investigation.alternativeHypotheses.length > 0) && (
        <Panel
          title={
            investigation.findingKind === "llm_advisory"
              ? "LLM-generated hypotheses"
              : "Deterministic hypotheses"
          }
          subtitle={
            investigation.findingKind === "llm_advisory"
              ? "Untrusted advisory model output. Correlation is not confirmation."
              : "Playbook and detector findings from the stored diagnosis."
          }
          action={
            <Badge tone={investigation.findingKind === "llm_advisory" ? "purple" : "green"}>
              {investigation.findingKind === "llm_advisory" ? "ADVISORY" : "DETERMINISTIC"}
            </Badge>
          }
        >
          {investigation.hypotheses.map((hypothesis) => (
            <div key={hypothesis.cause} className="investigation-section">
              <h4>{hypothesis.cause}</h4>
              <p className="fine-print">
                {hypothesis.evidenceRefs.length
                  ? hypothesis.evidenceRefs.join(", ")
                  : "No evidence references"}
                {hypothesis.confidence == null
                  ? ""
                  : ` · ${Math.round(hypothesis.confidence * 100)}%`}
              </p>
            </div>
          ))}
          {investigation.alternativeHypotheses.length > 0 && (
            <>
              <h3>Alternative hypotheses</h3>
              <ul className="step-list">
                {investigation.alternativeHypotheses.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}
      <Panel
        title="Recommended actions"
        subtitle="Advisory only. Sentinel does not execute these steps."
        action={<Badge tone="purple">ADVISORY</Badge>}
      >
        {investigation.diagnosticActions.length || investigation.recommendedActions.length ? (
          <ul className="step-list">
            {investigation.diagnosticActions.map((action) => (
              <li key={`diag-${action}`}>{action}</li>
            ))}
            {investigation.recommendedActions.map((action) => (
              <li key={`fix-${action}`}>{action}</li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No recommended actions"
            description="This investigation revision has no advisory recommendations."
          />
        )}
        {investigation.verificationSteps.length > 0 && (
          <>
            <h3>Verification steps</h3>
            <ul className="step-list">
              {investigation.verificationSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </>
        )}
        <p className="fine-print">
          Model-generated recommendations are untrusted advisory content. Review evidence
          before any operational change.
        </p>
      </Panel>
      <Panel title="Investigation revisions">
        {investigation.revisions.length ? (
          <ul className="step-list">
            {investigation.revisions.map((revision) => (
              <li key={revision.id}>
                Revision {revision.revision} · {revision.status} · {revision.createdAt}
                <small>
                  {revision.id}
                  {revision.supersedes ? ` · supersedes ${revision.supersedes}` : ""}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No revision history"
            description="The backend returned no investigation revisions."
          />
        )}
      </Panel>
    </div>
  );
}
