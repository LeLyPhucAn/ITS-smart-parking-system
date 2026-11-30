import { useMemo, useState } from 'react';
import {
  Activity,
  CarFront,
  CircleParking,
  Clock3,
  Search,
  Sparkles,
  Users,
  Wallet,
  Zap,
  Accessibility,
} from 'lucide-react';
import type { DashboardData, Reservation } from '../../App';
import { CameraSimulationPanel } from './CameraSimulation';

export function AdminDashboard({
  data,
  act,
  busy,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
}) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [slotForm, setSlotForm] = useState({ code: '', zone: 'A', kind: 'standard' });

  const rows = useMemo(
    () =>
      data.reservations.filter((r) =>
        [r.plate, r.customer_name, r.phone].some((x) =>
          x.toLowerCase().includes(search.toLowerCase())
        )
      ),
    [data.reservations, search]
  );

  const zones = Array.from(new Set(data.slots.map((s) => s.zone)));

  const addBatch = () => {
    const base = Date.now() + 3600000;
    const items = Array.from({ length: 10 }, (_, i) => ({
      customer_name: 'Khách mô phỏng ' + (i + 1),
      phone: '09100000' + String(i + 1).padStart(2, '0'),
      plate: '51F-' + String(9000 + i),
      vehicle_type: i === 4 ? 'accessible' : i % 3 === 0 ? 'ev' : 'car',
      start_at: new Date(base + i * 600000).toISOString(),
      end_at: new Date(base + 3 * 3600000).toISOString(),
    }));
    void act('/reservations/batch', items);
  };

  async function addSlot(e: React.FormEvent) {
    e.preventDefault();
    await act('/slots', slotForm);
    setSlotForm({ code: '', zone: 'A', kind: 'standard' });
  }

  const slotIcon = (kind: string, size = 16) => {
    if (kind === 'ev') return <Zap size={size} />;
    if (kind === 'accessible') return <Accessibility size={size} />;
    return <CarFront size={size} />;
  };

  return (
    <>
      {/* ── KPI Stats ──────────────────────────────────────────────────── */}
      <div className="stats">
        {(
          [
            ['Tổng vị trí', data.summary.total_slots, 'blue', <CircleParking />],
            ['Đang trống', data.summary.free_slots, 'green', <CarFront />],
            ['Đang có xe', data.summary.occupied_slots, 'orange', <Activity />],
            ['Chờ phân bổ', data.summary.pending_requests, 'purple', <Users />],
          ] as [string, number, string, React.ReactNode][]
        ).map(([label, value, tone, icon]) => (
          <article className="stat" key={label}>
            <i className={tone}>{icon}</i>
            <small>{label}</small>
            <strong>{value}</strong>
            <em>Toàn hệ thống</em>
          </article>
        ))}
      </div>

      {/* ── Capacity alerts ─────────────────────────────────────────────── */}
      {data.capacity.alerts.map((a, i) => (
        <div className={`alert ${a.level}`} key={i}>
          <b>{a.level === 'critical' ? 'Cảnh báo gần đầy' : 'Cảnh báo sức chứa'}</b> · {a.message}{' '}
          Công suất: {data.capacity.occupancy_percent}% · Dự kiến 2 giờ: {data.capacity.forecast_percent_2h}%
        </div>
      ))}

      {/* ── Camera Simulation Panel ─────────────────────────────────────── */}
      <CameraSimulationPanel data={data} act={act} busy={busy} />

      {/* ── Parking map + Active sessions ───────────────────────────────── */}
      <div className="columns">
        <article className="panel">
          <div className="panelhead">
            <div>
              <h2>Sơ đồ bãi xe</h2>
              <p>Trạng thái các vị trí theo khu</p>
            </div>
            <div className="legend">
              <span><i className="free" /> Trống</span>
              <span><i className="reserved" /> Đã đặt</span>
              <span><i className="occupied" /> Đang đỗ</span>
            </div>
          </div>
          {zones.map((zone) => (
            <div className="zone" key={zone}>
              <b>KHU {zone}</b>
              <div className="slots">
                {data.slots
                  .filter((s) => s.zone === zone)
                  .map((s) => (
                    <div
                      className={`slot ${s.status}`}
                      title={`${s.code} · ${s.kind}`}
                      key={s.id}
                    >
                      {s.kind === 'ev' && <span className="slot-kind-dot">EV</span>}
                      {s.kind === 'accessible' && <span className="slot-kind-dot">P</span>}
                      {slotIcon(s.kind)}
                      <small>{s.code}</small>
                    </div>
                  ))}
              </div>
            </div>
          ))}
          <div className="capacity-meter">
            <div>
              <span>Hiện tại / dự kiến 2 giờ</span>
              <b>
                {data.capacity.occupancy_percent}% / {data.capacity.forecast_percent_2h}%
              </b>
            </div>
            <i>
              <span style={{ width: data.capacity.occupancy_percent + '%' }} />
            </i>
          </div>
        </article>

        <article className="panel activity">
          <div className="panelhead">
            <div>
              <h2>Xe đang trong bãi</h2>
              <p>Xác nhận xe ra để giải phóng vị trí</p>
            </div>
            <Clock3 size={20} />
          </div>
          {data.sessions.filter((s) => !s.exit_at).length ? (
            data.sessions
              .filter((s) => !s.exit_at)
              .map((s) => (
                <div className="event" key={s.id}>
                  <span className="eventicon">
                    <CarFront size={16} />
                  </span>
                  <div>
                    <b>{s.plate}</b>
                    <small>
                      {s.slot_code} · Vào{' '}
                      {new Date(s.entry_at).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="smallbtn"
                    disabled={busy}
                    onClick={() => void act('/sessions/' + s.id + '/check-out')}
                  >
                    Xe ra
                  </button>
                </div>
              ))
          ) : (
            <div className="empty">Chưa có xe đang gửi.</div>
          )}
          <div className="revenue">
            <span>
              <Wallet size={15} /> Doanh thu hôm nay
            </span>
            <b>{data.summary.today_revenue.toLocaleString('vi-VN')} ₫</b>
          </div>
        </article>
      </div>

      {/* ── Reservation table ───────────────────────────────────────────── */}
      <article className="panel tablepanel">
        <div className="panelhead admin-table-head">
          <div>
            <h2>Yêu cầu đặt chỗ</h2>
            <p>Ưu tiên giờ đến, loại vị trí và tránh cấp trùng lịch</p>
          </div>
          <div className="headbuttons">
            <label className="admin-search">
              <Search size={15} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm biển số hoặc khách"
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setShowAdd((v) => !v)}
            >
              + Thêm vị trí
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={addBatch}
            >
              <Users size={15} /> Nạp 10 lượt demo
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy || !data.summary.pending_requests}
              onClick={() => void act('/allocations/run')}
            >
              <Sparkles size={16} /> Chạy xếp chỗ
            </button>
          </div>
        </div>

        {showAdd && (
          <form className="slot-add" onSubmit={addSlot}>
            <input
              required
              placeholder="Mã vị trí (A-25)"
              value={slotForm.code}
              onChange={(e) => setSlotForm({ ...slotForm, code: e.target.value })}
            />
            <input
              required
              maxLength={12}
              placeholder="Khu"
              value={slotForm.zone}
              onChange={(e) => setSlotForm({ ...slotForm, zone: e.target.value })}
            />
            <select
              value={slotForm.kind}
              onChange={(e) => setSlotForm({ ...slotForm, kind: e.target.value })}
            >
              <option value="standard">Tiêu chuẩn</option>
              <option value="ev">Sạc điện</option>
              <option value="accessible">Ưu tiên</option>
            </select>
            <button type="submit" className="primary" disabled={busy}>
              Lưu vị trí
            </button>
          </form>
        )}

        <ReservationRows rows={rows} act={act} busy={busy} />
      </article>
    </>
  );
}

