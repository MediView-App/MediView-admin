"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Card, SkeletonRows, EmptyState, Badge, Button, PageHeader, ErrorBox } from "@/components/ui";
import { Modal, ReasonModal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { AdminDoctor, DoctorVerification, Page } from "@/lib/types";

const vTone: Record<DoctorVerification, "success" | "warning" | "danger" | "neutral"> = {
  VERIFIED: "success",
  PENDING: "warning",
  REJECTED: "danger",
  SUSPENDED: "neutral",
};
const vLabel: Record<DoctorVerification, string> = {
  VERIFIED: "검증됨",
  PENDING: "대기",
  REJECTED: "반려",
  SUSPENDED: "정지",
};

const filters: { key: DoctorVerification | "ALL"; label: string }[] = [
  { key: "PENDING", label: "검증 대기" },
  { key: "VERIFIED", label: "검증됨" },
  { key: "REJECTED", label: "반려" },
  { key: "ALL", label: "전체" },
];

const REJECT_REASONS = ["면허번호 불일치", "서류 판독 불가", "기관 미승인", "중복 계정 의심", "정보 불충분"];
const PAGE_SIZE = 10;

/** 반려 사유를 서버로 전달하면서 목록도 새로고침. */
function rejectPath(id: number, reason: string) {
  return `/api/admin/organizations/doctors/${id}/reject?reason=${encodeURIComponent(reason)}`;
}

export default function DoctorsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<DoctorVerification | "ALL">("PENDING");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [docs, setDocs] = useState<AdminDoctor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const [detail, setDetail] = useState<AdminDoctor | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<AdminDoctor | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminDoctor | null>(null);
  const [checks, setChecks] = useState<boolean[]>([false, false, false]);

  // URL 쿼리 상태 동기화(공유·새로고침 시 필터 유지). useSearchParams 의 CSR bail-out 회피.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const s = p.get("status");
    if (s && ["PENDING", "VERIFIED", "REJECTED", "ALL"].includes(s)) {
      setStatus(s as DoctorVerification | "ALL");
    }
    setQ(p.get("q") ?? "");
    setPage(Math.max(1, Number(p.get("page")) || 1));
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (status !== "PENDING") p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    if (page > 1) p.set("page", String(page));
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [status, q, page]);

  const [meta, setMeta] = useState({ totalPages: 1, totalElements: 0 });
  // 검색어 디바운스 → 서버 재조회.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    setDocs(null);
    setError(null);
    // 서버 페이지네이션 + 검색(이메일·전문과·기관명). 이름은 별도 테이블이라 서버 검색 제외.
    const params = new URLSearchParams({ page: String(Math.max(0, page - 1)), size: String(PAGE_SIZE) });
    if (status !== "ALL") params.set("status", status);
    if (debouncedQ) params.set("q", debouncedQ);
    api<Page<AdminDoctor>>(`/api/admin/organizations/doctors?${params.toString()}`)
      .then((res) => {
        setDocs(res.content);
        setMeta({ totalPages: Math.max(1, res.totalPages), totalElements: res.totalElements });
      })
      .catch((e) => setError(e.message));
  }, [status, debouncedQ, page]);
  useEffect(() => {
    load();
  }, [load]);

  // 위험도 점수 — 검토 우선순위를 정하는 근거(높을수록 먼저 봐야 함).
  const riskOf = (d: AdminDoctor): number => {
    let r = 0;
    if (d.organizationStatus !== "APPROVED") r += 2; // 미승인 기관 소속
    if (!d.name) r += 1; // 이름 미등록(신원 불명확)
    if (!d.specialty) r += 1; // 전문과 미등록(정보 불충분)
    return r;
  };

  // 검증 대기 화면은 현재 페이지 내에서 위험도 높은 건을 먼저 노출한다(대기 큐).
  const pageItems = useMemo(() => {
    const list = docs ?? [];
    return status === "PENDING" ? [...list].sort((a, b) => riskOf(b) - riskOf(a)) : list;
  }, [docs, status]);

  const totalPages = meta.totalPages;
  const pageClamped = Math.min(page, totalPages);

  const runVerify = async (d: AdminDoctor) => {
    setBusy(d.id);
    setVerifyTarget(null);
    try {
      await api(`/api/admin/organizations/doctors/${d.id}/verify`, { method: "POST" });
      toast({ message: `${d.name ?? d.email} 검증을 승인했어요.`, tone: "success" });
      setDetail(null);
      load();
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "처리 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const runReject = async (d: AdminDoctor, reason: string) => {
    setBusy(d.id);
    setRejectTarget(null);
    try {
      await api(rejectPath(d.id, reason), { method: "POST" });
      setDetail(null);
      toast({
        message: `${d.name ?? d.email} 검증을 반려했어요.`,
        tone: "default",
        actionLabel: "승인으로 되돌리기",
        onAction: () => runVerify(d),
      });
      load();
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "처리 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    const p = new URLSearchParams({ page: "0", size: "100" });
    if (status !== "ALL") p.set("status", status);
    if (debouncedQ) p.set("q", debouncedQ);
    let data: AdminDoctor[] = [];
    try {
      data = (await api<Page<AdminDoctor>>(`/api/admin/organizations/doctors?${p.toString()}`)).content;
    } catch {
      return;
    }
    const header = ["id", "name", "email", "specialty", "organization", "orgStatus", "verification"];
    const rows = data.map((d) => [
      d.id,
      d.name ?? "",
      d.email,
      d.specialty ?? "",
      d.organizationName,
      d.organizationStatus,
      d.verificationStatus,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doctors-${status.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorBox message={error} />;

  return (
    <div>
      <PageHeader
        title="의료진 검증"
        subtitle="면허 검증을 검토하고 승인/반려합니다"
        right={
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!pageItems.length}>
            CSV 내보내기
          </Button>
        }
      />

      {/* 필터 + 검색 */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => {
              setStatus(f.key);
              setPage(1);
            }}
            className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${
              status === f.key
                ? "bg-brand text-white"
                : "border border-line bg-surface text-muted hover:text-content"
            }`}
          >
            {f.label}
          </button>
        ))}
        <div className="ml-auto w-full sm:w-64">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이메일·전문과·기관 검색"
            aria-label="의료진 검색"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-[13px] text-content outline-none transition-colors focus:border-brand"
          />
        </div>
      </div>

      {!docs ? (
        <SkeletonRows />
      ) : pageItems.length === 0 ? (
        <Card className="mt-4">
          <EmptyState
            title={q ? "검색 결과가 없습니다" : "해당 상태의 의료진이 없습니다"}
            hint={q ? "다른 검색어를 입력하거나 상태 필터를 바꿔 보세요." : "위 상태 필터를 바꾸면 다른 의료진을 볼 수 있습니다."}
          />
        </Card>
      ) : (
        <>
          <Card className="mt-4 overflow-hidden">
            <div className="divide-y divide-line">
              {pageItems.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <button
                    onClick={() => setDetail(d)}
                    className="flex min-w-0 flex-1 items-center gap-4 text-left"
                    aria-label={`${d.name ?? d.email} 상세 보기`}
                  >
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary-50 text-[15px] font-bold text-brand-ink">
                      {(d.name ?? d.email).charAt(0)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-content">{d.name ?? "이름 미등록"}</span>
                        <Badge tone={vTone[d.verificationStatus]}>{vLabel[d.verificationStatus]}</Badge>
                        {status === "PENDING" && riskOf(d) >= 3 ? <Badge tone="danger">우선 검토</Badge> : null}
                        {d.organizationStatus !== "APPROVED" ? <Badge tone="neutral">기관 미승인</Badge> : null}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-muted">
                        {d.specialty ?? "전문과 미등록"} · {d.organizationName} · {d.email}
                      </div>
                    </div>
                  </button>
                  <div className="flex gap-2">
                    {d.verificationStatus !== "VERIFIED" ? (
                      <Button
                        size="sm"
                        variant="success"
                        disabled={busy === d.id}
                        onClick={() => {
                          setChecks([false, false, false]);
                          setVerifyTarget(d);
                        }}
                      >
                        검증 승인
                      </Button>
                    ) : null}
                    {d.verificationStatus === "PENDING" ? (
                      <Button size="sm" variant="danger" disabled={busy === d.id} onClick={() => setRejectTarget(d)}>
                        반려
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* 페이지네이션 */}
          {totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-[13px] text-muted">
              <span>
                총 {meta.totalElements}건 중 {(pageClamped - 1) * PAGE_SIZE + 1}–
                {(pageClamped - 1) * PAGE_SIZE + pageItems.length}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={pageClamped <= 1} onClick={() => setPage((p) => p - 1)}>
                  이전
                </Button>
                <span className="grid place-items-center px-2 font-semibold text-content">
                  {pageClamped}/{totalPages}
                </span>
                <Button size="sm" variant="secondary" disabled={pageClamped >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  다음
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* 상세 드로어 */}
      {detail ? (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label="의료진 상세">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDetail(null)} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="text-[17px] font-bold text-content">의료진 상세</h2>
              <button
                onClick={() => setDetail(null)}
                aria-label="닫기"
                className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-content"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="grid h-14 w-14 place-items-center rounded-full bg-primary-50 text-[20px] font-bold text-brand-ink">
                  {(detail.name ?? detail.email).charAt(0)}
                </div>
                <div>
                  <div className="text-[17px] font-bold text-content">{detail.name ?? "이름 미등록"}</div>
                  <Badge tone={vTone[detail.verificationStatus]}>{vLabel[detail.verificationStatus]}</Badge>
                </div>
              </div>
              <dl className="mt-6 space-y-3 text-[14px]">
                <Row k="이메일" v={detail.email} />
                <Row k="전문과" v={detail.specialty ?? "미등록"} />
                <Row k="소속 기관" v={detail.organizationName} />
                <Row
                  k="기관 승인 상태"
                  v={detail.organizationStatus === "APPROVED" ? "승인됨" : "미승인 — 확인 필요"}
                  warn={detail.organizationStatus !== "APPROVED"}
                />
                <Row k="사용자 ID" v={`#${detail.userId}`} />
              </dl>
              {detail.organizationStatus !== "APPROVED" ? (
                <p className="mt-4 rounded-lg bg-status-caution-bg px-3 py-2.5 text-[13px] text-status-caution-ink">
                  소속 기관이 아직 승인되지 않았습니다. 기관 승인 후 검증을 진행하는 것을 권장합니다.
                </p>
              ) : null}
            </div>
            <div className="flex gap-2 border-t border-line px-6 py-4">
              {detail.verificationStatus !== "VERIFIED" ? (
                <Button
                  variant="success"
                  className="flex-1"
                  disabled={busy === detail.id}
                  onClick={() => {
                    setChecks([false, false, false]);
                    setVerifyTarget(detail);
                  }}
                >
                  검증 승인
                </Button>
              ) : null}
              {detail.verificationStatus === "PENDING" ? (
                <Button variant="danger" className="flex-1" disabled={busy === detail.id} onClick={() => setRejectTarget(detail)}>
                  반려
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* 승인 전 확인 체크리스트 */}
      <Modal open={!!verifyTarget} onClose={() => setVerifyTarget(null)} title="검증 승인 전 확인">
        <p className="text-[14px] leading-6 text-muted">아래 항목을 확인한 뒤 승인하세요.</p>
        <div className="mt-3 space-y-2">
          {["본인/신원 정보를 확인했습니다.", "면허 정보가 유효함을 확인했습니다.", "소속 기관 승인 상태를 확인했습니다."].map(
            (label, i) => (
              <label key={i} className="flex items-start gap-2.5 text-[14px] text-content">
                <input
                  type="checkbox"
                  checked={checks[i]}
                  onChange={(e) => setChecks((c) => c.map((v, j) => (j === i ? e.target.checked : v)))}
                  className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                />
                {label}
              </label>
            ),
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setVerifyTarget(null)}>
            취소
          </Button>
          <Button
            variant="success"
            disabled={!checks.every(Boolean) || busy === verifyTarget?.id}
            onClick={() => verifyTarget && runVerify(verifyTarget)}
          >
            승인
          </Button>
        </div>
      </Modal>

      {/* 반려 사유 필수 */}
      <ReasonModal
        open={!!rejectTarget}
        title="검증 반려"
        description={rejectTarget ? `${rejectTarget.name ?? rejectTarget.email} 의 검증을 반려합니다. 사유는 신청자에게 전달됩니다.` : ""}
        confirmLabel="반려"
        reasons={REJECT_REASONS}
        busy={busy === rejectTarget?.id}
        onConfirm={(reason) => rejectTarget && runReject(rejectTarget, reason)}
        onClose={() => setRejectTarget(null)}
      />
    </div>
  );
}

function Row({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className={`text-right font-medium ${warn ? "text-status-caution-ink" : "text-content"}`}>{v}</dd>
    </div>
  );
}
