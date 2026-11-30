import { useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowLeft,
  Bike,
  CarFront,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  ReceiptText,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  User,
  Wallet,
  Zap,
} from 'lucide-react';
import type { DashboardData } from '../App';
import {
  changePassword,
  loadUserPreferences,
  saveUserPreferences,
  updateProfile,
  type SavedVehicle,
  type SessionUser,
  type UserPreferences,
} from '../services/api';

type SettingsTab = 'profile' | 'vehicles' | 'parking' | 'security';

const VEHICLE_OPTIONS: {
  value: SavedVehicle['vehicleType'];
  label: string;
  icon: typeof CarFront;
}[] = [
  { value: 'car', label: 'Ô tô', icon: CarFront },
  { value: 'motorbike', label: 'Xe máy', icon: Bike },
  { value: 'ev', label: 'Ô tô điện', icon: Zap },
  { value: 'accessible', label: 'Ưu tiên', icon: Accessibility },
];

const PAYMENT_OPTIONS: { value: UserPreferences['paymentMethod']; label: string; desc: string }[] = [
  { value: 'ewallet', label: 'Ví điện tử (MoMo / VNPay)', desc: 'Đối soát nhanh qua mã QR khi rời bãi' },
  { value: 'card', label: 'Thẻ ngân hàng / Visa', desc: 'Thanh toán tự động theo phiên đỗ xe' },
  { value: 'cash', label: 'Tiền mặt tại cổng ra', desc: 'Thanh toán trực tiếp với nhân viên trạm' },
];

