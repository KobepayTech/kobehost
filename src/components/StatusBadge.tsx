import type { ApplicationStatus, DeploymentStatus } from "@/lib/types";

const LABELS: Record<string, string> = {
  not_deployed: "Not deployed",
  deploying: "Deploying",
  running: "Running",
  stopped: "Stopped",
  error: "Error",
  queued: "Queued",
  success: "Success",
  failed: "Failed",
};

export function StatusBadge({
  status,
}: {
  status: ApplicationStatus | DeploymentStatus;
}) {
  return (
    <span className={`badge status-${status}`}>
      <span className="dot" />
      {LABELS[status] ?? status}
    </span>
  );
}
