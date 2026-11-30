import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CarFront,
  LayoutDashboard,
  LogOut,
  MapPinned,
  RefreshCw,
  Settings,
  Ticket,
  X,
} from 'lucide-react';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { UserPortal } from './features/user/UserPortal';
import { LoginPage } from './pages/LoginPage';
import { ProfileSettings } from './pages/ProfileSettings';
import {
  apiRequest,
  clearSession,
  loadUserPreferences,
  storedUser,
  type SessionUser,
  type UserPreferences,
} from './services/api';

export type Slot = { id: number; code: string; zone: string; kind: string; status: string };
export type Reservation = {
  id: number;
  customer_name: string;
  phone: string;
  plate: string;
  vehicle_type: string;
  start_at: string;
  end_at: string;
  status: string;
  slot_code: string | null;
};
export type DashboardSession = {
  id: number;
  plate: string;
  slot_code: string;
  entry_at: string;
  exit_at: string | null;
  amount: number;
};
export type DashboardData = {
  capacity: {
    total: number;
    free: number;
    occupied: number;
    reserved: number;
    occupancy_percent: number;
    forecast_percent_2h: number;
    alerts: { level: string; message: string }[];
  };
  summary: {
    total_slots: number;
    free_slots: number;
    occupied_slots: number;
    reserved_slots: number;
    pending_requests: number;
    today_revenue: number;
  };
  slots: Slot[];
  reservations: Reservation[];
  sessions: DashboardSession[];
};