export function ProfileSettings({
  user,
  data,
  onUserUpdated,
  onPreferencesUpdated,
  onBack,
}: {
  user: SessionUser;
  data: DashboardData | null;
  onUserUpdated: (user: SessionUser) => void;
  onPreferencesUpdated: (prefs: UserPreferences) => void;
  onBack: () => void;
}) {
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<SettingsTab>('profile');

  // Profile form
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [profileMsg, setProfileMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Preferences & Garage
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadUserPreferences(user.id));
  const [newPlate, setNewPlate] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newVehicleType, setNewVehicleType] = useState<SavedVehicle['vehicleType']>('car');
  const [prefsMsg, setPrefsMsg] = useState<{ text: string; isError: boolean } | null>(null);

  // Security / Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [savingPass, setSavingPass] = useState(false);

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  // Stats from DashboardData
  const stats = useMemo(() => {
    const reservations = data?.reservations || [];
    const sessions = data?.sessions || [];
    const completed = reservations.filter((r) => r.status === 'completed').length;
    const totalSpent = sessions.reduce((sum, s) => sum + (s.exit_at ? s.amount : 0), 0);
    return {
      totalReservations: reservations.length,
      completed,
      totalSpent,
      vehicleCount: prefs.vehicles.length,
    };
  }, [data, prefs.vehicles.length]);

  // Recent plates from reservations not yet in garage
  const suggestedPlates = useMemo(() => {
    if (!data?.reservations) return [];
    const savedSet = new Set(prefs.vehicles.map((v) => v.plate));
    const map = new Map<string, SavedVehicle['vehicleType']>();
    for (const r of data.reservations) {
      if (!savedSet.has(r.plate) && !map.has(r.plate)) {
        const vType = (['car', 'motorbike', 'ev', 'accessible'].includes(r.vehicle_type)
          ? r.vehicle_type
          : 'car') as SavedVehicle['vehicleType'];
        map.set(r.plate, vType);
      }
    }
    return Array.from(map.entries()).slice(0, 4);
  }, [data, prefs.vehicles]);

  const zones = useMemo(
    () => Array.from(new Set((data?.slots || []).map((s) => s.zone))),
    [data]
  );

  function persistPrefs(next: UserPreferences, message?: string) {
    const defaultCar = next.vehicles.find((v) => v.isDefault) || next.vehicles[0];
    const synced: UserPreferences = {
      ...next,
      defaultPlate: defaultCar ? defaultCar.plate : next.defaultPlate,
      defaultVehicleType: defaultCar ? defaultCar.vehicleType : next.defaultVehicleType,
    };
    setPrefs(synced);
    saveUserPreferences(user.id, synced);
    onPreferencesUpdated(synced);
    if (message) {
      setPrefsMsg({ text: message, isError: false });
      setTimeout(() => setPrefsMsg(null), 3500);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    if (name.trim().length < 2) {
      setProfileMsg({ text: 'Họ và tên cần ít nhất 2 ký tự.', isError: true });
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateProfile({ name: name.trim(), phone: phone.trim() });
      onUserUpdated(updated);
      setProfileMsg({ text: 'Đã cập nhật thông tin hồ sơ thành công.', isError: false });
    } catch (err) {
      setProfileMsg({
        text: err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ.',
        isError: true,
      });
    } finally {
      setSavingProfile(false);
    }
  }

  function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    setPrefsMsg(null);
    const plate = newPlate.toUpperCase().replace(/\s+/g, '');
    if (plate.length < 5) {
      setPrefsMsg({ text: 'Biển số xe cần ít nhất 5 ký tự.', isError: true });
      return;
    }
    if (prefs.vehicles.some((v) => v.plate === plate)) {
      setPrefsMsg({ text: `Biển số ${plate} đã có trong danh sách xe của bạn.`, isError: true });
      return;
    }
    const item: SavedVehicle = {
      id: String(Date.now()),
      plate,
      vehicleType: newVehicleType,
      label: newLabel.trim() || 'Xe cá nhân',
      isDefault: prefs.vehicles.length === 0,
    };
    persistPrefs({ ...prefs, vehicles: [...prefs.vehicles, item] }, `Đã thêm xe ${plate} vào Garage.`);
    setNewPlate('');
    setNewLabel('');
  }

  function quickAddPlate(plate: string, vehicleType: SavedVehicle['vehicleType']) {
    const item: SavedVehicle = {
      id: String(Date.now()) + plate,
      plate,
      vehicleType,
      label: 'Từ lịch sử đặt chỗ',
      isDefault: prefs.vehicles.length === 0,
    };
    persistPrefs({ ...prefs, vehicles: [...prefs.vehicles, item] }, `Đã lưu biển số ${plate}.`);
  }

  function setDefaultVehicle(id: string) {
    const vehicles = prefs.vehicles.map((v) => ({ ...v, isDefault: v.id === id }));
    persistPrefs({ ...prefs, vehicles }, 'Đã đặt phương tiện mặc định khi đặt chỗ.');
  }

  function removeVehicle(id: string) {
    const remaining = prefs.vehicles.filter((v) => v.id !== id);
    if (remaining.length > 0 && !remaining.some((v) => v.isDefault)) {
      remaining[0].isDefault = true;
    }
    persistPrefs({ ...prefs, vehicles: remaining }, 'Đã xóa phương tiện khỏi Garage.');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPassMsg(null);
    if (newPassword.length < 6) {
      setPassMsg({ text: 'Mật khẩu mới phải có ít nhất 6 ký tự.', isError: true });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassMsg({ text: 'Mật khẩu xác nhận không khớp.', isError: true });
      return;
    }
    setSavingPass(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassMsg({ text: res.message, isError: false });
    } catch (err) {
      setPassMsg({
        text: err instanceof Error ? err.message : 'Không thể đổi mật khẩu.',
        isError: true,
      });
    } finally {
      setSavingPass(false);
    }
  }

  const tabs: { id: SettingsTab; label: string; icon: typeof User; hideForAdmin?: boolean }[] = [
    { id: 'profile', label: 'Hồ sơ & Tổng quan', icon: User },
    { id: 'vehicles', label: 'Garage xe của tôi', icon: CarFront, hideForAdmin: true },
    { id: 'parking', label: 'Đặt chỗ & Thanh toán', icon: Wallet, hideForAdmin: true },
    { id: 'security', label: 'Bảo mật & Tùy chọn', icon: ShieldCheck },
  ];

  return (
    <div className="settings-shell">
      {/* Banner */}
      <section className="profile-banner panel">
        <div className="profile-banner-left">
          <div className="profile-avatar-lg">{initials || 'U'}</div>
          <div>
            <div className="profile-title-row">
              <h2>{user.name}</h2>
              <span className={`badge ${isAdmin ? 'assigned' : 'checked_in'}`}>
                {isAdmin ? <ShieldCheck size={12} /> : <CheckCircle2 size={12} />}
                {isAdmin ? 'Quản trị viên' : 'Khách hàng'}
              </span>
            </div>
            <p className="profile-sub">
              {user.email} {user.phone ? `· ${user.phone}` : ''} · ID #{user.id}
            </p>
          </div>
        </div>
        <button type="button" className="secondary" onClick={onBack}>
          <ArrowLeft size={15} /> Quay lại {isAdmin ? 'Điều hành' : 'Đặt chỗ'}
        </button>
      </section>

      {/* 2-Column Settings Workspace */}
      <div className="settings-workspace">
        <aside className="panel settings-nav-panel">
          <div className="settings-nav-title">DANH MỤC CÀI ĐẶT</div>
          <div className="settings-nav-list">
            {tabs
              .filter((t) => !(isAdmin && t.hideForAdmin))
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={`settings-nav-btn ${tab === item.id ? 'active' : ''}`}
                    onClick={() => setTab(item.id)}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </aside>

        <div className="settings-content">
          {/* TAB 1: PROFILE */}
          {tab === 'profile' && (
            <div className="settings-stack">
              {!isAdmin && (
                <div className="profile-mini-stats">
                  <div className="panel mini-stat">
                    <small>Tổng lượt đặt chỗ</small>
                    <strong>{stats.totalReservations}</strong>
                  </div>
                  <div className="panel mini-stat">
                    <small>Lượt đã hoàn tất</small>
                    <strong>{stats.completed}</strong>
                  </div>
                  <div className="panel mini-stat">
                    <small>Phương tiện đã lưu</small>
                    <strong>{stats.vehicleCount}</strong>
                  </div>
                  <div className="panel mini-stat">
                    <small>Tổng đã thanh toán</small>
                    <strong>{stats.totalSpent.toLocaleString('vi-VN')} ₫</strong>
                  </div>
                </div>
              )}

              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Thông tin cá nhân</h2>
                    <p>Thông tin này được dùng tự động khi bạn tạo yêu cầu đặt chỗ đỗ xe</p>
                  </div>
                  <User size={18} color="#8494ac" />
                </div>

                {profileMsg && (
                  <div
                    className={`message ${profileMsg.isError ? 'is-error' : ''}`}
                    style={{ marginTop: 14, marginBottom: 0 }}
                  >
                    {profileMsg.text}
                  </div>
                )}

                <form className="settings-form" onSubmit={handleSaveProfile}>
                  <div className="auth-form-row">
                    <div className="input-group">
                      <label htmlFor="prof-name">Họ và tên</label>
                      <div className="input-icon-wrap">
                        <User size={16} className="input-leading" />
                        <input
                          id="prof-name"
                          required
                          minLength={2}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="input-group">
                      <label htmlFor="prof-phone">Số điện thoại liên hệ</label>
                      <div className="input-icon-wrap">
                        <Phone size={16} className="input-leading" />
                        <input
                          id="prof-phone"
                          placeholder="0901234567"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="input-group">
                    <div className="label-row">
                      <label htmlFor="prof-email">Email tài khoản</label>
                      <span className="verified-tag">
                        <CheckCircle2 size={12} /> Đã xác thực
                      </span>
                    </div>
                    <div className="input-icon-wrap">
                      <Mail size={16} className="input-leading" />
                      <input id="prof-email" value={user.email} disabled className="input-readonly" />
                    </div>
                  </div>

                  <div>
                    <button type="submit" className="primary" disabled={savingProfile}>
                      <Save size={15} /> {savingProfile ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </button>
                  </div>
                </form>
              </article>
            </div>
          )}

          {/* TAB 2: GARAGE VEHICLES */}
          {tab === 'vehicles' && !isAdmin && (
            <div className="settings-stack">
              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Garage xe cá nhân</h2>
                    <p>Lưu nhiều biển số xe để chọn nhanh khi đặt chỗ, không cần gõ lại mỗi lần</p>
                  </div>
                  <CarFront size={18} color="#8494ac" />
                </div>

                {prefsMsg && (
                  <div
                    className={`message ${prefsMsg.isError ? 'is-error' : ''}`}
                    style={{ marginTop: 14, marginBottom: 0 }}
                  >
                    {prefsMsg.text}
                  </div>
                )}

                <form className="settings-form" onSubmit={handleAddVehicle}>
                  <div className="auth-form-row">
                    <div className="input-group">
                      <label htmlFor="veh-plate">Biển số xe</label>
                      <div className="input-icon-wrap">
                        <CarFront size={16} className="input-leading" />
                        <input
                          id="veh-plate"
                          required
                          placeholder="Ví dụ: 51F-12345"
                          value={newPlate}
                          onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
                        />
                      </div>
                    </div>

                    <div className="input-group">
                      <label htmlFor="veh-label">Tên gợi nhớ</label>
                      <div className="input-icon-wrap">
                        <SlidersHorizontal size={16} className="input-leading" />
                        <input
                          id="veh-label"
                          placeholder="VD: Xe đi làm, Xe gia đình"
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="input-group">
                    <label>Loại phương tiện</label>
                    <div className="vehicle-grid" style={{ marginTop: 0 }}>
                      {VEHICLE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            type="button"
                            key={opt.value}
                            className={`vehicle-card ${newVehicleType === opt.value ? 'active' : ''}`}
                            onClick={() => setNewVehicleType(opt.value)}
                          >
                            <Icon size={17} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <button type="submit" className="primary">
                      <Plus size={15} /> Thêm vào Garage
                    </button>
                  </div>
                </form>

                {suggestedPlates.length > 0 && (
                  <div className="suggested-plates">
                    <span>Biển số đã đặt gần đây (bấm để lưu nhanh):</span>
                    <div className="suggested-list">
                      {suggestedPlates.map(([plate, vType]) => (
                        <button
                          type="button"
                          key={plate}
                          className="preset-pill"
                          onClick={() => quickAddPlate(plate, vType)}
                        >
                          + {plate}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="garage-list">
                  {prefs.vehicles.length ? (
                    prefs.vehicles.map((v) => {
                      const info = VEHICLE_OPTIONS.find((o) => o.value === v.vehicleType) || VEHICLE_OPTIONS[0];
                      const Icon = info.icon;
                      return (
                        <div className={`garage-item ${v.isDefault ? 'is-default' : ''}`} key={v.id}>
                          <div className="garage-icon">
                            <Icon size={18} />
                          </div>
                          <div className="garage-info">
                            <div>
                              <span className="plate">{v.plate}</span>
                              <b>{v.label}</b>
                              {v.isDefault && <span className="badge checked_in">Mặc định</span>}
                            </div>
                            <small>Loại xe: {info.label}</small>
                          </div>
                          <div className="garage-actions">
                            {!v.isDefault && (
                              <button
                                type="button"
                                className="smallbtn"
                                onClick={() => setDefaultVehicle(v.id)}
                              >
                                <Star size={13} /> Đặt mặc định
                              </button>
                            )}
                            <button
                              type="button"
                              className="smallbtn danger"
                              onClick={() => removeVehicle(v.id)}
                              aria-label="Xóa xe"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="empty">Chưa có phương tiện nào được lưu trong Garage.</div>
                  )}
                </div>
              </article>
            </div>
          )}

          {/* TAB 3: PARKING & PAYMENT */}
          {tab === 'parking' && !isAdmin && (
            <div className="settings-stack">
              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Cấu hình đặt chỗ &amp; Thanh toán</h2>
                    <p>Tùy chỉnh thời lượng gửi xe mặc định, khu vực mong muốn và kênh thanh toán</p>
                  </div>
                  <CreditCard size={18} color="#8494ac" />
                </div>

                {prefsMsg && (
                  <div
                    className={`message ${prefsMsg.isError ? 'is-error' : ''}`}
                    style={{ marginTop: 14, marginBottom: 0 }}
                  >
                    {prefsMsg.text}
                  </div>
                )}

                <div className="settings-form">
                  <div className="input-group">
                    <label>Thời lượng đỗ xe mặc định khi mở form đặt chỗ</label>
                    <div className="duration-presets" style={{ marginTop: 4 }}>
                      {[1, 2, 3, 4, 8].map((h) => (
                        <button
                          type="button"
                          key={h}
                          className={`filter-tab ${prefs.defaultDurationHours === h ? 'active' : ''}`}
                          onClick={() =>
                            persistPrefs(
                              { ...prefs, defaultDurationHours: h },
                              `Đã đặt thời lượng mặc định là ${h} giờ.`
                            )
                          }
                        >
                          {h} giờ
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="input-group">
                    <label>Khu vực bãi xe ưu tiên</label>
                    <div className="duration-presets" style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        className={`filter-tab ${prefs.preferredZone === 'ANY' ? 'active' : ''}`}
                        onClick={() =>
                          persistPrefs({ ...prefs, preferredZone: 'ANY' }, 'Đã cập nhật khu vực ưu tiên.')
                        }
                      >
                        <MapPin size={12} /> Tự động tối ưu
                      </button>
                      {zones.map((z) => (
                        <button
                          type="button"
                          key={z}
                          className={`filter-tab ${prefs.preferredZone === z ? 'active' : ''}`}
                          onClick={() =>
                            persistPrefs({ ...prefs, preferredZone: z }, `Đã chọn ưu tiên Khu ${z}.`)
                          }
                        >
                          Khu {z}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="input-group">
                    <label>Phương thức thanh toán ưu tiên</label>
                    <div className="payment-grid">
                      {PAYMENT_OPTIONS.map((pm) => (
                        <button
                          type="button"
                          key={pm.value}
                          className={`payment-card ${prefs.paymentMethod === pm.value ? 'active' : ''}`}
                          onClick={() =>
                            persistPrefs(
                              { ...prefs, paymentMethod: pm.value },
                              `Đã chọn phương thức thanh toán: ${pm.label}.`
                            )
                          }
                        >
                          <b>{pm.label}</b>
                          <small>{pm.desc}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </article>

              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Hóa đơn thanh toán gần đây</h2>
                    <p>Tổng hợp các phiên xe đã hoàn tất thanh toán của bạn</p>
                  </div>
                  <ReceiptText size={18} color="#8494ac" />
                </div>
                {data?.sessions.filter((s) => s.exit_at).length ? (
                  <div style={{ marginTop: 10 }}>
                    {data.sessions
                      .filter((s) => s.exit_at)
                      .slice(0, 5)
                      .map((s) => (
                        <div className="history-row" key={s.id}>
                          <span className="history-icon">
                            <ReceiptText size={16} />
                          </span>
                          <div>
                            <b>
                              Hóa đơn #{s.id} · {s.plate} (Ô {s.slot_code})
                            </b>
                            <small>
                              Thanh toán lúc {new Date(s.exit_at!).toLocaleString('vi-VN')}
                            </small>
                          </div>
                          <div className="history-amount">
                            <strong>{s.amount.toLocaleString('vi-VN')} ₫</strong>
                            <small style={{ color: 'var(--success)' }}>Đã thanh toán</small>
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="empty">Chưa có hóa đơn nào hoàn tất.</div>
                )}
              </article>
            </div>
          )}

          {/* TAB 4: SECURITY & SYSTEM */}
          {tab === 'security' && (
            <div className="settings-stack">
              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Đổi mật khẩu</h2>
                    <p>Bảo vệ tài khoản bằng mật khẩu mạnh tối thiểu 6 ký tự</p>
                  </div>
                  <KeyRound size={18} color="#8494ac" />
                </div>

                {passMsg && (
                  <div
                    className={`message ${passMsg.isError ? 'is-error' : ''}`}
                    style={{ marginTop: 14, marginBottom: 0 }}
                  >
                    {passMsg.text}
                  </div>
                )}

                <form className="settings-form" onSubmit={handleChangePassword}>
                  <div className="input-group">
                    <label htmlFor="cur-pass">Mật khẩu hiện tại</label>
                    <div className="input-icon-wrap">
                      <Lock size={16} className="input-leading" />
                      <input
                        id="cur-pass"
                        type={showPass ? 'text' : 'password'}
                        required
                        placeholder="Nhập mật khẩu hiện tại"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label="Hiện hoặc ẩn mật khẩu"
                      >
                        {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="auth-form-row">
                    <div className="input-group">
                      <label htmlFor="new-pass">Mật khẩu mới</label>
                      <div className="input-icon-wrap">
                        <Lock size={16} className="input-leading" />
                        <input
                          id="new-pass"
                          type={showPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          placeholder="Tối thiểu 6 ký tự"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="input-group">
                      <label htmlFor="conf-pass">Xác nhận mật khẩu mới</label>
                      <div className="input-icon-wrap">
                        <Lock size={16} className="input-leading" />
                        <input
                          id="conf-pass"
                          type={showPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          placeholder="Nhập lại mật khẩu mới"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <button type="submit" className="primary" disabled={savingPass}>
                      <ShieldCheck size={15} /> {savingPass ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
                    </button>
                  </div>
                </form>
              </article>

              <article className="panel settings-card">
                <div className="panelhead">
                  <div>
                    <h2>Tùy chọn đồng bộ &amp; Thông báo</h2>
                    <p>Kiểm soát cách hệ thống tự động điền thông tin và làm mới trạng thái bãi</p>
                  </div>
                  <SlidersHorizontal size={18} color="#8494ac" />
                </div>

                <div className="toggle-list" style={{ marginTop: 16 }}>
                  <label className="toggle-item">
                    <div>
                      <b>Tự động làm mới dữ liệu bãi xe</b>
                      <small>Đồng bộ chỗ trống và trạng thái đặt chỗ mỗi 10 giây</small>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.autoRefresh}
                      onChange={(e) =>
                        persistPrefs({ ...prefs, autoRefresh: e.target.checked })
                      }
                    />
                  </label>

                  <label className="toggle-item">
                    <div>
                      <b>Cảnh báo sức chứa &amp; nhắc lịch</b>
                      <small>Nhận thông báo khi bãi gần đầy hoặc sắp đến giờ check-in</small>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.expiryReminder}
                      onChange={(e) =>
                        persistPrefs({ ...prefs, expiryReminder: e.target.checked })
                      }
                    />
                  </label>

                  {!isAdmin && (
                    <label className="toggle-item" style={{ gridColumn: '1 / -1' }}>
                      <div>
                        <b>Tự động điền phương tiện mặc định khi đặt chỗ</b>
                        <small>Điền sẵn biển số và loại xe từ Garage vào form đặt chỗ</small>
                      </div>
                      <input
                        type="checkbox"
                        checked={prefs.autoFillBooking}
                        onChange={(e) =>
                          persistPrefs({ ...prefs, autoFillBooking: e.target.checked })
                        }
                      />
                    </label>
                  )}
                </div>
              </article>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
