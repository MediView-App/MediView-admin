"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Card, SkeletonRows, EmptyState, Badge, Button, PageHeader, ErrorBox } from "@/components/ui";
import { ReasonModal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { AdminReview, Page } from "@/lib/types";

function Stars({ n }: { n: number }) {
  return (
    <span className="text-[13px] tracking-tight text-warning" aria-label={`${n}점`}>
      {"★".repeat(n)}
      <span className="text-line">{"★".repeat(5 - n)}</span>
    </span>
  );
}

const DELETE_REASONS = ["욕설·비방", "개인정보 노출", "허위·광고", "진료 무관 내용"];
const PAGE_SIZE = 15;

export default function ReviewsPage() {
  const toast = useToast();
  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [maxRating, setMaxRating] = useState(0); // 0 = 전체, n = n점 이하만(낮은 평점 우선 검토)
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<AdminReview | null>(null);

  const [meta, setMeta] = useState({ totalPages: 1, totalElements: 0 });
  // 검색어 디바운스 → 서버 재조회(코멘트 검색). 작성자 이름은 서버 검색 제외.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    setReviews(null);
    setError(null);
    const p = new URLSearchParams({ page: String(Math.max(0, page - 1)), size: String(PAGE_SIZE) });
    if (maxRating) p.set("maxRating", String(maxRating));
    if (debouncedQ) p.set("q", debouncedQ);
    api<Page<AdminReview>>(`/api/admin/reviews?${p.toString()}`)
      .then((res) => {
        setReviews(res.content);
        setMeta({ totalPages: Math.max(1, res.totalPages), totalElements: res.totalElements });
      })
      .catch((e) => setError(e.message));
  }, [page, maxRating, debouncedQ]);
  useEffect(() => {
    load();
  }, [load]);

  const pageItems = reviews ?? [];
  const totalPages = meta.totalPages;
  const pageClamped = Math.min(page, totalPages);

  const remove = async (r: AdminReview, reason: string) => {
    setBusy(r.id);
    setDeleteTarget(null);
    try {
      await api(`/api/admin/reviews/${r.id}?reason=${encodeURIComponent(reason)}`, { method: "DELETE" });
      setReviews((prev) => prev?.filter((x) => x.id !== r.id) ?? null);
      toast({ message: "리뷰를 삭제했어요.", tone: "default" });
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "삭제 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    const p = new URLSearchParams({ page: "0", size: "100" });
    if (maxRating) p.set("maxRating", String(maxRating));
    if (debouncedQ) p.set("q", debouncedQ);
    let data: AdminReview[] = [];
    try {
      data = (await api<Page<AdminReview>>(`/api/admin/reviews?${p.toString()}`)).content;
    } catch {
      return;
    }
    const header = ["id", "rating", "doctor", "patient", "comment", "createdAt"];
    const rows = data.map((r) => [r.id, r.rating, r.doctorName ?? "", r.patientName ?? "", r.comment ?? "", r.createdAt ?? ""]);
    const csv = [header, ...rows]
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "reviews.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorBox message={error} />;

  return (
    <div>
      <PageHeader
        title="리뷰 관리"
        subtitle="최근 진료 후기를 검토하고 부적절한 리뷰를 삭제합니다"
        right={
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!pageItems.length}>
            CSV 내보내기
          </Button>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {[0, 1, 2, 3].map((n) => (
          <button
            key={n}
            onClick={() => {
              setMaxRating(n);
              setPage(1);
            }}
            aria-pressed={maxRating === n}
            className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${
              maxRating === n ? "bg-brand text-white" : "border border-line bg-surface text-muted hover:text-content"
            }`}
          >
            {n === 0 ? "전체 평점" : `${n}점 이하`}
          </button>
        ))}
        <div className="ml-auto w-full sm:w-64">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="리뷰 내용 검색"
            aria-label="리뷰 검색"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-[13px] text-content outline-none transition-colors focus:border-brand"
          />
        </div>
      </div>

      {!reviews ? (
        <SkeletonRows />
      ) : pageItems.length === 0 ? (
        <Card className="mt-4">
          <EmptyState
            title={q || maxRating ? "조건에 맞는 리뷰가 없습니다" : "등록된 리뷰가 없습니다"}
            hint={q || maxRating ? "검색어나 평점 필터를 바꿔 보세요." : "환자가 진료 후 리뷰를 남기면 이곳에 표시됩니다."}
          />
        </Card>
      ) : (
        <>
          <Card className="mt-4 overflow-hidden">
            <div className="divide-y divide-line">
              {pageItems.map((r) => (
                <div key={r.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Stars n={r.rating} />
                      <span className="text-[13px] font-semibold text-content">{r.doctorName ?? "의료진"}</span>
                      <Badge tone="neutral">{r.patientName ?? "익명"}</Badge>
                    </div>
                    {r.comment ? (
                      <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{r.comment}</p>
                    ) : (
                      <p className="mt-1.5 text-[13px] italic text-subtle">코멘트 없음</p>
                    )}
                  </div>
                  <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => setDeleteTarget(r)}>
                    삭제
                  </Button>
                </div>
              ))}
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

      <ReasonModal
        open={!!deleteTarget}
        title="리뷰 삭제"
        description="삭제하면 되돌릴 수 없습니다. 사유는 감사 기록에 남습니다."
        confirmLabel="삭제"
        reasons={DELETE_REASONS}
        busy={busy === deleteTarget?.id}
        onConfirm={(reason) => deleteTarget && remove(deleteTarget, reason)}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