function ReservationRows({
  rows,
  act,
  busy,
}: {
  rows: Reservation[];
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
}) {
  const names: Record<string, string> = {
    pending: 'Chờ xếp',
    assigned: 'Đã xếp',
    waitlisted: 'Danh sách chờ',
    checked_in: 'Đang trong bãi',
    expired: 'Hết hạn',
    completed: 'Hoàn tất',
    cancelled: 'Đã hủy',
  };

  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>KHÁCH HÀNG</th>
            <th>BIỂN SỐ</th>
            <th>THỜI GIAN</th>
            <th>VỊ TRÍ</th>
            <th>TRẠNG THÁI</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <b>{r.customer_name}</b>
                <small>{r.phone}</small>
              </td>
              <td>
                <span className="plate">{r.plate}</span>
              </td>
              <td>
                {new Date(r.start_at).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                <small>
                  đến{' '}
                  {new Date(r.end_at).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </small>
              </td>
              <td>{r.slot_code || '—'}</td>
              <td>
                <span className={`badge ${r.status}`}>{names[r.status] || r.status}</span>
                {r.status === 'assigned' && (
                  <span className="badge assigned-entry" style={{ fontSize: 10, marginLeft: 4 }}>Chưa vào</span>
                )}
                {r.status === 'checked_in' && (
                  <span className="badge in-parking" style={{ fontSize: 10, marginLeft: 4 }}>Đang trong bãi</span>
                )}
              </td>
              <td>
                {r.status === 'assigned' && (
                  <button
                    type="button"
                    className="smallbtn"
                    disabled={busy}
                    onClick={() => void act('/sessions/check-in/' + r.id)}
                  >
                    Nhận xe
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="empty">Không có yêu cầu phù hợp.</div>}
    </div>
  );
}
