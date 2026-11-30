import type { DashboardData } from '../../App';

export function AdminDashboard({
  data,
  act: _act,
  busy: _busy,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
}) {
  return (
    <article className="panel">
      <div className="panelhead">
        <div>
          <h2>Dashboard Quản trị</h2>
          <p>
            Khung nền TV3 ({data.summary.total_slots} vị trí). Triển khai trên nhánh feature/tv3-admin-dashboard.
          </p>
        </div>
      </div>
    </article>
  );
}
