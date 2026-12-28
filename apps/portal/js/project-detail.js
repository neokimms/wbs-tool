/* AX WBS 포털 — 프로젝트 상세
   (app.js 에서 분리. 클래식 스크립트로 전역 스코프를 공유하므로 index.html 의 로드 순서를 지킬 것) */

/* ══════════════════════════════════════════════════════════════════
   P3-01: 프로젝트 상세 페이지
   ══════════════════════════════════════════════════════════════════ */

async function openProjectDetail(projectId) {
  state.pdTab = "overview";
  state.projectDetail = null;
  state.pdCrList = [];
  state.pdDiffData = null;
  state.pdMembersList = null;
  state.pdMemberCandidates = null;
  applyPortalView("#projectDetail", { updateHistory: true });
  document.querySelector("#pdTitle").textContent = "로딩 중…";
  try {
    const detail = await request(`/api/projects/${projectId}`);
    state.projectDetail = detail;
    document.querySelector("#pdTitle").textContent = detail.project.name;
    renderProjectDetailBody();
  } catch (e) {
    document.querySelector("#pdBody").innerHTML = `<p class="empty-state">프로젝트를 불러올 수 없습니다.</p>`;
  }
}

function renderProjectDetailBody() {
  const d = state.projectDetail;
  if (!d) return;
  const body = document.querySelector("#pdBody");
  if (!body) return;

  // 탭 활성화
  document.querySelectorAll(".pd-tab").forEach(btn => {
    const active = btn.dataset.pdTab === state.pdTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  if (state.pdTab === "overview") {
    const p = d.project;
    const s = d.wbs_summary;
    const meta = p.metadata || {};
    body.innerHTML = `
      <div class="pd-overview-grid">
        <div class="pd-kpi-row">
          <div class="pd-kpi-card">
            <span class="pd-kpi-label">전체 진행률 <span class="kpi-sub" title="${escapeHtml(s.formula || "")}">계획 ${s.planned_pct ?? 0}%</span></span>
            <span class="pd-kpi-value">${s.progress_pct}%</span>
            <div class="kpi-progress-bar"><div class="kpi-progress-fill" style="width:${Math.min(s.progress_pct,100)}%"></div></div>
          </div>
          <div class="pd-kpi-card">
            <span class="pd-kpi-label" title="SPI = 실적(EV) ÷ 계획(PV), 계획 일정 기준">SPI</span>
            <span class="pd-kpi-value ${s.spi != null ? (s.spi >= 1 ? 'kpi-green' : s.spi >= 0.8 ? 'kpi-warn' : 'kpi-red') : ''}">${s.spi != null ? s.spi.toFixed(2) : '—'}</span>
          </div>
          <div class="pd-kpi-card">
            <span class="pd-kpi-label">완료 작업 <span class="kpi-sub">지연 ${s.delayed_items ?? 0}</span></span>
            <span class="pd-kpi-value">${s.done_items}/${s.leaf_items ?? s.total_items}</span>
          </div>
          <div class="pd-kpi-card">
            <span class="pd-kpi-label">미결 리스크</span>
            <span class="pd-kpi-value ${d.risks.filter(r=>r.status!=='Closed').length > 0 ? 'kpi-red' : 'kpi-green'}">${d.risks.filter(r=>r.status!=='Closed').length}</span>
          </div>
          <div class="pd-kpi-card">
            <span class="pd-kpi-label">미결 이슈</span>
            <span class="pd-kpi-value ${d.issues.filter(i=>i.status!=='Closed').length > 0 ? 'kpi-red' : 'kpi-green'}">${d.issues.filter(i=>i.status!=='Closed').length}</span>
          </div>
        </div>
        <section class="pd-trend" aria-label="진척 추이">
          <div class="pd-trend-head">
            <p class="kpi-section-label">진척 추이 — 계획 vs 실적</p>
            <div class="pd-trend-legend">
              <span class="lg-planned">계획(WBS 일정)</span><span class="lg-actual">실적(일별 기록)</span><span class="lg-today">오늘</span>
            </div>
          </div>
          <div id="pdTrendChart" class="pd-trend-chart"><p class="empty-state">불러오는 중…</p></div>
        </section>
        <dl class="definition-list" style="margin-top:20px">
          <dt>상태</dt><dd>${p.status}</dd>
          <dt>PM</dt><dd>${meta.project_manager || p.owner || '—'}</dd>
          <dt>시작일</dt><dd>${p.start_date || '—'}</dd>
          <dt>종료일</dt><dd>${meta.end_date || '—'}</dd>
          <dt>고객사</dt><dd>${meta.client_name || '—'}</dd>
          <dt>예산</dt><dd>${meta.budget ? Number(meta.budget).toLocaleString() + ' 원' : '—'}</dd>
          <dt>설명</dt><dd>${meta.description || '—'}</dd>
          ${d.last_sync ? `<dt>최근 동기화</dt><dd>${d.last_sync.status} (${(d.last_sync.finished_at||'').substring(0,16)})</dd>` : ''}
        </dl>
      </div>`;
    loadProjectProgressTrend(p.id);
  } else if (state.pdTab === "risks") {
    const rows = d.risks.length === 0
      ? `<tr><td colspan="5" class="empty-state">등록된 리스크가 없습니다.</td></tr>`
      : d.risks.map(r => `<tr>
          <td>${r.wbs_code || '—'}</td>
          <td>${r.title}</td>
          <td><span class="ri-status-pill sev-${r.severity === '높음' ? 'high' : r.severity === '보통' ? 'med' : 'low'}">${r.severity}</span></td>
          <td><span class="ri-status-pill st-${r.status === 'Closed' ? 'closed' : 'open'}">${r.status}</span></td>
          <td>${r.owner}</td>
        </tr>`).join("");
    body.innerHTML = `<table class="ri-table"><thead><tr><th>코드</th><th>제목</th><th>심각도</th><th>상태</th><th>담당</th></tr></thead><tbody>${rows}</tbody></table>`;
  } else if (state.pdTab === "issues") {
    const rows = d.issues.length === 0
      ? `<tr><td colspan="5" class="empty-state">등록된 이슈가 없습니다.</td></tr>`
      : d.issues.map(i => `<tr>
          <td>${i.wbs_code || '—'}</td>
          <td>${i.title}</td>
          <td><span class="ri-status-pill sev-${i.priority === '높음' ? 'high' : i.priority === '보통' ? 'med' : 'low'}">${i.priority}</span></td>
          <td><span class="ri-status-pill st-${i.status === 'Closed' ? 'closed' : 'open'}">${i.status}</span></td>
          <td>${i.assignee || '—'}</td>
        </tr>`).join("");
    body.innerHTML = `<table class="ri-table"><thead><tr><th>코드</th><th>제목</th><th>우선순위</th><th>상태</th><th>담당</th></tr></thead><tbody>${rows}</tbody></table>`;
  } else if (state.pdTab === "approvals") {
    const rows = d.approvals.length === 0
      ? `<tr><td colspan="4" class="empty-state">승인 이력이 없습니다.</td></tr>`
      : d.approvals.map(a => `<tr>
          <td>${a.version || '—'}</td>
          <td>${a.status}</td>
          <td>${a.reviewer_name || '—'}</td>
          <td>${(a.created_at||'').substring(0,10)}</td>
        </tr>`).join("");
    body.innerHTML = `<table class="ri-table"><thead><tr><th>버전</th><th>상태</th><th>검토자</th><th>요청일</th></tr></thead><tbody>${rows}</tbody></table>`;
  } else if (state.pdTab === "meetings") {
    if (typeof renderPdMeetingsTab === "function") renderPdMeetingsTab(body, d);
  } else if (state.pdTab === "members") {
    if (typeof renderPdMembersTab === "function") renderPdMembersTab(body, d);
  } else if (state.pdTab === "cr") {
    renderPdCrTab();
  } else if (state.pdTab === "diff") {
    renderPdDiffTab();
  } else if (state.pdTab === "wbs") {
    body.innerHTML = `<p class="empty-state" style="padding:40px">WBS 상세는 <a href="#wbs-plan" style="color:var(--blue)">WBS 계획</a> 탭에서 확인하세요.</p>`;
  }
}

async function renderPdCrTab() {
  const body = document.querySelector("#pdBody");
  if (!state.projectDetail) return;
  const pid = state.projectDetail.project.id;
  if (!state.pdCrList.length) {
    try { state.pdCrList = await request(`/api/projects/${pid}/change-requests`); } catch { state.pdCrList = []; }
  }
  const canMutate = canMutateWork();
  const rows = state.pdCrList.length === 0
    ? `<tr><td colspan="7" class="empty-state">등록된 변경요청이 없습니다.</td></tr>`
    : state.pdCrList.map(cr => {
        const isOpen = cr.status === "Open";
        let actionsHtml = "—";
        if (isOpen && canMutate) {
          actionsHtml = `<div class="pipe-actions">
              <button class="pipe-reject-btn"  type="button" data-cr-action="Rejected" data-cr-id="${escapeHtml(cr.id)}">반려</button>
              <button class="pipe-approve-btn" type="button" data-cr-action="Approved" data-cr-id="${escapeHtml(cr.id)}">승인</button>
            </div>`;
        } else if (cr.status === "Approved" || cr.status === "Rejected") {
          actionsHtml = `<span class="ri-status-pill ${cr.status === "Approved" ? "st-closed" : "st-closed"}">${cr.status === "Approved" ? "승인됨" : "반려됨"}</span>`;
          if (cr.resolution) actionsHtml += `<div class="cr-resolution-note">${escapeHtml(cr.resolution)}</div>`;
        }
        return `<tr>
        <td>${cr.version}</td>
        <td>${cr.title}</td>
        <td><span class="ri-status-pill sev-${cr.priority === '높음' ? 'high' : cr.priority === '보통' ? 'med' : 'low'}">${cr.priority}</span></td>
        <td><span class="ri-status-pill st-${cr.status === 'Approved' ? 'closed' : cr.status === 'Rejected' ? 'closed' : 'open'}">${cr.status}</span></td>
        <td>${cr.requested_by || '—'}</td>
        <td>${(cr.created_at||'').substring(0,10)}</td>
        <td>${actionsHtml}</td>
      </tr>`;
      }).join("");
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px">
      <button class="primary-button btn-sm" id="addCrBtn">+ 변경요청 등록</button>
    </div>
    <table class="ri-table"><thead><tr><th>번호</th><th>제목</th><th>우선순위</th><th>상태</th><th>요청자</th><th>등록일</th><th>처리</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
  document.querySelector("#addCrBtn")?.addEventListener("click", () => {
    document.querySelector("#crDialog")?.showModal();
  });
  body.querySelectorAll("[data-cr-action]").forEach((btn) => {
    btn.addEventListener("click", () => decideChangeRequest(btn.dataset.crId, btn.dataset.crAction));
  });
}

async function renderPdDiffTab() {
  const body = document.querySelector("#pdBody");
  if (!state.projectDetail) return;
  const pid = state.projectDetail.project.id;
  body.innerHTML = `<p class="empty-state">베이스라인과 비교 중…</p>`;
  try {
    const diff = await request(`/api/projects/${pid}/wbs-diff`);
    state.pdDiffData = diff;
    const { summary, added, removed, changed } = diff;
    if (diff.has_baseline === false) {
      body.innerHTML = `<p class="empty-state">아직 베이스라인이 없습니다. WBS 승인 시 기준선이 생성되면 비교할 수 있습니다. (현재 항목 ${summary.added}개)</p>`;
      return;
    }
    if (summary.added + summary.removed + summary.changed === 0) {
      body.innerHTML = `<p class="empty-state">베이스라인과 차이가 없습니다.</p>`;
      return;
    }
    const addedRows = added.map(r => `<tr class="diff-added"><td>+</td><td>${r.code}</td><td>${r.name}</td><td colspan="2">신규 추가</td></tr>`).join("");
    const removedRows = removed.map(r => `<tr class="diff-removed"><td>-</td><td>${r.code}</td><td>${r.name}</td><td colspan="2">삭제됨</td></tr>`).join("");
    const changedRows = changed.map(r => {
      const fieldStr = Object.entries(r.changes).map(([k,v]) => `${k}: ${v.before} → ${v.after}`).join(", ");
      return `<tr class="diff-changed"><td>~</td><td>${r.code}</td><td>${r.name}</td><td colspan="2">${fieldStr}</td></tr>`;
    }).join("");
    body.innerHTML = `
      <div class="diff-summary-bar">
        <span class="diff-badge added">+${summary.added} 추가</span>
        <span class="diff-badge removed">-${summary.removed} 삭제</span>
        <span class="diff-badge changed">~${summary.changed} 변경</span>
        <span class="diff-badge unchanged">${summary.unchanged} 동일</span>
      </div>
      <table class="ri-table diff-table">
        <thead><tr><th>구분</th><th>코드</th><th>항목명</th><th colspan="2">변경 내용</th></tr></thead>
        <tbody>${addedRows}${removedRows}${changedRows}</tbody>
      </table>`;
  } catch {
    body.innerHTML = `<p class="empty-state">베이스라인이 없거나 비교에 실패했습니다.</p>`;
  }
}

// 프로젝트 상세 탭 클릭 이벤트
(function initProjectDetailTabs() {
  const tabBar = document.querySelector("#pdTabBar");
  if (!tabBar) return;
  tabBar.addEventListener("click", (e) => {
    const btn = e.target.closest(".pd-tab[data-pd-tab]");
    if (!btn) return;
    state.pdTab = btn.dataset.pdTab;
    state.pdCrList = [];
    state.pdDiffData = null;
    renderProjectDetailBody();
  });
  document.querySelector("#pdBackBtn")?.addEventListener("click", () => {
    applyPortalView("#portfolio", { behavior: "smooth" });
  });
})();

// CR 다이얼로그 제출
(function initCrDialog() {
  const dialog = document.querySelector("#crDialog");
  const form   = document.querySelector("#crForm");
  if (!dialog || !form) return;
  document.querySelector("#crDialogCancel")?.addEventListener("click", () => dialog.close());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = document.querySelector("#crFormStatus");
    const btn = document.querySelector("#crDialogSubmit");
    const pid = state.projectDetail?.project?.id;
    if (!pid) return;
    btn.disabled = true;
    try {
      const payload = {
        title: document.querySelector("#crTitle").value.trim(),
        priority: document.querySelector("#crPriority").value,
        requested_by: document.querySelector("#crRequestedBy").value.trim(),
        wbs_code: document.querySelector("#crWbsCode").value.trim() || null,
        impact_schedule_days: parseInt(document.querySelector("#crScheduleDays").value)||null,
        impact_cost: parseFloat(document.querySelector("#crCost").value)||null,
        impact_scope: document.querySelector("#crImpactScope").value.trim(),
        description: document.querySelector("#crDescription").value.trim(),
      };
      const cr = await request(`/api/projects/${pid}/change-requests`, { method: "POST", body: JSON.stringify(payload) });
      state.pdCrList.unshift(cr);
      status.textContent = `${cr.version} 등록 완료`;
      setTimeout(() => { dialog.close(); renderPdCrTab(); }, 800);
    } catch(err) {
      status.textContent = `오류: ${err.message || "등록 실패"}`;
    } finally { btn.disabled = false; }
  });
})();

