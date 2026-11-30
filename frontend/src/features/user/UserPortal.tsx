import type { DashboardData } from '../../App';
import type { SessionUser } from '../../services/api';

export function UserPortal({
  data,
  act: _act,
  busy: _busy,
  user,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
  user: SessionUser;
}) {
  return (
    <article className="panel">
      <div className="panelhead">
        <div>
          <h2>Cổng người dùng — {user.name}</h2>
          <p>
            Khung nền TV2 ({data.summary.free_slots}/{data.summary.total_slots} vị trí trống). Triển khai trên nhánh
            feature/tv2-user-portal.
          </p>
        </div>
      </div>
    </article>
  );
}
