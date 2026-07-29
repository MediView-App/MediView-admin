"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Card, SkeletonRows, EmptyState, Badge, Button, PageHeader, ErrorBox } from "@/components/ui";
import type { AuditLog, Page } from "@/lib/types";

// 조치 종류에 따라 톤을 달리해 위험 조치를 한눈에.
function actionTone(action: string): "success" | "warning" | "danger" | "neutral" | "brand" {
  if (/REJECT|SUSPEND|DELETE|REVOKE/.test(action)) return "danger";
  if (/APPROVE|VERIFY|CONFIRM/.test(action)) return "success";
  if (/READ|LIST|VIEW/.test(action)) return "neutral";
  return "brand";
}

function resultOf(metadataJson?: string): string | null {
  if (!metadataJson) return null;
  try {
    const m = JSON.parse(metadataJson) as { result?: string };
    return m.result ?? null;
  } catch {
    return null;
  }
}

function fmtTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ko-KR");
}

const PAGE_SIZE = 20;

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [onlyReason, setOnlyReason] = useState(false);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ totalPages: 1, totalElements: 0 });

  // 검색어 디바운스 → 서버 재조회(첫 페이지로).
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    setLogs(null);
    setError(null);
    const p = new URLSearchParams({ page: String(Math.max(0, page - 1)), size: String(PAGE_SIZE) });
    if (onlyReason) p.set("reasonOnly", "true");
    if (debouncedQ) p.set("q", debouncedQ);
    api<Page<AuditLog>>(`/api/admin/audit-logs?${p.toString()}`)
      .then((res) => {
        setLogs(res.content);
        setMeta({ totalPages: Math.max(1, res.totalPages), totalElements: res.totalElements });
      })
      .catch((e) => setError(e.message));
  }, [page, onlyReason, debouncedQ]);
  useEffect(() => {
    load();
  }, [load]);

  const pageItems = logs ?? [];
  const totalPages = meta.totalPages;
  const pageClamped = Math.min(page, totalPages);

  // CSV 는 현재 필터에 맞는 데이터를 최대치(서버 상한 100)로 재조회해 내보낸다.
  const exportCsv = async () => {
    const p = new URLSearchParams({ page: "0", size: "100" });
    if (onlyReason) p.set("reasonOnly", "true");
    if (debouncedQ) p.set("q", debouncedQ);
    let data: AuditLog[] = [];
    try {
      const res = await api<Page<AuditLog>>(`/api/admin/audit-logs?${p.toString()}`);
      data = res.content;
    } catch {
      return;
    }
    const header = ["id", "createdAt", "actorId", "action", "targetType", "targetId", "result", "reason", "ip"];
    const rows = data.map((l) => [
      l.id,
      l.createdAt ?? "",
      l.actorId ?? "",
      l.action,
      l.targetType ?? "",
      l.targetId ?? "",
      resultOf(l.metadataJson) ?? "",
      l.reason ?? "",
      l.ip ?? "",
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audit-logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorBox message={error} />;

  return (
    <div>
      <PageHeader
        title="감사 로그"
        subtitle="민감 조치의 수행 이력과 사유를 확인합니다"
        right={
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!pageItems.length}>
            CSV 내보내기
          </Button>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <button
          onClick={() => {
            setOnlyReason((v) => !v);
            setPage(1);
          }}
          aria-pressed={onlyReason}
          className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${
            onlyReason ? "bg-brand text-white" : "border border-line bg-surface text-muted hover:text-content"
          }`}
        >
          사유 있는 조치만
        </button>
        <div className="ml-auto w-full sm:w-72">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="동작·대상·사유 검색"
            aria-label="감사 로그 검색"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-[13px] text-content outline-none transition-colors focus:border-brand"
          />
        </div>
      </div>

      {!logs ? (
        <SkeletonRows />
      ) : pageItems.length === 0 ? (
        <Card className="mt-4">
          <EmptyState
            title={q || onlyReason ? "조건에 맞는 로그가 없습니다" : "감사 로그가 없습니다"}
            hint="승인·반려·정지 등 민감 조치를 수행하면 이곳에 기록됩니다."
          />
        </Card>
      ) : (
        <>
          <Card className="mt-4 overflow-hidden">
            <div className="divide-y divide-line">
              {pageItems.map((l) => {
                const result = resultOf(l.metadataJson);
                return (
                  <div key={l.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={actionTone(l.action)}>{l.action}</Badge>
                        {l.targetType ? (
                          <span className="text-[13px] text-muted">
                            {l.targetType}
                            {l.targetId != null ? ` #${l.targetId}` : ""}
                          </span>
                        ) : null}
                        {result && result !== "SUCCESS" ? (
                          <Badge tone="danger">{result}</Badge>
                        ) : null}
                      </div>
                      {l.reason ? (
                        <p className="mt-1.5 text-[13px] text-content">
                          <span className="font-semibold text-muted">사유: </span>
                          {l.reason}
                        </p>
                      ) : null}
                      <div className="mt-1 text-[12px] text-subtle">
                        {l.actorId != null ? `관리자 #${l.actorId}` : "시스템"}
                        {l.ip ? ` · ${l.ip}` : ""}
                      </div>
                    </div>
                    <time className="shrink-0 text-[12px] text-subtle">{fmtTime(l.createdAt)}</time>
                  </div>
                );
              })}
            </div>
          </Card>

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
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pageClamped >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  다음
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
