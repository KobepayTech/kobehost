"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import type { Application } from "@/lib/types";

export default function DashboardPage() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch("/api/applications", { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed to load (${res.status})`);
        const data = (await res.json()) as { applications: Application[] };
        if (!cancelled) {
          setApps(data.applications);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void load();
    const interval = setInterval(load, 4000); // keep statuses fresh
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return (
    <div>
      <h1>Applications</h1>
      <p className="muted">
        Deploy a Git repository to Docker. Create an app, then hit Deploy.
      </p>

      {error && <div className="error-box">{error}</div>}

      {apps === null ? (
        <p className="muted" style={{ marginTop: 24 }}>
          Loading…
        </p>
      ) : apps.length === 0 ? (
        <div className="empty">
          <p>No applications yet.</p>
          <Link href="/applications/new" className="btn btn-primary">
            Create your first application
          </Link>
        </div>
      ) : (
        <div className="app-list" style={{ marginTop: 20 }}>
          {apps.map((app) => (
            <Link
              key={app.id}
              href={`/applications/${app.id}`}
              className="app-row"
            >
              <div>
                <div className="app-name">{app.name}</div>
                <div className="app-meta">
                  {app.gitUrl} · {app.branch} · port {app.hostPort ?? app.exposedPort}
                </div>
              </div>
              <StatusBadge status={app.status} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
