"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Card, SkeletonRows, EmptyState, Badge, Button, PageHeader, ErrorBox } from "@/components/ui";
import { ReasonModal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { Organization, OrgStatus, Page } from "@/lib/types";

const statusTone: Record<OrgStatus, "success" | "warning" | "danger" | "neutral"> = {
  APPROVED: "success",
  PENDING: "warning",
  REJECTED: "danger",
  SUSPENDED: "neutral",
};
const statusLabel: Record<OrgStatus, string> = {
  APPROVED: "승인됨",
  PENDING: "대기",
  REJECTED: "반려",
  SUSPENDED: "정지",
};

const REJECT_REASONS = ["사업자 정보 불일치", "서류 미비", "중복 신청", "자격 요건 미달"];
const SUSPEND_REASONS = ["약관 위반 신고", "휴·폐업 확인", "환자 안전 우려", "결제/정산 문제"];

type Pending = { org: Organization; action: "reject" | "suspend" };

export default function OrganizationsPage() {
  const toast = useToast();
  const [orgs, setOrgs] = useState<Organization[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const load = () => {
    api<Page<Organization>>("/api/admin/organizations?size=100")
      .then((p) => setOrgs(p.content))
      .catch((e) => setError(e.message));
  };
  useEffect(load, []);

  const filtered = useMemo(() => {
    const list = orgs ?? [];
    const kw = q.trim().toLowerCase();
    if (!kw) return list;
    return list.filter((o) =>
      [o.name, o.bizNo, o.phone, o.address].filter(Boolean).some((v) => String(v).toLowerCase().includes(kw)),
    );
  }, [orgs, q]);

  const apply = (updated: Organization) =>
    setOrgs((prev) => prev?.map((o) => (o.id === updated.id ? updated : o)) ?? null);

  // 승인은 긍정 조치라 사유 없이 즉시. 실패는 토스트로.
  const approve = async (o: Organization, viaUndo = false) => {
    setBusy(o.id);
    try {
      const updated = await api<Organization>(`/api/admin/organizations/${o.id}/approve`, { method: "POST" });
      apply(updated);
      if (!viaUndo) toast({ message: `${o.name} 을(를) 승인했어요.`, tone: "success" });
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "처리 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  // 반려/정지는 사유 필수 → 서버 전달(감사 로그) + 되돌리기(승인) 토스트.
  const runReasoned = async (p: Pending, reason: string) => {
    const { org, action } = p;
    setBusy(org.id);
    setPending(null);
    try {
      const updated = await api<Organization>(
        `/api/admin/organizations/${org.id}/${action}?reason=${encodeURIComponent(reason)}`,
        { method: "POST" },
      );
      apply(updated);
      toast({
        message: `${org.name} 을(를) ${action === "reject" ? "반려" : "정지"}했어요.`,
        tone: "default",
        actionLabel: "승인으로 되돌리기",
        onAction: () => approve(org, true),
      });
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "처리 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = () => {
    const header = ["id", "name", "type", "bizNo", "phone", "status"];
    const rows = filtered.map((o) => [o.id, o.name, o.type, o.bizNo, o.phone ?? "", o.status]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "organizations.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorBox message={error} />;

  return (
    <div>
      <PageHeader
        title="기관 승인"
        subtitle="의료기관 등록을 검토하고 승인/반려합니다"
        right={
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!filtered.length}>
            CSV 내보내기
          </Button>
        }
      />

      <div className="mt-6 flex justify-end">
        <div className="w-full sm:w-72">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="기관명·사업자번호·연락처 검색"
            aria-label="기관 검색"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-[13px] text-content outline-none transition-colors focus:border-brand"
          />
        </div>
      </div>

      {!orgs ? (
        <SkeletonRows />
      ) : filtered.length === 0 ? (
        <Card className="mt-4">
          <EmptyState
            title={q ? "검색 결과가 없습니다" : "등록된 기관이 없습니다"}
            hint={q ? "다른 검색어를 입력해 보세요." : "기관이 가입 신청하면 이곳에서 승인·반려할 수 있습니다."}
          />
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="divide-y divide-line">
            {filtered.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-content">{o.name}</span>
                    <Badge tone={statusTone[o.status]}>{statusLabel[o.status]}</Badge>
                  </div>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {o.type === "CLINIC" ? "의원" : "병원"} · 사업자 {o.bizNo}
                    {o.phone ? ` · ${o.phone}` : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  {o.status !== "APPROVED" ? (
                    <Button size="sm" variant="success" disabled={busy === o.id} onClick={() => approve(o)}>
                      승인
                    </Button>
                  ) : null}
                  {o.status === "PENDING" ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy === o.id}
                      onClick={() => setPending({ org: o, action: "reject" })}
                    >
                      반려
                    </Button>
                  ) : null}
                  {o.status === "APPROVED" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy === o.id}
                      onClick={() => setPending({ org: o, action: "suspend" })}
                    >
                      정지
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 반려/정지 사유 필수 */}
      <ReasonModal
        open={!!pending}
        title={pending?.action === "suspend" ? "기관 정지" : "기관 반려"}
        description={
          pending
            ? `${pending.org.name} 을(를) ${pending.action === "suspend" ? "정지" : "반려"}합니다. 사유는 기관에 전달되고 감사 기록에 남습니다.`
            : ""
        }
        confirmLabel={pending?.action === "suspend" ? "정지" : "반려"}
        reasons={pending?.action === "suspend" ? SUSPEND_REASONS : REJECT_REASONS}
        busy={busy === pending?.org.id}
        onConfirm={(reason) => pending && runReasoned(pending, reason)}
        onClose={() => setPending(null)}
      />
    </div>
  );
}
