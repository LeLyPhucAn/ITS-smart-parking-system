import type { SessionUser } from '../services/api';

export function LoginPage({ onLogin: _onLogin }: { onLogin: (user: SessionUser) => void }) {
  return (
    <div className="login-shell">
      <section className="login-card">
        <label className="login-eyebrow">ITS SMART PARKING</label>
        <h1>Khung nền giao diện đăng nhập</h1>
        <p>TV2 (Trần Quốc Hùng) triển khai form đăng nhập trên nhánh feature/tv2-user-portal.</p>
      </section>
    </div>
  );
}
