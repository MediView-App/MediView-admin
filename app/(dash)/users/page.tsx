"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Card, SkeletonRows, EmptyState, Badge, Button, PageHeader, ErrorBox } from "@/components/ui";
import { ReasonModal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { AdminUser, UserStatus, Page } from "@/lib/types";

const statusTone: Record<UserStatus, "success" | "danger" | "neutral"> = {
  ACTIVE: "success",
  SUSPENDED: "danger",
  WITHDRAWN: "neutral",
  INACTIVE: "neutral",
};
const statusLabel: Record<UserStatus, string> = {
  ACTIVE: "활성",
  SUSPENDED: "정지",
  WITHDRAWN: "탈퇴",
  INACTIVE: "비활성",
};
const roleLabel: Record<string, string> = { PATIENT: "환자", DOCTOR: "의료진", ADMIN: "관리자" };

const roleFilters = [
  { key: "ALL", label: "전체 역할" },
  { key: "PATIENT", label: "환자" },
  { key: "DOCTOR", label: "의료진" },
  { key: "ADMIN", label: "관리자" },
];
const statusFilters = [
  { key: "ALL", label: "전체 상태" },
  { key: "ACTIVE", label: "활성" },
  { key: "SUSPENDED", label: "정지" },
  { key: "INACTIVE", label: "비활성" },
];
const SUSPEND_REASONS = ["약관 위반", "부정 이용 의심", "환자 안전 우려", "본인 요청"];
const PAGE_SIZE = 15;

export default function UsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const [role, setRole] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);

  // URL 쿼리 상태(공유·새로고침 유지).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("role")) setRole(p.get("role")!);
    if (p.get("status")) setStatus(p.get("status")!);
    setQ(p.get("q") ?? "");
    setPage(Math.max(1, Number(p.get("page")) || 1));
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (role !== "ALL") p.set("role", role);
    if (status !== "ALL") p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    if (page > 1) p.set("page", String(page));
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [role, status, q, page]);

  // 검색어 디바운스(입력마다 서버 요청하지 않도록). 확정 시 첫 페이지로.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  // 완전 서버 페이지네이션 — role/status/email 필터·페이지를 서버가 처리.
  const [meta, setMeta] = useState<{ totalPages: number; totalElements: number }>({
    totalPages: 1,
    totalElements: 0,
  });
  const load = useCallback(() => {
    setUsers(null);
    setError(null);
    const p = new URLSearchParams({ page: String(Math.max(0, page - 1)), size: String(PAGE_SIZE) });
    if (role !== "ALL") p.set("role", role);
    if (status !== "ALL") p.set("status", status);
    if (debouncedQ) p.set("email", debouncedQ);
    api<Page<AdminUser>>(`/api/admin/users?${p.toString()}`)
      .then((res) => {
        setUsers(res.content);
        setMeta({ totalPages: Math.max(1, res.totalPages), totalElements: res.totalElements });
      })
      .catch((e) => setError(e.message));
  }, [role, status, debouncedQ, page]);
  useEffect(() => {
    load();
  }, [load]);

  const pageItems = users ?? [];
  const totalPages = meta.totalPages;
  const pageClamped = Math.min(page, totalPages);

  const applyStatus = (id: number, updated: AdminUser) =>
    setUsers((prev) => prev?.map((u) => (u.id === id ? updated : u)) ?? null);

  const changeStatus = async (u: AdminUser, next: UserStatus, reason?: string, viaUndo = false) => {
    setBusy(u.id);
    setSuspendTarget(null);
    try {
      const path = reason
        ? `/api/admin/users/${u.id}/status?reason=${encodeURIComponent(reason)}`
        : `/api/admin/users/${u.id}/status`;
      const updated = await api<AdminUser>(path, { method: "PATCH", body: { status: next } });
      applyStatus(u.id, updated);
      if (!viaUndo) {
        if (next === "SUSPENDED") {
          toast({
            message: `${u.email} 계정을 정지했어요.`,
            tone: "default",
            actionLabel: "활성화로 되돌리기",
            onAction: () => changeStatus(u, "ACTIVE", undefined, true),
          });
        } else {
          toast({ message: `${u.email} 계정을 활성화했어요.`, tone: "success" });
        }
      }
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "처리 실패", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  // 서버 페이지네이션이므로 현재 페이지만 내보내면 오해를 준다.
  // 필터에 맞는 데이터를 최대치(서버 상한)로 다시 받아 CSV 로 만든다.
  const exportCsv = async () => {
    const p = new URLSearchParams({ page: "0", size: "100" });
    if (role !== "ALL") p.set("role", role);
    if (status !== "ALL") p.set("status", status);
    if (debouncedQ) p.set("email", debouncedQ);
    let data: AdminUser[] = [];
    try {
      const res = await api<Page<AdminUser>>(`/api/admin/users?${p.toString()}`);
      data = res.content;
      if (res.totalElements > data.length) {
        toast({ message: `상위 ${data.length}건만 내보냈어요(전체 ${res.totalElements}건).`, tone: "default" });
      }
    } catch {
      toast({ message: "내보내기에 실패했어요.", tone: "danger" });
      return;
    }
    const header = ["id", "email", "phone", "role", "status", "createdAt"];
    const rows = data.map((u) => [u.id, u.email, u.phone ?? "", u.role, u.status, u.createdAt ?? ""]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "users.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorBox message={error} />;

  return (
    <div>
      <PageHeader
        title="사용자 관리"
        subtitle="계정 상태를 관리합니다 (정지 시 세션 회수)"
        right={
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!pageItems.length}>
            CSV 내보내기
          </Button>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          aria-label="역할 필터"
          className="h-9 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-content outline-none focus:border-brand"
        >
          {roleFilters.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="상태 필터"
          className="h-9 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-content outline-none focus:border-brand"
        >
          {statusFilters.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
        <div className="ml-auto w-full sm:w-64">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이메일 검색"
            aria-label="사용자 검색"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-[13px] text-content outline-none transition-colors focus:border-brand"
          />
        </div>
      </div>

      {!users ? (
        <SkeletonRows />
      ) : pageItems.length === 0 ? (
        <Card className="mt-4">
          <EmptyState title="사용자가 없습니다" hint="검색어나 필터를 바꿔 다시 찾아보세요." />
        </Card>
      ) : (
        <>
          <Card className="mt-4 overflow-hidden">
            <div className="divide-y divide-line">
              {pageItems.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-content">{u.email}</span>
                      <Badge tone={statusTone[u.status]}>{statusLabel[u.status]}</Badge>
                    </div>
                    <div className="mt-0.5 text-[13px] text-muted">
                      {roleLabel[u.role] ?? u.role}
                      {u.phone ? ` · ${u.phone}` : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {u.status === "ACTIVE" ? (
                      <Button size="sm" variant="danger" disabled={busy === u.id} onClick={() => setSuspendTarget(u)}>
                        정지
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="success"
                        disabled={busy === u.id}
                        onClick={() => changeStatus(u, "ACTIVE")}
                      >
                        활성화
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-[13px] text-muted">
              <span>
                총 {meta.totalElements}명 중 {(pageClamped - 1) * PAGE_SIZE + 1}–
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
        open={!!suspendTarget}
        title="계정 정지"
        description={suspendTarget ? `${suspendTarget.email} 계정을 정지합니다. 진행 중 세션이 회수됩니다.` : ""}
        confirmLabel="정지"
        reasons={SUSPEND_REASONS}
        busy={busy === suspendTarget?.id}
        onConfirm={(reason) => suspendTarget && changeStatus(suspendTarget, "SUSPENDED", reason)}
        onClose={() => setSuspendTarget(null)}
      />
    </div>
  );
}
