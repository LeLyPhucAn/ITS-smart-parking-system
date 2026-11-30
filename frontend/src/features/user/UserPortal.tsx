import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  ArrowRight,
  Bike,
  CalendarCheck2,
  CalendarDays,
  CarFront,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleParking,
  Clock3,
  Info,
  MapPin,
  QrCode,
  ReceiptText,
  Search,
  ShieldCheck,
  Tag,
  Ticket,
  TicketX,
  Timer,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { DashboardData, DashboardSession, Reservation, Slot } from '../../App';
import type { SessionUser, UserPreferences } from '../../services/api';

const VEHICLE_OPTIONS = [
  { value: 'car', label: 'Ô tô', icon: CarFront },
  { value: 'motorbike', label: 'Xe máy', icon: Bike },
  { value: 'ev', label: 'Ô tô điện', icon: Zap },
  { value: 'accessible', label: 'Ưu tiên', icon: Accessibility },
] as const;

const STATUS_LABELS: Record<string, string> = {
  pending: 'Chờ xếp chỗ',
  assigned: 'Đã xếp chỗ',
  waitlisted: 'Danh sách chờ',
  checked_in: 'Đang gửi xe',
  expired: 'Hết hạn',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

const STATUS_STEP: Record<string, number> = {
  pending: 0,
  waitlisted: 0,
  assigned: 1,
  checked_in: 2,
  completed: 3,
};

const SLOT_KIND_LABELS: Record<string, string> = {
  standard: 'Tiêu chuẩn',
  ev: 'Trạm sạc EV',
  accessible: 'Ưu tiên tiếp cận',
};

const SLOT_STATUS_LABELS: Record<string, string> = {
  free: 'Đang trống',
  reserved: 'Đã đặt trước',
  occupied: 'Đang có xe',
};

export function UserPortal({
  data,
  act,
  busy,
  user,
  prefs,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
  user: SessionUser;
  prefs?: UserPreferences;
}) {
  const defaultHours = prefs?.defaultDurationHours || 3;
  const [plate, setPlate] = useState(prefs?.autoFillBooking !== false ? prefs?.defaultPlate || '' : '');
  const [vehicleType, setVehicleType] = useState<string>(
    prefs?.autoFillBooking !== false ? prefs?.defaultVehicleType || 'car' : 'car'
  );
  const [startAt, setStartAt] = useState(() => toLocalInput(new Date(Date.now() + 3600000)));
  const [endAt, setEndAt] = useState(() =>
    toLocalInput(new Date(Date.now() + (1 + defaultHours) * 3600000))
  );
  const [formError, setFormError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState(false);

  const [mapFilter, setMapFilter] = useState<'all' | 'free' | 'ev' | 'accessible'>('all');
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  const [plateSearch, setPlateSearch] = useState('');
  const [sortCol, setSortCol] = useState<'date' | 'status'>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<DashboardSession | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    timerRef.current = setInterval(() => setNowMs(Date.now()), 60000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const activePass = useMemo(() => {
    const priority = ['checked_in', 'assigned', 'pending', 'waitlisted'];
    for (const st of priority) {
      const found = data.reservations.find((r) => r.status === st);
      if (found) return found;
    }
    return null;
  }, [data.reservations]);

  const totalSpent = useMemo(
    () => data.sessions.reduce((sum, s) => sum + (s.exit_at ? s.amount : 0), 0),
    [data.sessions]
  );

  const completedCount = useMemo(
    () => data.reservations.filter((r) => r.status === 'completed').length,
    [data.reservations]
  );

  const activeCount = useMemo(
    () => data.reservations.filter((r) => ['pending', 'assigned', 'waitlisted', 'checked_in'].includes(r.status)).length,
    [data.reservations]
  );

  const feeBreakdown = useMemo(() => computeFeeBreakdown(startAt, endAt), [startAt, endAt]);
  const zones = useMemo(() => Array.from(new Set(data.slots.map((s) => s.zone))), [data.slots]);

  const filteredSlots = useMemo(() => {
    return data.slots.filter((s) => {
      if (mapFilter === 'free') return s.status === 'free';
      if (mapFilter === 'ev') return s.kind === 'ev';
      if (mapFilter === 'accessible') return s.kind === 'accessible';
      return true;
    });
  }, [data.slots, mapFilter]);

  const filteredReservations = useMemo(() => {
    let arr = data.reservations.filter((r) => {
      if (statusFilter === 'active' && !['pending', 'assigned', 'waitlisted', 'checked_in'].includes(r.status)) return false;
      if (statusFilter === 'completed' && r.status !== 'completed') return false;
      if (statusFilter === 'cancelled' && !['cancelled', 'expired'].includes(r.status)) return false;
      if (plateSearch.trim() && !r.plate.toLowerCase().includes(plateSearch.trim().toLowerCase())) return false;
      return true;
    });
    arr = [...arr].sort((a, b) => {
      let v = 0;
      if (sortCol === 'date') v = new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
      else {
        const order = ['checked_in', 'assigned', 'pending', 'waitlisted', 'completed', 'cancelled', 'expired'];
        v = order.indexOf(a.status) - order.indexOf(b.status);
      }
      return sortAsc ? v : -v;
    });
    return arr;
  }, [data.reservations, statusFilter, plateSearch, sortCol, sortAsc]);

  function toggleSort(col: 'date' | 'status') {
    if (sortCol === col) setSortAsc((v) => !v);
    else { setSortCol(col); setSortAsc(false); }
  }

  function applyDurationPreset(hours: number) {
    const start = new Date(startAt);
    if (Number.isNaN(start.getTime())) return;
    setEndAt(toLocalInput(new Date(start.getTime() + hours * 3600000)));
    setFormError('');
  }

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setBookingSuccess(false);
    const normalizedPlate = plate.toUpperCase().replace(/\s+/g, '');
    if (normalizedPlate.length < 5) {
      setFormError('Vui lòng nhập biển số xe hợp lệ (tối thiểu 5 ký tự).');
      return;
    }
    const startDate = new Date(startAt);
    const endDate = new Date(endAt);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      setFormError('Thời gian rời bãi phải sau thời gian vào bãi.');
      return;
    }
    await act('/reservations', {
      customer_name: user.name,
      phone: user.phone || '0900000000',
      plate: normalizedPlate,
      vehicle_type: vehicleType,
      start_at: startDate.toISOString(),
      end_at: endDate.toISOString(),
    });
    setPlate('');
    setBookingSuccess(true);
    setTimeout(() => setBookingSuccess(false), 4000);
  }

  const passEndMs = activePass ? new Date(activePass.end_at).getTime() : 0;
  const passMinLeft = activePass ? Math.max(0, Math.round((passEndMs - nowMs) / 60000)) : 0;
  const passStep = activePass ? (STATUS_STEP[activePass.status] ?? -1) : -1;

  return (
    <>
      {/* KPI Cards */}
      <div className="user-kpi-grid">
        <article className="stat">
          <i className="green"><CircleParking size={18} /></i>
          <small>Chỗ đang trống</small>
          <strong>{data.summary.free_slots}/{data.summary.total_slots}</strong>
          <em>Sẵn sàng tiếp nhận xe</em>
        </article>
        <article className="stat">
          <i className="blue"><Ticket size={18} /></i>
          <small>Lượt đang hoạt động</small>
          <strong>{activeCount}</strong>
          <em>Đang chờ xử lý hoặc gửi xe</em>
        </article>
        <article className="stat">
          <i className="purple"><CalendarDays size={18} /></i>
          <small>Lượt đặt hoàn tất</small>
          <strong>{completedCount}</strong>
          <em>Trên tổng {data.reservations.length} lượt</em>
        </article>
        <article className="stat">
          <i className="orange"><Wallet size={18} /></i>
          <small>Tổng chi phí đã thanh toán</small>
          <strong>{totalSpent.toLocaleString('vi-VN')} ₫</strong>
          <em>Tính theo giờ thực tế</em>
        </article>
      </div>

      {/* Active Pass */}
      {activePass && (
        <section className="active-pass" aria-label="Vé đỗ xe hiện tại">
          <div className="pass-left">
            <div className="pass-eyebrow">
              <CheckCircle2 size={14} />
              Vé đỗ xe đang hoạt động · {STATUS_LABELS[activePass.status] || activePass.status}
            </div>

            <div className="pass-steps">
              {(['Chờ xếp', 'Đã xếp chỗ', 'Đang gửi', 'Hoàn tất'] as const).map((label, idx) => (
                <div key={idx} className={`pass-step ${idx <= passStep ? 'done' : ''} ${idx === passStep ? 'current' : ''}`}>
                  <span className="step-dot" />
                  <span className="step-label">{label}</span>
                  {idx < 3 && <span className="step-line" />}
                </div>
              ))}
            </div>

            <div className="pass-main">
              <div className="pass-slot-box">
                <small>Vị trí</small>
                <strong>{activePass.slot_code || 'Chờ'}</strong>
              </div>
              <div className="pass-meta">
                <h3>
                  <span className="plate">{activePass.plate}</span>
                  <span>{VEHICLE_OPTIONS.find((v) => v.value === activePass.vehicle_type)?.label || 'Xe'}</span>
                </h3>
                <p>
                  <MapPin size={12} style={{ verticalAlign: 'middle' }} />{' '}
                  {new Date(activePass.start_at).toLocaleString('vi-VN', {
                    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                  })}
                  {' → '}
                  {new Date(activePass.end_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                </p>
                {passMinLeft > 0 && (
                  <p className="pass-countdown">
                    <Timer size={12} style={{ verticalAlign: 'middle' }} />{' '}
                    Còn {passMinLeft >= 60
                      ? `${Math.floor(passMinLeft / 60)} giờ ${passMinLeft % 60} phút`
                      : `${passMinLeft} phút`} trước khi hết vé
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="pass-qr-wrap">
            <div className="pass-actions">
              <span style={{ fontSize: 12, color: '#c4d8ff' }}>
                <QrCode size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Mã vé #{activePass.id}
              </span>
              {['pending', 'assigned', 'waitlisted'].includes(activePass.status) && (
                <button
                  type="button"
                  className="pass-btn"
                  disabled={busy}
                  onClick={() => void act('/reservations/' + activePass.id + '/cancel')}
                >
                  <TicketX size={14} /> Hủy lượt này
                </button>
              )}
            </div>
            <div className="pass-qr" title="Mã QR check-in">
              <MockQrCode seed={activePass.id + activePass.plate} />
            </div>
          </div>
        </section>
      )}

      <div className="userlayout">
        {/* Booking Form */}
        <article className="panel booking" id="user-booking">
          <div className="panelhead">
            <div>
              <h2>Đăng ký lượt đỗ</h2>
              <p>Chọn loại xe và khung giờ dự kiến để hệ thống xếp chỗ tối ưu</p>
            </div>
            <ShieldCheck size={20} color="#169c6c" />
          </div>

          <div className="user-account-chip">
            <span>Tài khoản đặt chỗ: <b>{user.name}</b></span>
            <span>{user.phone || user.email}</span>
          </div>

          <form onSubmit={submitBooking}>
            {prefs && prefs.vehicles.length > 0 && (
              <div className="booking-section">
                <div className="booking-section-label"><Tag size={12} /> Chọn từ Garage</div>
                <div className="duration-presets" style={{ marginTop: 6 }}>
                  {prefs.vehicles.map((v) => (
                    <button
                      type="button"
                      key={v.id}
                      className={`preset-pill ${plate === v.plate ? 'active' : ''}`}
                      onClick={() => { setPlate(v.plate); setVehicleType(v.vehicleType); setFormError(''); }}
                    >
                      {v.plate} · {v.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="booking-section">
              <div className="booking-section-label"><CarFront size={12} /> Loại phương tiện</div>
              <div className="vehicle-grid" role="group" aria-label="Loại phương tiện">
                {VEHICLE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      type="button"
                      key={opt.value}
                      className={`vehicle-card ${vehicleType === opt.value ? 'active' : ''}`}
                      onClick={() => setVehicleType(opt.value)}
                    >
                      <Icon size={18} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="booking-section">
              <div className="booking-section-label"><Tag size={12} /> Biển số xe</div>
              <input
                required
                placeholder="Ví dụ: 51F-12345"
                value={plate}
                style={{ marginTop: 6 }}
                onChange={(e) => { setPlate(e.target.value.toUpperCase()); setFormError(''); }}
              />
            </div>

            <div className="booking-section">
              <div className="booking-section-label"><CalendarCheck2 size={12} /> Khung giờ đặt chỗ</div>
              <div className="time-row" style={{ marginTop: 6 }}>
                <label>
                  Thời gian vào
                  <input
                    type="datetime-local"
                    required
                    value={startAt}
                    onChange={(e) => { setStartAt(e.target.value); setFormError(''); }}
                  />
                </label>
                <label>
                  Dự kiến rời bãi
                  <input
                    type="datetime-local"
                    required
                    value={endAt}
                    onChange={(e) => { setEndAt(e.target.value); setFormError(''); }}
                  />
                </label>
              </div>
              <div className="duration-presets" style={{ marginTop: 8 }}>
                <span>Chọn nhanh:</span>
                {[1, 2, 4, 8].map((h) => (
                  <button type="button" key={h} className="preset-pill" onClick={() => applyDurationPreset(h)}>
                    +{h} giờ
                  </button>
                ))}
              </div>
            </div>

            {feeBreakdown && (
              <div className="fee-breakdown-card">
                <div className="fee-breakdown-header">
                  <span><b>Dự tính phí đỗ xe</b></span>
                  <strong className="fee-total">{feeBreakdown.total.toLocaleString('vi-VN')} ₫</strong>
                </div>
                <table className="fee-table">
                  <thead>
                    <tr>
                      <th>Khung giờ</th>
                      <th>Số giờ</th>
                      <th>Đơn giá</th>
                      <th>Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feeBreakdown.dayHours > 0 && (
                      <tr>
                        <td><span className="rate-badge day">Ban ngày</span> 06:00–18:00</td>
                        <td>{feeBreakdown.dayHours} giờ</td>
                        <td>3.000 ₫</td>
                        <td><b>{(feeBreakdown.dayHours * 3000).toLocaleString('vi-VN')} ₫</b></td>
                      </tr>
                    )}
                    {feeBreakdown.nightHours > 0 && (
                      <tr>
                        <td><span className="rate-badge night">Ban đêm</span> 18:00–06:00</td>
                        <td>{feeBreakdown.nightHours} giờ</td>
                        <td>5.000 ₫</td>
                        <td><b>{(feeBreakdown.nightHours * 5000).toLocaleString('vi-VN')} ₫</b></td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <div className="fee-duration-note">
                  <Clock3 size={12} /> Tổng thời gian: {feeBreakdown.totalHours} giờ
                  {feeBreakdown.totalHours === 1 ? ' (tính phí tối thiểu 1 giờ)' : ''}
                </div>
              </div>
            )}

            {formError && <div className="form-error">{formError}</div>}
            {bookingSuccess && (
              <div className="form-success">
                <CheckCircle2 size={14} /> Yêu cầu đặt chỗ đã được ghi nhận! Hệ thống sẽ xếp chỗ cho bạn.
              </div>
            )}

            <button className="primary wide" disabled={busy}>
              {busy ? 'Đang gửi yêu cầu…' : 'Gửi yêu cầu đặt chỗ'} <ArrowRight size={16} />
            </button>
          </form>

          <small className="hint">
            Yêu cầu sẽ tự động gắn với tài khoản đang đăng nhập và được thuật toán ITS phân bổ vị trí phù hợp.
          </small>
        </article>

        {/* Parking Map */}
        <article className="panel" id="user-map">
          <div className="panelhead">
            <div>
              <h2>Bản đồ tình trạng bãi xe</h2>
              <p>{data.summary.free_slots} vị trí trống trên tổng {data.summary.total_slots} ô</p>
            </div>
            <span className="capacity-pill">{data.capacity.occupancy_percent}% đang sử dụng</span>
          </div>

          {data.capacity.alerts.map((a, i) => (
            <div className={`alert ${a.level}`} key={i} style={{ marginTop: 12, marginBottom: 0 }}>
              <b>{a.level === 'critical' ? 'Bãi xe sắp đầy' : 'Thông báo sức chứa'}:</b> {a.message}
            </div>
          ))}

          <div className="map-toolbar">
            <div className="filter-tabs">
              <button type="button" className={`filter-tab ${mapFilter === 'all' ? 'active' : ''}`} onClick={() => setMapFilter('all')}>
                Tất cả ({data.slots.length})
              </button>
              <button type="button" className={`filter-tab ${mapFilter === 'free' ? 'active' : ''}`} onClick={() => setMapFilter('free')}>
                Chỗ trống ({data.summary.free_slots})
              </button>
              <button type="button" className={`filter-tab ${mapFilter === 'ev' ? 'active' : ''}`} onClick={() => setMapFilter('ev')}>
                <Zap size={12} /> Sạc EV
              </button>
              <button type="button" className={`filter-tab ${mapFilter === 'accessible' ? 'active' : ''}`} onClick={() => setMapFilter('accessible')}>
                <Accessibility size={12} /> Ưu tiên
              </button>
            </div>
            <div className="legend">
              <span><i className="free" /> Trống</span>
              <span><i className="reserved" /> Đã đặt</span>
              <span><i className="occupied" /> Đang đỗ</span>
            </div>
          </div>

          {zones.map((zone) => {
            const allZoneSlots = data.slots.filter((s) => s.zone === zone);
            const zoneSlots = filteredSlots.filter((s) => s.zone === zone);
            if (!zoneSlots.length) return null;
            const zoneOcc = allZoneSlots.filter((s) => s.status === 'occupied' || s.status === 'reserved').length;
            const zonePct = Math.round((zoneOcc / allZoneSlots.length) * 100);
            const mySlotInZone = activePass?.slot_code?.startsWith(zone + '-') ? activePass.slot_code : null;
            return (
              <div className="zone" key={zone}>
                <div className="zone-header">
                  <b>KHU {zone}</b>
                  <div className="zone-mini-bar">
                    <div className="zone-bar-fill" style={{ width: `${zonePct}%` }} />
                  </div>
                  <small style={{ color: '#8494ac', whiteSpace: 'nowrap' }}>
                    {allZoneSlots.length - zoneOcc}/{allZoneSlots.length} trống
                  </small>
                </div>
                <div className="slots usermap">
                  {zoneSlots.map((s) => (
                    <button
                      type="button"
                      className={`slot ${s.status} ${mySlotInZone === s.code ? 'my-slot' : ''}`}
                      key={s.id}
                      onClick={() => setSelectedSlot(s)}
                      title={`${s.code} · ${SLOT_KIND_LABELS[s.kind] || s.kind} · ${SLOT_STATUS_LABELS[s.status] || s.status}`}
                    >
                      {s.kind === 'ev' && <span className="slot-kind-dot">EV</span>}
                      {s.kind === 'accessible' && <span className="slot-kind-dot">P</span>}
                      {mySlotInZone === s.code && <span className="slot-kind-dot my">★</span>}
                      {s.kind === 'ev' ? <Zap size={14} /> : s.kind === 'accessible' ? <Accessibility size={14} /> : <CarFront size={14} />}
                      <small>{s.code}</small>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {!filteredSlots.length && <div className="empty">Không có vị trí nào khớp bộ lọc đang chọn.</div>}

          {selectedSlot && (
            <div className="slot-selected-info">
              <Info size={13} style={{ flexShrink: 0 }} />
              <span>
                Ô <b>{selectedSlot.code}</b> (Khu {selectedSlot.zone}) · {SLOT_KIND_LABELS[selectedSlot.kind] || selectedSlot.kind}
              </span>
              <span className={`badge ${selectedSlot.status === 'free' ? 'checked_in' : selectedSlot.status === 'reserved' ? 'pending' : 'cancelled'}`}>
                {SLOT_STATUS_LABELS[selectedSlot.status] || selectedSlot.status}
              </span>
              <button type="button" className="text-link" onClick={() => setSelectedSlot(null)} style={{ marginLeft: 'auto' }}>
                <X size={13} />
              </button>
            </div>
          )}

          <div className="capacity-meter">
            <div>
              <span>Công suất hiện tại / Dự báo 2 giờ tới</span>
              <b>{data.capacity.occupancy_percent}% / {data.capacity.forecast_percent_2h}%</b>
            </div>
            <i><span style={{ width: `${Math.min(100, data.capacity.occupancy_percent)}%` }} /></i>
          </div>
        </article>

        {/* History */}
        <div className="history-grid" id="user-history">
          <article className="panel tablepanel">
            <div className="panelhead">
              <div>
                <h2>Lịch sử đặt chỗ của tôi</h2>
                <p>Theo dõi trạng thái xử lý và hủy lượt trước khi check-in</p>
              </div>
              <label className="admin-search">
                <Search size={14} />
                <input
                  value={plateSearch}
                  onChange={(e) => setPlateSearch(e.target.value)}
                  placeholder="Tìm biển số..."
                />
              </label>
            </div>

            <div className="filter-tabs" style={{ padding: '0 20px 12px' }}>
              {(['all', 'active', 'completed', 'cancelled'] as const).map((key) => (
                <button
                  type="button"
                  key={key}
                  className={`filter-tab ${statusFilter === key ? 'active' : ''}`}
                  onClick={() => setStatusFilter(key)}
                >
                  {{ all: 'Tất cả', active: 'Đang xử lý', completed: 'Hoàn tất', cancelled: 'Đã hủy / Hết hạn' }[key]}
                </button>
              ))}
            </div>

            <ReservationRows
              rows={filteredReservations}
              act={act}
              busy={busy}
              sortCol={sortCol}
              sortAsc={sortAsc}
              toggleSort={toggleSort}
              expandedRow={expandedRow}
              setExpandedRow={setExpandedRow}
            />
          </article>

          <article className="panel">
            <div className="panelhead" style={{ marginBottom: 10 }}>
              <div>
                <h2>Lịch sử vào/ra &amp; Hóa đơn</h2>
                <p>Chọn một lượt để xem biên nhận thanh toán</p>
              </div>
              <Clock3 size={18} color="#8494ac" />
            </div>
            {data.sessions.length ? (
              data.sessions.map((s) => (
                <div className="history-row" key={s.id}>
                  <span className={`history-icon ${s.exit_at ? '' : 'active'}`}>
                    <CarFront size={17} />
                  </span>
                  <div>
                    <b>{s.plate} · Ô {s.slot_code}</b>
                    <small>
                      Vào {new Date(s.entry_at).toLocaleString('vi-VN', {
                        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                      })}
                      {s.exit_at
                        ? ' · Ra ' + new Date(s.exit_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                        : ' · Đang gửi trong bãi'}
                    </small>
                  </div>
                  <div className="history-amount">
                    <strong>{s.exit_at ? `${s.amount.toLocaleString('vi-VN')} ₫` : 'Đang tính'}</strong>
                    <button
                      type="button"
                      className="text-link"
                      style={{ fontSize: 11 }}
                      onClick={() => setReceipt(s)}
                    >
                      <ReceiptText size={12} /> Biên nhận
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty">Chưa có lượt xe vào/ra nào.</div>
            )}
          </article>
        </div>
      </div>

      {receipt && (
        <div className="modal-backdrop" onClick={() => setReceipt(null)}>
          <div className="receipt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="receipt-head">
              <div>
                <h3>Biên nhận đỗ xe điện tử</h3>
                <small style={{ color: '#8494ac' }}>Mã phiên #{receipt.id} · Parkwise ITS</small>
              </div>
              <button type="button" className="message-close" onClick={() => setReceipt(null)} aria-label="Đóng">
                <X size={18} />
              </button>
            </div>
            <div className="receipt-rows">
              <div><span>Khách hàng</span><b>{user.name}</b></div>
              <div><span>Biển số xe</span><b>{receipt.plate}</b></div>
              <div><span>Vị trí đỗ</span><b>{receipt.slot_code}</b></div>
              <div><span>Giờ vào bãi</span><b>{new Date(receipt.entry_at).toLocaleString('vi-VN')}</b></div>
              <div><span>Giờ rời bãi</span><b>{receipt.exit_at ? new Date(receipt.exit_at).toLocaleString('vi-VN') : 'Chưa rời bãi'}</b></div>
              <div><span>Trạng thái</span><b>{receipt.exit_at ? 'Đã thanh toán' : 'Chờ thanh toán khi checkout'}</b></div>
            </div>
            <div className="receipt-total">
              <span>Tổng cộng</span>
              <strong>{receipt.exit_at ? `${receipt.amount.toLocaleString('vi-VN')} ₫` : '—'}</strong>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ReservationRows({
  rows,
  act,
  busy,
  sortCol,
  sortAsc,
  toggleSort,
  expandedRow,
  setExpandedRow,
}: {
  rows: Reservation[];
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
  sortCol: 'date' | 'status';
  sortAsc: boolean;
  toggleSort: (col: 'date' | 'status') => void;
  expandedRow: number | null;
  setExpandedRow: (id: number | null) => void;
}) {
  const SortIcon = ({ col }: { col: 'date' | 'status' }) =>
    sortCol === col ? (sortAsc ? <ChevronUp size={12} /> : <ChevronDown size={12} />) : null;

  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>BIỂN SỐ</th>
            <th className="sortable-th" onClick={() => toggleSort('date')} style={{ cursor: 'pointer', userSelect: 'none' }}>
              KHUNG GIỜ <SortIcon col="date" />
            </th>
            <th>VỊ TRÍ</th>
            <th className="sortable-th" onClick={() => toggleSort('status')} style={{ cursor: 'pointer', userSelect: 'none' }}>
              TRẠNG THÁI <SortIcon col="status" />
            </th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <>
              <tr
                key={r.id}
                className={expandedRow === r.id ? 'expanded-row' : ''}
                onClick={() => setExpandedRow(expandedRow === r.id ? null : r.id)}
                style={{ cursor: 'pointer' }}
              >
                <td><span className="plate">{r.plate}</span></td>
                <td>
                  {new Date(r.start_at).toLocaleString('vi-VN', {
                    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                  })}
                  <small>đến {new Date(r.end_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</small>
                </td>
                <td><b>{r.slot_code || '—'}</b></td>
                <td><span className={`badge ${r.status}`}>{STATUS_LABELS[r.status] || r.status}</span></td>
                <td onClick={(e) => e.stopPropagation()}>
                  {['pending', 'assigned', 'waitlisted'].includes(r.status) && (
                    <button
                      type="button"
                      className="smallbtn danger"
                      disabled={busy}
                      onClick={() => void act('/reservations/' + r.id + '/cancel')}
                    >
                      <TicketX size={13} /> Hủy
                    </button>
                  )}
                </td>
              </tr>
              {expandedRow === r.id && (
                <tr key={`${r.id}-detail`} className="detail-row">
                  <td colSpan={5}>
                    <div className="detail-row-content">
                      <div><span>Mã đặt chỗ</span><b>#{r.id}</b></div>
                      <div><span>Loại xe</span><b>{r.vehicle_type}</b></div>
                      <div><span>Giờ bắt đầu</span><b>{new Date(r.start_at).toLocaleString('vi-VN')}</b></div>
                      <div><span>Giờ kết thúc</span><b>{new Date(r.end_at).toLocaleString('vi-VN')}</b></div>
                    </div>
                  </td>
                </tr>
              )}
            </>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="empty">Không có yêu cầu đặt chỗ nào phù hợp.</div>}
    </div>
  );
}

function MockQrCode({ seed }: { seed: string }) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const corner = (x < 2 && y < 2) || (x > 4 && y < 2) || (x < 2 && y > 4);
      const bit = ((hash >> ((x + y * 3) % 24)) & 1) === 1;
      if (corner || bit) cells.push({ x, y });
    }
  }
  return (
    <svg width="64" height="64" viewBox="0 0 7 7" aria-hidden="true">
      {cells.map((c, idx) => (
        <rect key={idx} x={c.x} y={c.y} width="0.86" height="0.86" rx="0.14" fill="#152238" />
      ))}
    </svg>
  );
}

interface FeeBreakdown {
  dayHours: number;
  nightHours: number;
  totalHours: number;
  total: number;
}

function computeFeeBreakdown(startStr: string, endStr: string): FeeBreakdown | null {
  const start = new Date(startStr);
  const end = new Date(endStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  const durationSeconds = (end.getTime() - start.getTime()) / 1000;
  const billableHours = Math.max(1, Math.floor((durationSeconds + 3599) / 3600));
  let dayHours = 0;
  let nightHours = 0;
  let total = 0;
  let cursor = start.getTime();
  for (let i = 0; i < billableHours; i++) {
    const hour = new Date(cursor).getHours();
    if (hour >= 6 && hour < 18) { dayHours++; total += 3000; }
    else { nightHours++; total += 5000; }
    cursor += 3600000;
  }
  return { dayHours, nightHours, totalHours: billableHours, total };
}

function toLocalInput(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
