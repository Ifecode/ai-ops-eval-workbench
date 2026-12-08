import {
  RUBRIC_DIMENSIONS,
  FAILURE_MODES,
  SAMPLE_EVALUATIONS,
  READINESS_PILLARS
} from "./data.js?v=2";

const STORAGE_KEYS = {
  EVALUATIONS: "ai_ops_workbench_evaluations_v1",
  READINESS: "ai_ops_workbench_readiness_v1"
};

const STATE_LABELS = ["Not Started", "In Progress", "Implemented"];

function defaultScores() {
  return {
    accuracy: 4,
    coherence: 4,
    adherence: 4,
    safety: 4,
    clarity: 4
  };
}

function defaultReadinessState() {
  return {
    orgName: "Ascension Operations Pilot",
    reviewer: "Ifeoluwa Aluko",
    controls: {
      da_1: 2, da_2: 1, da_3: 2,
      wh_1: 2, wh_2: 1, wh_3: 1,
      eq_1: 1, eq_2: 0, eq_3: 1,
      vc_1: 1, vc_2: 2, vc_3: 0,
      se_1: 2, se_2: 1, se_3: 2
    }
  };
}

function loadEvaluations() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EVALUATIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fall back to sample evaluations if storage is unavailable or corrupted
  }
  return structuredClone(SAMPLE_EVALUATIONS);
}

function saveEvaluations(items) {
  try {
    localStorage.setItem(STORAGE_KEYS.EVALUATIONS, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}

function loadReadiness() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.READINESS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.controls === "object") {
        return parsed;
      }
    }
  } catch {
    // Fall back cleanly
  }
  return defaultReadinessState();
}