export function App() {
  const [user, setUser] = useState<SessionUser | null>(storedUser);
  const [view, setView] = useState<'workspace' | 'profile'>('workspace');
  const [prefs, setPrefs] = useState<UserPreferences>(() =>
    user
      ? loadUserPreferences(user.id)
      : {
          defaultPlate: '',
          defaultVehicleType: 'car',
          vehicles: [],
          defaultDurationHours: 3,
          preferredZone: 'ANY',
          paymentMethod: 'ewallet',
          autoFillBooking: true,
          autoRefresh: true,
          expiryReminder: true,
        }
  );
  const [data, setData] = useState<DashboardData | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    setSyncing(true);
    try {
      setData(await apiRequest<DashboardData>('/dashboard'));
      setLastSync(new Date());
    } catch (e) {
      if (e instanceof Error) {
        setNotice({ text: e.message, isError: true });
        if ('status' in e && (e as { status: number }).status === 401) {
          clearSession();
          setUser(null);
        }
      }
    } finally {
      setSyncing(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setPrefs(loadUserPreferences(user.id));
    void refresh();
    if (!prefs.autoRefresh) return;
    const timer = setInterval(() => void refresh(), 10000);
    return () => clearInterval(timer);
  }, [user, prefs.autoRefresh, refresh]);

  async function act(path: string, body?: unknown) {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiRequest<{ message?: string }>(path, {
        method: 'POST',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      setNotice({ text: result.message || 'Thao tác thành công', isError: false });
      await refresh();
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : 'Có lỗi xảy ra', isError: true });
    } finally {
      setBusy(false);
    }
  }

  function handleLogin(loggedUser: SessionUser) {
    setUser(loggedUser);
    setView('workspace');
    setPrefs(loadUserPreferences(loggedUser.id));
  }

  function logout() {
    clearSession();
    setUser(null);
    setData(null);
    setNotice(null);
    setView('workspace');
  }

  function scrollToSection(id: string) {
    setView('workspace');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  if (!user) return <LoginPage onLogin={handleLogin} />;

  const admin = user.role === 'admin';
  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <div className="layout">
      <aside>
        <div className="logo">
          <div className="logoicon">
            <CarFront />
          </div>
          <div>
            <b>Parkwise</b>
            <small>SMART PARKING</small>
          </div>
        </div>

        <div className="navcaption">KHÔNG GIAN LÀM VIỆC</div>
        <div className="nav-group">
          {admin ? (
            <button
              type="button"
              className={`nav ${view === 'workspace' ? 'active' : ''}`}
              onClick={() => setView('workspace')}
            >
              <LayoutDashboard /> Điều hành bãi xe
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`nav ${view === 'workspace' ? 'active' : ''}`}
                onClick={() => scrollToSection('user-booking')}
              >
                <Ticket /> Đặt chỗ &amp; Vé của tôi
              </button>
              <button type="button" className="nav" onClick={() => scrollToSection('user-map')}>
                <MapPinned /> Bản đồ bãi xe
              </button>
              <button type="button" className="nav" onClick={() => scrollToSection('user-history')}>
                <CalendarClock /> Lịch sử &amp; Hóa đơn
              </button>
            </>
          )}
        </div>

        <div className="navcaption">TÀI KHOẢN</div>
        <div className="nav-group">
          <button
            type="button"
            className={`nav ${view === 'profile' ? 'active' : ''}`}
            onClick={() => setView('profile')}
          >
            <Settings /> Hồ sơ &amp; Cài đặt
          </button>
        </div>

        <div className="sidefoot">
          <i /> {admin ? 'ADMIN CONSOLE' : 'USER PORTAL'} · ONLINE
        </div>
      </aside>

      <main>
        <header>
          <div className="breadcrumb">
            <span>ITS</span>
            <b>/</b>
            <span>
              {view === 'profile'
                ? 'Hồ sơ & Cài đặt'
                : admin
                  ? 'Trung tâm điều hành'
                  : 'Cổng khách hàng'}
            </span>
            <span className="live-pill">Trực tuyến</span>
          </div>

          <div className="user-menu">
            <button
              type="button"
              className="user-profile-trigger"
              onClick={() => setView(view === 'profile' ? 'workspace' : 'profile')}
              title="Mở trang Hồ sơ & Cài đặt"
            >
              <span className="user-avatar">{initials || 'U'}</span>
              <div>
                <b>{user.name}</b>
                <small>{admin ? 'Quản trị viên' : user.phone || user.email}</small>
              </div>
            </button>
            <button type="button" className="logout" onClick={logout}>
              <LogOut size={15} /> Đăng xuất
            </button>
          </div>
        </header>

        <section className="content">
          <div className="hero">
            <div>
              <label>INTELLIGENT TRANSPORTATION SYSTEM</label>
              <h1>
                {view === 'profile'
                  ? 'Hồ sơ & Cài đặt tài khoản'
                  : admin
                    ? 'Trung tâm điều hành bãi xe'
                    : 'Đặt chỗ đỗ xe thông minh'}
              </h1>
              <p>
                {view === 'profile'
                  ? 'Quản lý thông tin cá nhân, bảo mật mật khẩu và tùy chọn phương tiện mặc định.'
                  : admin
                    ? 'Theo dõi sức chứa theo thời gian thực, điều phối và kiểm soát xe vào/ra.'
                    : 'Đặt trước vị trí đỗ xe, theo dõi mã vé điện tử và xem hóa đơn thanh toán.'}
              </p>
            </div>
            {view === 'workspace' && (
              <div className="hero-actions">
                {lastSync && (
                  <span className="last-sync">
                    Cập nhật lúc{' '}
                    {lastSync.toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                )}
                <button type="button" className="refresh" onClick={() => void refresh()} disabled={syncing}>
                  <RefreshCw size={15} className={syncing ? 'spin' : ''} /> Làm mới
                </button>
              </div>
            )}
          </div>

          {notice && (
            <div className={`message ${notice.isError ? 'is-error' : ''}`}>
              <span>{notice.text}</span>
              <button
                type="button"
                className="message-close"
                onClick={() => setNotice(null)}
                aria-label="Đóng thông báo"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {view === 'profile' ? (
            <ProfileSettings
              user={user}
              data={data}
              onUserUpdated={(updated) => setUser(updated)}
              onPreferencesUpdated={(updatedPrefs) => setPrefs(updatedPrefs)}
              onBack={() => setView('workspace')}
            />
          ) : !data ? (
            <div className="empty panel">
              <RefreshCw className="spin" /> Đang tải dữ liệu bãi xe…
            </div>
          ) : admin ? (
            <AdminDashboard data={data} act={act} busy={busy} />
          ) : (
            <UserPortal data={data} act={act} busy={busy} user={user} prefs={prefs} />
          )}

          <footer>© 2026 Parkwise Technologies · Intelligent Transportation System</footer>
        </section>
      </main>
    </div>
  );
}