/* ── origin/main 이식: renderPdCrTab 의존 헬퍼 ── */
async function decideChangeRequest(crId, action) {
  if (!crId) return;
  let resolution = "";
  if (action === "Rejected") {
    resolution = window.prompt("반려 사유를 입력하세요 (필수):", "");
    if (resolution === null) return;
    if (!resolution.trim()) {
      alert("반려 사유는 필수입니다. 입력 후 다시 시도하세요.");
      return;
    }
  } else {
    if (!window.confirm("이 변경요청을 승인하시겠습니까?")) return;
  }

  try {
    const payload = { status: action };
    if (resolution.trim()) payload.resolution = resolution.trim();
    const updated = await request(`/api/change-requests/${encodeURIComponent(crId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    state.pdCrList = state.pdCrList.map((cr) => cr.id === updated.id ? updated : cr);
    state.portfolioCr = null;
    renderPdCrTab();
  } catch (err) {
    alert(err?.message || "처리 중 오류가 발생했습니다.");
  }
}

/* ── 진척 추이(S-커브): 계획선(WBS 일정으로 계산) vs 실적선(일별 스냅샷) ───────── */
async function loadProjectProgressTrend(projectId, selector = "#pdTrendChart") {
  const box = document.querySelector(selector);
  if (!box || !projectId) return;
  box.dataset.trendProject = projectId;
  try {
    const trend = await request(`/api/projects/${encodeURIComponent(projectId)}/progress-trend`);
    const target = document.querySelector(selector);
    if (!target || target.dataset.trendProject !== projectId) return;  // 다른 프로젝트로 이동한 경우 무시
    target.innerHTML = renderProgressTrendSvg(trend);
  } catch (e) {
    const target = document.querySelector(selector);
    if (target) target.innerHTML = `<p class="empty-state">진척 추이를 불러오지 못했습니다.</p>`;
  }
}

function renderProgressTrendSvg(trend) {
  const planned = (trend?.planned || []).filter((p) => p.date);
  const actual = (trend?.actual || []).filter((p) => p.date);
  if (!planned.length && !actual.length) {
    return `<p class="empty-state">WBS 일정이 없어 추이를 그릴 수 없습니다. WBS 계획에서 시작·종료일을 입력하세요.</p>`;
  }
  const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
  const all = [...planned, ...actual].map((p) => day(p.date)).filter(Number.isFinite);
  if (trend.start) all.push(day(trend.start));
  if (trend.end) all.push(day(trend.end));
  let x0 = Math.min(...all), x1 = Math.max(...all);
  if (x1 - x0 < 86400000 * 7) x1 = x0 + 86400000 * 7;
  const W = 720, H = 240, L = 40, R = 16, T = 14, B = 30;
  const x = (d) => L + ((day(d) - x0) / (x1 - x0)) * (W - L - R);
  const y = (v) => T + (1 - Math.max(0, Math.min(100, Number(v) || 0)) / 100) * (H - T - B);
  const line = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.pct).toFixed(1)}`).join(" ");
  const grid = [0, 25, 50, 75, 100].map((v) =>
    `<line class="tr-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tr-axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("");
  // 월 눈금
  const ticks = [];
  const first = new Date(x0); let t = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + (first.getUTCDate() > 1 ? 1 : 0), 1);
  const stepMonths = Math.max(1, Math.ceil(((x1 - x0) / 86400000 / 30) / 8));
  while (t <= x1) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    ticks.push(`<line class="tr-tick" x1="${x(iso)}" x2="${x(iso)}" y1="${H - B}" y2="${H - B + 4}"/><text class="tr-axis" x="${x(iso)}" y="${H - B + 16}" text-anchor="middle">${d.getUTCMonth() === 0 ? d.getUTCFullYear() + "." : ""}${d.getUTCMonth() + 1}월</text>`);
    t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + stepMonths, 1);
  }
  const today = trend.today && day(trend.today) >= x0 && day(trend.today) <= x1
    ? `<line class="tr-today" x1="${x(trend.today)}" x2="${x(trend.today)}" y1="${T}" y2="${H - B}"/>` : "";
  const lastA = actual[actual.length - 1];
  const dots = actual.map((p) => `<circle class="tr-actual-dot" cx="${x(p.date)}" cy="${y(p.pct)}" r="${actual.length > 40 ? 1.8 : 3}"><title>${escapeHtml(p.date)} 실적 ${p.pct}%${p.planned_pct != null ? ` · 계획 ${p.planned_pct}%` : ""}${p.spi != null ? ` · SPI ${Number(p.spi).toFixed(2)}` : ""}</title></circle>`).join("");
  const cur = trend.current || {};
  const gap = cur.progress_pct != null && cur.planned_pct != null ? Math.round(cur.progress_pct - cur.planned_pct) : null;
  const note = actual.length < 2
    ? `<p class="pd-trend-note">실적선은 오늘부터 하루 1회(프로젝트 목록·WBS 변경 시) 자동 기록되어 쌓입니다.</p>` : "";
  return `
    <div class="pd-trend-summary">
      <span>현재 실적 <strong>${cur.progress_pct ?? 0}%</strong></span>
      <span>계획 <strong>${cur.planned_pct ?? 0}%</strong></span>
      ${gap != null ? `<span>차이 <strong class="plan-gap ${gap < -10 ? "gap-bad" : gap < 0 ? "gap-warn" : "gap-good"}">${gap > 0 ? "+" : ""}${gap}%p</strong></span>` : ""}
      <span>SPI <strong>${cur.spi != null ? Number(cur.spi).toFixed(2) : "—"}</strong></span>
      <span class="u-text-muted-78">기간 ${escapeHtml(trend.start || "?")} ~ ${escapeHtml(trend.end || "?")}</span>
    </div>
    <svg class="pd-trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="진척 추이 차트: 계획 대비 실적">
      ${grid}${ticks.join("")}
      <line class="tr-axis-line" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
      ${today}
      ${planned.length ? `<path class="tr-planned" d="${line(planned)}"/>` : ""}
      ${actual.length > 1 ? `<path class="tr-actual" d="${line(actual)}"/>` : ""}
      ${dots}
      ${lastA ? `<text class="tr-label" x="${Math.min(x(lastA.date) + 6, W - R - 30)}" y="${y(lastA.pct) - 6}">${lastA.pct}%</text>` : ""}
    </svg>${note}`;
}