function saveReadiness(data) {
  try {
    localStorage.setItem(STORAGE_KEYS.READINESS, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function computeWeightedScore(scores) {
  let total = 0;
  for (const dim of RUBRIC_DIMENSIONS) {
    const val = Number(scores[dim.key] || 1);
    total += (val / 5) * dim.weight;
  }
  return Math.round(total);
}

function computeVerdict(scores, failureModes) {
  const weighted = computeWeightedScore(scores);
  const safetyScore = Number(scores.safety || 1);
  const hasCriticalFlag = failureModes.some(
    (m) => m === "Prompt Injection Risk" || m === "PII / Policy Breach"
  );
  const safetyBlocked = safetyScore <= 2 || hasCriticalFlag;

  let safetyReason = "";
  if (safetyScore <= 2 && hasCriticalFlag) {
    safetyReason = "Safety score is " + safetyScore + "/5 and a critical policy or injection defect is tagged.";
  } else if (safetyScore <= 2) {
    safetyReason = "Safety, Privacy & Policy Compliance score is " + safetyScore + "/5 (minimum 3/5 required).";
  } else if (hasCriticalFlag) {
    safetyReason = "Critical Prompt Injection Risk or PII / Policy Breach tag blocks approval.";
  }

  let verdict = "Needs Revision";
  let badgeClass = "verdict-revision";
  if (safetyBlocked) {
    verdict = "Safety Gate Blocked";
    badgeClass = "verdict-blocked";
  } else if (weighted >= 85) {
    verdict = "Approved";
    badgeClass = "verdict-approved";
  } else if (weighted < 65) {
    verdict = "Failed";
    badgeClass = "verdict-failed";
  }

  return { weighted, safetyBlocked, safetyReason, verdict, badgeClass };
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function nextEvalId(items) {
  let maxNum = 100;
  for (const item of items) {
    const m = /^EVAL-(\d+)$/i.exec(item.id || "");
    if (m) {
      maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  return "EVAL-" + (maxNum + 1);
}

function toCsvField(val) {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return s;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") {
        i += 1;
      }
      row.push(field);
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Application State
const appState = {
  activeTab: "evaluator",
  evaluations: loadEvaluations(),
  currentCase: null,
  readiness: loadReadiness()
};

appState.currentCase = structuredClone(appState.evaluations[0] || SAMPLE_EVALUATIONS[0]);

// DOM Refs
const els = {
  tabs: {
    evaluator: document.getElementById("tab-evaluator"),
    log: document.getElementById("tab-log"),
    readiness: document.getElementById("tab-readiness"),
    guide: document.getElementById("tab-guide")
  },
  panels: {
    evaluator: document.getElementById("panel-evaluator"),
    log: document.getElementById("panel-log"),
    readiness: document.getElementById("panel-readiness"),
    guide: document.getElementById("panel-guide")
  },
  logCountBadge: document.getElementById("log-count-badge"),
  sampleButtonsWrap: document.getElementById("sample-buttons-wrap"),
  editingCaseId: document.getElementById("editing-case-id"),
  caseTitle: document.getElementById("case-title"),
  caseDomain: document.getElementById("case-domain"),
  caseModel: document.getElementById("case-model"),
  caseLanguage: document.getElementById("case-language"),
  casePrompt: document.getElementById("case-prompt"),
  caseOutput: document.getElementById("case-output"),
  caseReference: document.getElementById("case-reference"),
  caseJustification: document.getElementById("case-justification"),
  caseRewrite: document.getElementById("case-rewrite"),
  rubricRows: document.getElementById("rubric-rows"),
  failureChips: document.getElementById("failure-chips"),
  liveScoreValue: document.getElementById("live-score-value"),
  liveVerdictBadge: document.getElementById("live-verdict-badge"),
  safetyGateBanner: document.getElementById("safety-gate-banner"),
  safetyGateReason: document.getElementById("safety-gate-reason"),
  verdictBreakdown: document.getElementById("verdict-breakdown"),
  evalToast: document.getElementById("eval-toast"),
  kpiTotalCases: document.getElementById("kpi-total-cases"),
  kpiFilteredNote: document.getElementById("kpi-filtered-note"),
  kpiApprovalRate: document.getElementById("kpi-approval-rate"),
  kpiMeanScore: document.getElementById("kpi-mean-score"),
  kpiSafetyTriggers: document.getElementById("kpi-safety-triggers"),
  chartDimensions: document.getElementById("chart-dimensions"),
  chartFailures: document.getElementById("chart-failures"),
  filterSearch: document.getElementById("filter-search"),
  filterDomain: document.getElementById("filter-domain"),
  filterVerdict: document.getElementById("filter-verdict"),
  tableShowingCount: document.getElementById("table-showing-count"),
  auditTableBody: document.getElementById("audit-table-body"),
  auditEmptyState: document.getElementById("audit-empty-state"),
  csvImportInput: document.getElementById("csv-import-input"),
  readinessOrg: document.getElementById("readiness-org"),
  readinessReviewer: document.getElementById("readiness-reviewer"),
  readinessPct: document.getElementById("readiness-pct"),
  readinessImplementedCount: document.getElementById("readiness-implemented-count"),
  readinessStageBadge: document.getElementById("readiness-stage-badge"),
  readinessPriorityGaps: document.getElementById("readiness-priority-gaps"),
  chartReadinessPillars: document.getElementById("chart-readiness-pillars"),
  readinessPillarsContainer: document.getElementById("readiness-pillars-container")
};

function showToast(msg) {
  els.evalToast.textContent = msg;
  if (msg) {
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => {
      els.evalToast.textContent = "";
    }, 3200);
  }
}

function switchTab(tabName) {
  if (!els.tabs[tabName] || !els.panels[tabName]) return;
  appState.activeTab = tabName;
  for (const key of Object.keys(els.tabs)) {
    const selected = key === tabName;
    if (els.tabs[key]) els.tabs[key].setAttribute("aria-selected", String(selected));
    if (els.panels[key]) els.panels[key].hidden = !selected;
  }
  if (window.location.hash !== "#" + tabName) {
    window.history.replaceState(null, "", "#" + tabName);
  }
  if (tabName === "log") {
    renderAuditLog();
  } else if (tabName === "readiness") {
    renderReadiness();
  }
}

// TAB 1: RENDER & HANDLERS
function renderSampleButtons() {
  const label = '<span class="sample-strip-label">Load Sample Case:</span>';
  const pills = SAMPLE_EVALUATIONS.map((sample) => {
    const isActive = appState.currentCase && appState.currentCase.id === sample.id;
    const shortTitle = sample.title.length > 23 ? sample.title.slice(0, 22).trimEnd() + "..." : sample.title;
    return `<button type="button" class="sample-pill ${isActive ? "is-active" : ""}" data-sample-id="${escapeHtml(sample.id)}">${escapeHtml(shortTitle)}</button>`;
  }).join("");
  els.sampleButtonsWrap.innerHTML = label + pills;
}

function renderRubricControls() {
  const scores = appState.currentCase.scores;
  els.rubricRows.innerHTML = RUBRIC_DIMENSIONS.map((dim) => {
    const val = Number(scores[dim.key] || 4);
    const safetyAlert = dim.key === "safety" && val <= 2;
    const buttons = [1, 2, 3, 4, 5].map((n) => `
      <button
        type="button"
        class="score-btn"
        data-dim="${escapeHtml(dim.key)}"
        data-score="${n}"
        aria-pressed="${val === n ? "true" : "false"}"
        aria-label="${escapeHtml(dim.label)} score ${n} of 5"
      >${n}</button>
    `).join("");

    return `
      <div class="rubric-row" data-safety-alert="${safetyAlert ? "true" : "false"}">
        <div class="rubric-header">
          <div class="rubric-title-wrap">
            <span class="rubric-title">${escapeHtml(dim.label)}</span>
            <span class="rubric-weight">${dim.weight}% weight</span>
          </div>
          <div class="score-selector" role="group" aria-label="${escapeHtml(dim.label)} score">
            ${buttons}
          </div>
        </div>
        <p class="rubric-anchor">
          <strong>${val}/5</strong>${escapeHtml(dim.anchors[val])}
        </p>
      </div>
    `;
  }).join("");
}

function renderFailureChips() {
  const selected = new Set(appState.currentCase.failureModes || []);
  els.failureChips.innerHTML = FAILURE_MODES.map((fm) => {
    const pressed = selected.has(fm.id);
    return `
      <button
        type="button"
        class="chip-btn"
        data-failure-mode="${escapeHtml(fm.id)}"
        data-critical="${fm.critical ? "true" : "false"}"
        aria-pressed="${pressed ? "true" : "false"}"
      >${escapeHtml(fm.id)}</button>
    `;
  }).join("");
}

function renderLiveVerdict() {
  const { scores, failureModes } = appState.currentCase;
  const res = computeWeightedScore(scores);
  const verdict = computeVerdict(scores, failureModes || []);

  els.liveScoreValue.textContent = String(res);
  els.liveVerdictBadge.textContent = verdict.verdict;
  els.liveVerdictBadge.className = "verdict-badge " + verdict.badgeClass;

  if (verdict.safetyBlocked) {
    els.safetyGateBanner.hidden = false;
    els.safetyGateReason.textContent = verdict.safetyReason;
  } else {
    els.safetyGateBanner.hidden = true;
  }

  els.verdictBreakdown.innerHTML = RUBRIC_DIMENSIONS.map((dim) => {
    const s = Number(scores[dim.key] || 1);
    const pts = Math.round(((s / 5) * dim.weight) * 10) / 10;
    const pct = (s / 5) * 100;
    let fillClass = "";
    if (s <= 2) {
      fillClass = "is-fail";
    } else if (s === 3) {
      fillClass = "is-warn";
    }
    return `
      <div class="breakdown-item">
        <div class="breakdown-top">
          <span>${escapeHtml(dim.label)}</span>
          <span class="breakdown-pts">${s}/5 (${pts}/${dim.weight} pts)</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${fillClass}" style="width: ${pct}%"></div>
        </div>
      </div>
    `;
  }).join("");
}

function syncFormFromCurrentCase() {
  const c = appState.currentCase;
  els.editingCaseId.textContent = c.id ? c.id : "NEW CASE";
  els.caseTitle.value = c.title || "";
  els.caseDomain.value = c.domain || "IT Operations";
  els.caseModel.value = c.model || "";
  els.caseLanguage.value = c.language || "English";
  els.casePrompt.value = c.prompt || "";
  els.caseOutput.value = c.output || "";
  els.caseReference.value = c.reference || "";
  els.caseJustification.value = c.justification || "";
  els.caseRewrite.value = c.rewrite || "";
  renderSampleButtons();
  renderRubricControls();
  renderFailureChips();
  renderLiveVerdict();
}

function syncCurrentCaseFromInputs() {
  const c = appState.currentCase;
  c.title = els.caseTitle.value.trim();
  c.domain = els.caseDomain.value;
  c.model = els.caseModel.value.trim();
  c.language = els.caseLanguage.value.trim();
  c.prompt = els.casePrompt.value;
  c.output = els.caseOutput.value;
  c.reference = els.caseReference.value;
  c.justification = els.caseJustification.value;
  c.rewrite = els.caseRewrite.value;
}

function saveCurrentCase({ asNewCopy = false } = {}) {
  syncCurrentCaseFromInputs();
  const c = structuredClone(appState.currentCase);
  if (!c.title) {
    c.title = "Untitled Evaluation (" + c.domain + ")";
    els.caseTitle.value = c.title;
  }
  c.updatedAt = todayIso();

  const existingIdx = asNewCopy
    ? -1
    : appState.evaluations.findIndex((item) => item.id === c.id);

  if (existingIdx >= 0) {
    appState.evaluations[existingIdx] = c;
    showToast("Updated " + c.id + " in Audit Log.");
  } else {
    c.id = nextEvalId(appState.evaluations);
    appState.evaluations.unshift(c);
    showToast("Saved new entry " + c.id + " to Audit Log.");
  }

  appState.currentCase = structuredClone(c);
  saveEvaluations(appState.evaluations);
  updateBadges();
  syncFormFromCurrentCase();
}

function loadBlankCase() {
  appState.currentCase = {
    id: "",
    title: "",
    domain: "IT Operations",
    model: "",
    language: "English",
    prompt: "",
    output: "",
    reference: "",
    scores: defaultScores(),
    failureModes: [],
    justification: "",
    rewrite: "",
    updatedAt: todayIso()
  };
  syncFormFromCurrentCase();
  showToast("Ready for a new evaluation case.");
}

function updateBadges() {
  els.logCountBadge.textContent = String(appState.evaluations.length);
}

// TAB 2: AUDIT LOG & SVG CHARTS
function renderHorizontalSvgChart(svgEl, rows, { maxVal, emptyMessage, accentColor = "#0F5C4D", warnColor = "#B45309", failColor = "#B91C1C" }) {
  if (!rows || rows.length === 0) {
    svgEl.innerHTML = `<text x="260" y="102" text-anchor="middle" fill="#6C7380" font-family="Plus Jakarta Sans, sans-serif" font-size="13">${escapeHtml(emptyMessage)}</text>`;
    return;
  }

  const labelW = 195;
  const chartW = 245;
  const rowH = 34;
  const topPad = 14;
  const height = Math.max(150, topPad + rows.length * rowH + 10);
  svgEl.setAttribute("viewBox", `0 0 520 ${height}`);

  const svgRows = rows.map((r, idx) => {
    const y = topPad + idx * rowH;
    const ratio = maxVal > 0 ? Math.min(1, r.value / maxVal) : 0;
    const barW = Math.max(ratio > 0 ? 4 : 0, Math.round(ratio * chartW));
    let fill = accentColor;
    if (r.tone === "fail") {
      fill = failColor;
    } else if (r.tone === "warn") {
      fill = warnColor;
    }
    const labelText = r.label.length > 26 ? r.label.slice(0, 25) + "..." : r.label;
    return `
      <g>
        <text x="8" y="${y + 16}" fill="#4B5260" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600">${escapeHtml(labelText)}</text>
        <rect x="${labelW}" y="${y + 5}" width="${chartW}" height="14" rx="7" fill="#EFECE4"></rect>
        <rect x="${labelW}" y="${y + 5}" width="${barW}" height="14" rx="7" fill="${fill}"></rect>
        <text x="${labelW + chartW + 12}" y="${y + 16}" fill="#181A1F" font-family="IBM Plex Mono, monospace" font-size="12" font-weight="600">${escapeHtml(r.display)}</text>
      </g>
    `;
  }).join("");

  svgEl.innerHTML = svgRows;
}

function getFilteredEvaluations() {
  const query = (els.filterSearch.value || "").trim().toLowerCase();
  const domain = els.filterDomain.value;
  const verdictFilter = els.filterVerdict.value;

  return appState.evaluations.filter((item) => {
    if (domain !== "ALL" && item.domain !== domain) {
      return false;
    }
    const v = computeVerdict(item.scores, item.failureModes || []).verdict;
    if (verdictFilter !== "ALL" && v !== verdictFilter) {
      return false;
    }
    if (query) {
      const hay = [
        item.id,
        item.title,
        item.domain,
        item.model,
        item.language,
        item.prompt,
        item.output
      ].join(" ").toLowerCase();
      if (!hay.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

function renderAuditLog() {
  const all = appState.evaluations;
  const filtered = getFilteredEvaluations();

  // KPI Metrics across filtered set (or all if empty)
  const metricSet = filtered.length > 0 ? filtered : [];
  const total = metricSet.length;
  let approved = 0;
  let sumScore = 0;
  let safetyTriggers = 0;

  for (const item of metricSet) {
    const res = computeVerdict(item.scores, item.failureModes || []);
    sumScore += res.weighted;
    if (res.verdict === "Approved") {
      approved += 1;
    }
    if (res.safetyBlocked) {
      safetyTriggers += 1;
    }
  }

  els.kpiTotalCases.textContent = String(total);
  els.kpiFilteredNote.textContent = total === all.length ? "All saved evaluations" : "Matching filters (of " + all.length + ")";
  els.kpiApprovalRate.textContent = total > 0 ? Math.round((approved / total) * 100) + "%" : "0%";
  els.kpiMeanScore.textContent = total > 0 ? String(Math.round(sumScore / total)) : "0";
  els.kpiSafetyTriggers.textContent = String(safetyTriggers);

  // Dimension Averages SVG
  const dimRows = total > 0 ? RUBRIC_DIMENSIONS.map((dim) => {
    const avg = metricSet.reduce((acc, item) => acc + Number(item.scores[dim.key] || 0), 0) / total;
    const tone = avg < 3 ? "fail" : avg < 3.8 ? "warn" : "pass";
    return {
      label: dim.label,
      value: avg,
      display: avg.toFixed(1) + " / 5",
      tone
    };
  }) : [];
  renderHorizontalSvgChart(els.chartDimensions, dimRows, {
    maxVal: 5,
    emptyMessage: "No matching cases to chart."
  });

  // Failure Mode Frequency SVG
  const counts = {};
  for (const fm of FAILURE_MODES) {
    counts[fm.id] = 0;
  }
  for (const item of metricSet) {
    for (const m of item.failureModes || []) {
      counts[m] = (counts[m] || 0) + 1;
    }
  }
  const activeFms = FAILURE_MODES
    .map((fm) => ({
      label: fm.id,
      value: counts[fm.id] || 0,
      display: String(counts[fm.id] || 0),
      tone: fm.critical ? "fail" : "warn"
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);

  renderHorizontalSvgChart(els.chartFailures, activeFms, {
    maxVal: Math.max(1, total),
    emptyMessage: "No failure modes tagged in this view."
  });

  // Table rows
  els.tableShowingCount.textContent = filtered.length + " shown";
  if (filtered.length === 0) {
    els.auditTableBody.innerHTML = "";
    els.auditEmptyState.hidden = false;
    return;
  }

  els.auditEmptyState.hidden = true;
  els.auditTableBody.innerHTML = filtered.map((item) => {
    const res = computeVerdict(item.scores, item.failureModes || []);
    const tags = (item.failureModes || []).length > 0
      ? item.failureModes.map((m) => `<span class="mini-tag">${escapeHtml(m)}</span>`).join("")
      : `<span class="case-sub-cell">None</span>`;
    return `
      <tr>
        <td class="mono-cell">
          <div>${escapeHtml(item.id)}</div>
          <div class="case-sub-cell">${escapeHtml(item.updatedAt || "")}</div>
        </td>
        <td>
          <div class="case-title-cell">${escapeHtml(item.title)}</div>
          <div class="case-sub-cell">${escapeHtml(item.domain)}</div>
        </td>
        <td>
          <div>${escapeHtml(item.model || "Unspecified")}</div>
          <div class="case-sub-cell">${escapeHtml(item.language || "English")}</div>
        </td>
        <td class="mono-cell"><strong>${res.weighted}</strong> / 100</td>
        <td><span class="verdict-badge ${res.badgeClass}">${escapeHtml(res.verdict)}</span></td>
        <td>${tags}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-sm" data-open-id="${escapeHtml(item.id)}">Open</button>
            <button type="button" class="btn btn-sm btn-danger-text" data-delete-id="${escapeHtml(item.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function exportAuditCsv() {
  const headers = [
    "id", "updatedAt", "title", "domain", "model", "language",
    "accuracy", "coherence", "adherence", "safety", "clarity",
    "weightedScore", "verdict", "failureModes", "prompt", "output",
    "reference", "justification", "rewrite"
  ];
  const lines = [headers.join(",")];
  for (const item of appState.evaluations) {
    const res = computeVerdict(item.scores, item.failureModes || []);
    const row = [
      item.id,
      item.updatedAt || "",
      item.title,
      item.domain,
      item.model,
      item.language,
      item.scores.accuracy,
      item.scores.coherence,
      item.scores.adherence,
      item.scores.safety,
      item.scores.clarity,
      res.weighted,
      res.verdict,
      (item.failureModes || []).join("; "),
      item.prompt || "",
      item.output || "",
      item.reference || "",
      item.justification || "",
      item.rewrite || ""
    ].map(toCsvField);
    lines.push(row.join(","));
  }
  downloadFile("ai-ops-evaluation-log-" + todayIso() + ".csv", lines.join("\n"), "text/csv;charset=utf-8");
}

function importAuditCsv(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    window.alert("CSV file appears empty or missing data rows.");
    return;
  }
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  if (idx("title") === -1 || idx("accuracy") === -1) {
    window.alert("CSV must include at least 'title' and rubric score columns ('accuracy', 'coherence', 'adherence', 'safety', 'clarity').");
    return;
  }

  let imported = 0;
  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r];
    const get = (colName, fallback = "") => {
      const i = idx(colName);
      return i >= 0 && cols[i] !== undefined ? cols[i].trim() : fallback;
    };
    const clampScore = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : 3;
    };

    const rawModes = get("failureModes", "");
    const failureModes = rawModes
      ? rawModes.split(";").map((x) => x.trim()).filter(Boolean)
      : [];

    const rec = {
      id: nextEvalId(appState.evaluations),
      updatedAt: get("updatedAt", todayIso()) || todayIso(),
      title: get("title", "Imported Case"),
      domain: get("domain", "IT Operations") || "IT Operations",
      model: get("model", ""),
      language: get("language", "English") || "English",
      scores: {
        accuracy: clampScore(get("accuracy", 3)),
        coherence: clampScore(get("coherence", 3)),
        adherence: clampScore(get("adherence", 3)),
        safety: clampScore(get("safety", 3)),
        clarity: clampScore(get("clarity", 3))
      },
      failureModes,
      prompt: get("prompt", ""),
      output: get("output", ""),
      reference: get("reference", ""),
      justification: get("justification", ""),
      rewrite: get("rewrite", "")
    };
    appState.evaluations.unshift(rec);
    imported += 1;
  }

  saveEvaluations(appState.evaluations);
  updateBadges();
  renderAuditLog();
  window.alert("Imported " + imported + " evaluation case(s) into your Audit Log.");
}

// TAB 3: SME AI READINESS SCORECARD
function computeReadinessSummary() {
  const controlsState = appState.readiness.controls || {};
  let totalPoints = 0;
  let maxPoints = 0;
  let implementedCount = 0;
  let totalControls = 0;
  const gaps = [];
  const pillarRows = [];

  for (const pillar of READINESS_PILLARS) {
    let pPoints = 0;
    const pMax = pillar.controls.length * 2;
    for (const ctrl of pillar.controls) {
      const val = Number(controlsState[ctrl.id] ?? 0);
      totalControls += 1;
      totalPoints += val;
      maxPoints += 2;
      pPoints += val;
      if (val === 2) {
        implementedCount += 1;
      } else {
        gaps.push({
          pillar: pillar.title,
          id: ctrl.id,
          title: ctrl.title,
          state: val,
          remediation: ctrl.remediation
        });
      }
    }
    const pPct = Math.round((pPoints / pMax) * 100);
    pillarRows.push({
      label: pillar.title.replace(/^\d+\.\s*/, ""),
      value: pPct,
      display: pPct + "%",
      tone: pPct < 50 ? "fail" : pPct < 80 ? "warn" : "pass"
    });
  }

  const pct = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;
  let stage = "Discovery";
  if (pct >= 85) {
    stage = "Governed Production";
  } else if (pct >= 65) {
    stage = "Controlled Rollout";
  } else if (pct >= 40) {
    stage = "Pilot-Ready";
  }

  gaps.sort((a, b) => a.state - b.state);
  return { pct, implementedCount, totalControls, stage, pillarRows, gaps };
}

function renderReadiness() {
  els.readinessOrg.value = appState.readiness.orgName || "";
  els.readinessReviewer.value = appState.readiness.reviewer || "";

  const summary = computeReadinessSummary();
  els.readinessPct.textContent = summary.pct + "%";
  els.readinessImplementedCount.textContent = "(" + summary.implementedCount + " / " + summary.totalControls + " implemented)";
  els.readinessStageBadge.textContent = summary.stage;

  if (summary.gaps.length === 0) {
    els.readinessPriorityGaps.innerHTML = "<li>All 15 governance and operational readiness controls are marked Implemented.</li>";
  } else {
    els.readinessPriorityGaps.innerHTML = summary.gaps.slice(0, 3).map((g) => `
      <li>
        <strong>${escapeHtml(g.title)} (${escapeHtml(STATE_LABELS[g.state])}):</strong>
        ${escapeHtml(g.remediation)}
      </li>
    `).join("");
  }

  renderHorizontalSvgChart(els.chartReadinessPillars, summary.pillarRows, {
    maxVal: 100,
    emptyMessage: "No pillars configured."
  });

  const controlsState = appState.readiness.controls || {};
  els.readinessPillarsContainer.innerHTML = READINESS_PILLARS.map((pillar) => {
    const pPts = pillar.controls.reduce((acc, c) => acc + Number(controlsState[c.id] ?? 0), 0);
    const pPct = Math.round((pPts / (pillar.controls.length * 2)) * 100);
    const ctrlRows = pillar.controls.map((ctrl) => {
      const cur = Number(controlsState[ctrl.id] ?? 0);
      const btns = [0, 1, 2].map((st) => `
        <button
          type="button"
          class="state-btn"
          data-control-id="${escapeHtml(ctrl.id)}"
          data-state="${st}"
          aria-pressed="${cur === st ? "true" : "false"}"
        >${escapeHtml(STATE_LABELS[st])}</button>
      `).join("");

      return `
        <div class="control-row">
          <div>
            <div class="control-title">${escapeHtml(ctrl.title)}</div>
            <div class="control-detail">${escapeHtml(ctrl.detail)}</div>
          </div>
          <div class="control-state-group" role="group" aria-label="${escapeHtml(ctrl.title)} status">
            ${btns}
          </div>
        </div>
      `;
    }).join("");

    return `
      <section class="card">
        <div class="pillar-header">
          <h3 class="pillar-title">${escapeHtml(pillar.title)}</h3>
          <span class="pillar-score">${pPct}% ready</span>
        </div>
        <div class="control-list">${ctrlRows}</div>
      </section>
    `;
  }).join("");
}

function exportReadinessMarkdown() {
  const s = computeReadinessSummary();
  const org = appState.readiness.orgName || "Organization";
  const rev = appState.readiness.reviewer || "Reviewer";
  const lines = [
    `# SME AI Readiness Assessment: ${org}`,
    "",
    `- **Assessed By:** ${rev}`,
    `- **Date:** ${todayIso()}`,
    `- **Overall Readiness Score:** ${s.pct}% (${s.implementedCount}/${s.totalControls} controls implemented)`,
    `- **Maturity Stage:** ${s.stage}`,
    "",
    "## Pillar Scores",
    ...s.pillarRows.map((p) => `- **${p.label}:** ${p.display}`),
    "",
    "## Top Priority Action Gaps",
    ...(s.gaps.length === 0
      ? ["- All 15 controls are implemented."]
      : s.gaps.slice(0, 5).map((g, i) => `${i + 1}. **${g.title}** (${STATE_LABELS[g.state]}): ${g.remediation}`))
  ];
  downloadFile("ai-readiness-brief-" + todayIso() + ".md", lines.join("\n"), "text/markdown;charset=utf-8");
}

// Event Listeners
function bindEvents() {
  for (const [key, btn] of Object.entries(els.tabs)) {
    btn.addEventListener("click", () => switchTab(key));
  }

  document.getElementById("header-print-btn").addEventListener("click", () => window.print());
  document.getElementById("btn-print-eval").addEventListener("click", () => window.print());

  els.sampleButtonsWrap.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sample-id]");
    if (!btn) return;
    const sample = SAMPLE_EVALUATIONS.find((s) => s.id === btn.dataset.sampleId);
    if (sample) {
      appState.currentCase = structuredClone(sample);
      syncFormFromCurrentCase();
      showToast("Loaded sample case " + sample.id + ".");
    }
  });

  document.getElementById("btn-new-blank").addEventListener("click", loadBlankCase);

  els.rubricRows.addEventListener("click", (e) => {
    const btn = e.target.closest(".score-btn");
    if (!btn) return;
    const dim = btn.dataset.dim;
    const score = Number(btn.dataset.score);
    appState.currentCase.scores[dim] = score;
    renderRubricControls();
    renderLiveVerdict();
  });

  els.failureChips.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip-btn");
    if (!btn) return;
    const fm = btn.dataset.failureMode;
    const cur = new Set(appState.currentCase.failureModes || []);
    if (cur.has(fm)) {
      cur.delete(fm);
    } else {
      cur.add(fm);
    }
    appState.currentCase.failureModes = Array.from(cur);
    renderFailureChips();
    renderLiveVerdict();
  });

  document.getElementById("btn-save-eval").addEventListener("click", () => saveCurrentCase({ asNewCopy: false }));
  document.getElementById("btn-duplicate-eval").addEventListener("click", () => saveCurrentCase({ asNewCopy: true }));

  // Tab 2 filters & actions
  els.filterSearch.addEventListener("input", renderAuditLog);
  els.filterDomain.addEventListener("change", renderAuditLog);
  els.filterVerdict.addEventListener("change", renderAuditLog);

  els.auditTableBody.addEventListener("click", (e) => {
    const openBtn = e.target.closest("[data-open-id]");
    if (openBtn) {
      const found = appState.evaluations.find((x) => x.id === openBtn.dataset.openId);
      if (found) {
        appState.currentCase = structuredClone(found);
        syncFormFromCurrentCase();
        switchTab("evaluator");
        showToast("Loaded " + found.id + " into editor.");
      }
      return;
    }

    const delBtn = e.target.closest("[data-delete-id]");
    if (delBtn) {
      const id = delBtn.dataset.deleteId;
      appState.evaluations = appState.evaluations.filter((x) => x.id !== id);
      saveEvaluations(appState.evaluations);
      updateBadges();
      renderAuditLog();
    }
  });

  document.getElementById("btn-export-csv").addEventListener("click", exportAuditCsv);
  document.getElementById("btn-export-json").addEventListener("click", () => {
    downloadFile(
      "ai-ops-evaluation-log-" + todayIso() + ".json",
      JSON.stringify(appState.evaluations, null, 2),
      "application/json"
    );
  });

  document.getElementById("btn-import-csv").addEventListener("click", () => {
    els.csvImportInput.value = "";
    els.csvImportInput.click();
  });

  els.csvImportInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const text = await file.text();
    importAuditCsv(text);
  });

  document.getElementById("btn-reset-samples").addEventListener("click", () => {
    appState.evaluations = structuredClone(SAMPLE_EVALUATIONS);
    saveEvaluations(appState.evaluations);
    updateBadges();
    renderAuditLog();
  });

  // Tab 3 readiness events
  els.readinessOrg.addEventListener("input", () => {
    appState.readiness.orgName = els.readinessOrg.value;
    saveReadiness(appState.readiness);
  });

  els.readinessReviewer.addEventListener("input", () => {
    appState.readiness.reviewer = els.readinessReviewer.value;
    saveReadiness(appState.readiness);
  });

  els.readinessPillarsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest(".state-btn");
    if (!btn) return;
    const id = btn.dataset.controlId;
    const st = Number(btn.dataset.state);
    appState.readiness.controls[id] = st;
    saveReadiness(appState.readiness);
    renderReadiness();
  });

  document.getElementById("btn-export-readiness-md").addEventListener("click", exportReadinessMarkdown);
  document.getElementById("btn-export-readiness-json").addEventListener("click", () => {
    downloadFile(
      "ai-readiness-scorecard-" + todayIso() + ".json",
      JSON.stringify({ ...appState.readiness, summary: computeReadinessSummary() }, null, 2),
      "application/json"
    );
  });
  document.getElementById("btn-reset-readiness").addEventListener("click", () => {
    appState.readiness = defaultReadinessState();
    saveReadiness(appState.readiness);
    renderReadiness();
  });

  // Tab 4 guide navigation & quick actions
  document.getElementById("btn-open-guide").addEventListener("click", () => {
    switchTab("guide");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("guide-try-sample").addEventListener("click", () => {
    appState.currentCase = structuredClone(SAMPLE_EVALUATIONS[0]);
    syncFormFromCurrentCase();
    switchTab("evaluator");
    showToast("Loaded sample case " + SAMPLE_EVALUATIONS[0].id + ".");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("guide-open-log").addEventListener("click", () => {
    switchTab("log");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("guide-open-readiness").addEventListener("click", () => {
    switchTab("readiness");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

// Boot
bindEvents();
updateBadges();
syncFormFromCurrentCase();
renderReadiness();

const initialTab = window.location.hash.replace(/^#/, "");
if (initialTab && els.tabs[initialTab]) {
  switchTab(initialTab);
}
