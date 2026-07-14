"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import type { Application, Deployment } from "@/lib/types";

export default function ApplicationDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const router = useRouter();
  const { id } = params;

  const [app, setApp] = useState<Application | null>(null);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [selectedDeployId, setSelectedDeployId] = useState<string | null>(null);
  const [activeDeploy, setActiveDeploy] = useState<Deployment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const logsRef = useRef<HTMLPreElement>(null);

  const loadApp = useCallback(async () => {
    const res = await fetch(`/api/applications/${id}`, { cache: "no-store" });
    if (res.status === 404) {
      router.push("/");
      return;
    }
    if (!res.ok) throw new Error(`Failed to load application (${res.status})`);
    const data = (await res.json()) as {
      application: Application;
      deployments: Deployment[];
    };
    setApp(data.application);
    setDeployments(data.deployments);
    // Auto-select the most recent deployment if none chosen yet.
    setSelectedDeployId((cur) => cur ?? data.deployments[0]?.id ?? null);
  }, [id, router]);

  // Poll application + deployment list.
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        await loadApp();
        if (!cancelled) setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void tick();
    const interval = setInterval(tick, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loadApp]);

  // Poll the selected deployment's logs (faster while it's running).
  useEffect(() => {
    if (!selectedDeployId) {
      setActiveDeploy(null);
      return;
    }
    let cancelled = false;
    let interval: ReturnType<typeof setInterval>;

    const tick = async () => {
      try {
        const res = await fetch(`/api/deployments/${selectedDeployId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { deployment: Deployment };
        if (cancelled) return;
        setActiveDeploy(data.deployment);
        if (data.deployment.status !== "running" && data.deployment.status !== "queued") {
          clearInterval(interval); // settled — stop fast polling
        }
      } catch {
        /* transient; next tick retries */
      }
    };

    void tick();
    interval = setInterval(tick, 1500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [selectedDeployId]);

  // Auto-scroll logs to bottom as they grow.
  useEffect(() => {
    if (logsRef.current) {
      logsRef.current.scrollTop = logsRef.current.scrollHeight;
    }
  }, [activeDeploy?.logs]);

  const deploy = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/applications/${id}/deploy`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Deploy failed (${res.status})`);
      setSelectedDeployId(data.deploymentId);
      await loadApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Delete "${app?.name}" and its container? This can't be undone.`))
      return;
    setBusy(true);
    try {
      const res = await fetch(`/api/applications/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  if (!app) {
    return <p className="muted">{error ?? "Loading…"}</p>;
  }

  const deploying = app.status === "deploying";

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
        }}
      >
        <div>
          <h1>{app.name}</h1>
          <p className="app-meta">
            {app.gitUrl} · {app.branch} · host port {app.hostPort ?? app.exposedPort}
          </p>
        </div>
        <StatusBadge status={app.status} />
      </div>

      {error && <div className="error-box" style={{ marginTop: 16 }}>{error}</div>}

      <div className="toolbar">
        <button
          className="btn btn-primary"
          onClick={deploy}
          disabled={busy || deploying}
        >
          {deploying ? "Deploying…" : "Deploy"}
        </button>
        <button className="btn btn-danger" onClick={remove} disabled={busy}>
          Delete
        </button>
      </div>

      <h2>Deployments</h2>
      {deployments.length === 0 ? (
        <p className="muted">No deployments yet. Hit Deploy to build and run it.</p>
      ) : (
        <div className="card">
          {deployments.map((d) => (
            <div
              key={d.id}
              className="deployment-item"
              onClick={() => setSelectedDeployId(d.id)}
              style={{
                opacity: d.id === selectedDeployId ? 1 : 0.7,
              }}
            >
              <div>
                <div style={{ fontFamily: "monospace", fontSize: 13 }}>
                  {d.commitSha ? d.commitSha.slice(0, 12) : "—"}
                </div>
                <div className="app-meta">
                  {new Date(d.createdAt).toLocaleString()}
                </div>
              </div>
              <StatusBadge status={d.status} />
            </div>
          ))}
        </div>
      )}

      {activeDeploy && (
        <>
          <h2>
            Logs{" "}
            <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>
              ({activeDeploy.status})
            </span>
          </h2>
          <pre className="logs" ref={logsRef}>
            {activeDeploy.logs || "Waiting for output…"}
          </pre>
        </>
      )}
    </div>
  );
}
