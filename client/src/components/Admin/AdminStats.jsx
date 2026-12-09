import React, { useEffect, useState } from "react";
import { Users, Layout, MessageSquare, Radio } from "lucide-react";
import { getAdminStats } from "../../api/admin";
import Skeleton from "../ui/Skeleton";

function StatCard({ icon, label, value, color = "text-brand-600" }) {
  const StatIcon = icon;
  return (
    <div className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-5">
      <div className="flex items-center gap-3">
        <div className={`rounded-control bg-brand-50 p-2.5 dark:bg-brand-600/15 ${color}`}>
          <StatIcon size={20} />
        </div>
        <div>
          <p className="text-2xl font-bold text-[var(--surface-text)]">
            {value ?? "—"}
          </p>
          <p className="text-sm text-[var(--surface-muted)]">{label}</p>
        </div>
      </div>
    </div>
  );
}

export default function AdminStats() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAdminStats()
      .then(setStats)
      .finally(() => setLoading(false));
  }, []);

  if (loading)
    return (
      <div role="status" aria-label="Loading analytics" className="space-y-6">
        <Skeleton className="h-5 w-28" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-5">
              <Skeleton className="h-10 w-10 rounded-control" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-6 w-12" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="h-48 w-full rounded-card" />
      </div>
    );
  if (!stats || stats.error) return <div className="text-sm text-red-500">Failed to load stats.</div>;

  const maxDay = Math.max(1, ...(stats.dailyBoards || []).map((d) => d.count));

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-[var(--surface-text)]">Analytics</h2>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard icon={Users} label="Total users" value={stats.totalUsers} />
        <StatCard icon={Layout} label="Total boards" value={stats.totalBoards} />
        <StatCard icon={MessageSquare} label="Total comments" value={stats.totalComments} />
        <StatCard icon={Layout} label="New boards (7d)" value={stats.newBoards} />
        <StatCard icon={Radio} label="Active now" value={stats.activeBoards} color="text-green-600" />
      </div>

      {/* Daily boards chart */}
      <div className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-5">
        <h3 className="mb-4 text-sm font-semibold text-[var(--surface-text)]">
          Boards created — last 7 days
        </h3>
        <div className="flex items-end gap-2 h-32">
          {(stats.dailyBoards || []).map((d) => (
            <div key={d._id} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs text-[var(--surface-muted)]">{d.count > 0 ? d.count : ""}</span>
              <div
                className="w-full rounded-t bg-brand-600"
                style={{ height: `${Math.round((d.count / maxDay) * 100)}%`, minHeight: d.count > 0 ? 4 : 2, opacity: d.count > 0 ? 1 : 0.15 }}
              />
              <span className="text-2xs text-[var(--surface-muted)]">
                {new Date(d._id + "T00:00:00").toLocaleDateString("en", { weekday: "short" })}
              </span>
            </div>
          ))}
        </div>
      </div>

      <AiUsage usage={stats.aiUsage} />
    </div>
  );
}

// Which models answered AI calls this week, how often the server fell back to
// another model, and how each prompt version fared (overhaul slice 31).
function AiUsage({ usage }) {
  if (!usage) return null;
  const cell = "px-3 py-1.5 text-left";
  const head = `${cell} text-xs font-medium text-[var(--surface-muted)]`;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-5">
        <h3 className="mb-3 text-sm font-semibold text-[var(--surface-text)]">
          AI calls by model — last 7 days ({usage.total})
        </h3>
        {usage.byModel.length === 0 ? (
          <p className="text-sm text-[var(--surface-muted)]">No AI calls yet.</p>
        ) : (
          <table className="w-full text-sm text-[var(--surface-text)]">
            <thead>
              <tr>
                <th className={head}>Model</th>
                <th className={head}>Calls</th>
                <th className={head}>As fallback</th>
                <th className={head}>Failed</th>
              </tr>
            </thead>
            <tbody>
              {usage.byModel.map((m) => (
                <tr key={m.model || "none"} className="border-t border-[var(--surface-border)]">
                  <td className={cell}>{m.model || "None (refused before a call)"}</td>
                  <td className={cell}>{m.calls}</td>
                  <td className={cell}>{m.fellBack}</td>
                  <td className={cell}>{m.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-5">
        <h3 className="mb-3 text-sm font-semibold text-[var(--surface-text)]">
          AI calls by prompt version — last 7 days
        </h3>
        {usage.byPrompt.length === 0 ? (
          <p className="text-sm text-[var(--surface-muted)]">No prompted calls yet.</p>
        ) : (
          <table className="w-full text-sm text-[var(--surface-text)]">
            <thead>
              <tr>
                <th className={head}>Prompt</th>
                <th className={head}>Version</th>
                <th className={head}>Calls</th>
                <th className={head}>Failed</th>
              </tr>
            </thead>
            <tbody>
              {usage.byPrompt.map((p) => (
                <tr key={`${p.prompt}@${p.version}`} className="border-t border-[var(--surface-border)]">
                  <td className={cell}>{p.prompt}</td>
                  <td className={cell}>v{p.version}</td>
                  <td className={cell}>{p.calls}</td>
                  <td className={cell}>{p.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
