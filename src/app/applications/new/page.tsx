"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function NewApplicationPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    gitUrl: "",
    branch: "main",
    dockerfilePath: "Dockerfile",
    exposedPort: "3000",
    hostPort: "",
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          gitUrl: form.gitUrl.trim(),
          branch: form.branch.trim() || "main",
          dockerfilePath: form.dockerfilePath.trim() || "Dockerfile",
          exposedPort: Number(form.exposedPort) || 3000,
          hostPort: form.hostPort.trim() ? Number(form.hostPort) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      router.push(`/applications/${data.application.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 620 }}>
      <h1>New Application</h1>
      <p className="muted">Point KobeHost at a Git repo containing a Dockerfile.</p>

      {error && <div className="error-box">{error}</div>}

      <form onSubmit={onSubmit} className="card" style={{ marginTop: 16 }}>
        <div className="field">
          <label>Name</label>
          <input
            type="text"
            value={form.name}
            onChange={set("name")}
            placeholder="my-app"
            required
          />
          <div className="hint">
            Lowercase letters, digits, dashes. Used for image &amp; container names.
          </div>
        </div>

        <div className="field">
          <label>Git repository URL</label>
          <input
            type="text"
            value={form.gitUrl}
            onChange={set("gitUrl")}
            placeholder="https://github.com/owner/repo.git"
            required
          />
        </div>

        <div className="row">
          <div className="field">
            <label>Branch</label>
            <input type="text" value={form.branch} onChange={set("branch")} />
          </div>
          <div className="field">
            <label>Dockerfile path</label>
            <input
              type="text"
              value={form.dockerfilePath}
              onChange={set("dockerfilePath")}
            />
          </div>
        </div>

        <div className="row">
          <div className="field">
            <label>Container port</label>
            <input
              type="number"
              value={form.exposedPort}
              onChange={set("exposedPort")}
            />
            <div className="hint">Port your app listens on inside the container.</div>
          </div>
          <div className="field">
            <label>Host port (optional)</label>
            <input
              type="number"
              value={form.hostPort}
              onChange={set("hostPort")}
              placeholder="defaults to container port"
            />
            <div className="hint">Public port on the host.</div>
          </div>
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Creating…" : "Create application"}
        </button>
      </form>
    </div>
  );
}
