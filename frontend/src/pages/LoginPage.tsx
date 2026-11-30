import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CarFront,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  User,
  UserRound,
} from 'lucide-react';
import {
  registerUser,
  requestPasswordReset,
  resetPassword,
  signIn,
  type PortalRole,
  type SessionUser,
} from '../services/api';

type UserAuthMode = 'login' | 'register' | 'forgot';

export function LoginPage({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [portal, setPortal] = useState<PortalRole>('user');
  const [mode, setMode] = useState<UserAuthMode>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function switchPortal(next: PortalRole) {
    setPortal(next);
    setMode('login');
    setError('');
    setNotice('');
    setPassword('');
    setShowPassword(false);
  }

  function switchMode(next: UserAuthMode) {
    setMode(next);
    setError('');
    setNotice('');
    setResetStep('request');
    setIssuedCode('');
    setOtpCode('');
    setNewPassword('');
    setPassword('');
    setConfirmPassword('');
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const user = await signIn(email, password, portal);
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email hoặc mật khẩu không chính xác');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    setBusy(true);
    try {
      await registerUser({ name, email, phone, password });
      setMode('login');
      setPassword('');
      setConfirmPassword('');
      setName('');
      setPhone('');
      setNotice('Đăng ký tài khoản thành công. Vui lòng đăng nhập để tiếp tục.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản lúc này');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await requestPasswordReset(email);
      setIssuedCode(res.demo_code);
      setOtpCode(res.demo_code);
      setNotice('Mã xác thực 6 chữ số đã được cấp. Vui lòng kiểm tra và đặt lại mật khẩu.');
      setResetStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tìm thấy tài khoản phù hợp');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPassword.length < 6) {
      setError('Mật khẩu mới phải có ít nhất 6 ký tự');
      return;
    }
    setBusy(true);
    try {
      const res = await resetPassword({ email, code: otpCode, new_password: newPassword });
      setMode('login');
      setPassword('');
      setNotice(res.message);
      setResetStep('request');
      setIssuedCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã xác thực không hợp lệ hoặc đã hết hạn');
    } finally {
      setBusy(false);
    }
  }

  const isAdminPortal = portal === 'admin';

  return (
    <div className="auth-split">
      {/* Left Brand Showcase */}
      <aside className="auth-showcase">
        <div className="auth-showcase-bg" />
        <div className="auth-showcase-inner">
          <div className="auth-brand-row">
            <div className="logoicon">
              <CarFront size={22} />
            </div>
            <div>
              <b>Parkwise</b>
              <small>SMART PARKING PLATFORM</small>
            </div>
          </div>

          <div className="auth-showcase-copy">
            <span className="auth-pill">
              <Sparkles size={13} /> Intelligent Transportation System
            </span>
            <h2>Quản lý &amp; đặt chỗ đỗ xe thông minh theo thời gian thực</h2>
            <p>
              Nền tảng kết nối người lái xe và trung tâm điều hành bãi đỗ với thuật toán phân bổ vị
              trí tối ưu, nhận diện biển số tự động và thanh toán minh bạch.
            </p>

            <div className="auth-feature-list">
              <div className="auth-feature-item">
                <div className="auth-feature-icon">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <b>Đặt chỗ &amp; giữ vị trí tức thì</b>
                  <span>Theo dõi sơ đồ bãi trống theo từng khu vực và loại xe.</span>
                </div>
              </div>
              <div className="auth-feature-item">
                <div className="auth-feature-icon">
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <b>Điều phối &amp; phân quyền bảo mật</b>
                  <span>Tách biệt cổng khách hàng và trung tâm điều hành quản trị.</span>
                </div>
              </div>
              <div className="auth-feature-item">
                <div className="auth-feature-icon">
                  <ReceiptText size={18} />
                </div>
                <div>
                  <b>Biên nhận &amp; đối soát tự động</b>
                  <span>Lưu trữ toàn bộ lịch sử vào/ra và chi phí theo khung giờ.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-showcase-foot">
            <span>© 2026 Parkwise Technologies</span>
            <span>·</span>
            <span>Bảo mật RBAC</span>
            <span>·</span>
            <span>Vận hành 24/7</span>
          </div>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="auth-panel">
        <div className="auth-card">
          <div className="portal-switch" role="tablist" aria-label="Chọn cổng truy cập">
            <button
              type="button"
              className={!isAdminPortal ? 'active' : ''}
              onClick={() => switchPortal('user')}
            >
              <UserRound size={15} /> Khách hàng
            </button>
            <button
              type="button"
              className={isAdminPortal ? 'active' : ''}
              onClick={() => switchPortal('admin')}
            >
              <ShieldCheck size={15} /> Quản trị viên
            </button>
          </div>

          <div className="auth-card-head">
            <h1>
              {isAdminPortal
                ? 'Đăng nhập Quản trị'
                : mode === 'register'
                  ? 'Tạo tài khoản mới'
                  : mode === 'forgot'
                    ? 'Khôi phục mật khẩu'
                    : 'Chào mừng trở lại'}
            </h1>
            <p>
              {isAdminPortal
                ? 'Truy cập trung tâm điều hành bằng tài khoản quản trị được cấp.'
                : mode === 'register'
                  ? 'Điền thông tin bên dưới để bắt đầu đặt chỗ đỗ xe thông minh.'
                  : mode === 'forgot'
                    ? 'Nhập email đã đăng ký để nhận mã xác thực đặt lại mật khẩu.'
                    : 'Đăng nhập để quản lý lượt đặt chỗ và theo dõi trạng thái bãi xe.'}
            </p>
          </div>

          {!isAdminPortal && mode !== 'forgot' && (
            <div className="auth-tabs">
              <button
                type="button"
                className={mode === 'login' ? 'active' : ''}
                onClick={() => switchMode('login')}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                className={mode === 'register' ? 'active' : ''}
                onClick={() => switchMode('register')}
              >
                Đăng ký
              </button>
            </div>
          )}

          {error && <div className="message is-error">{error}</div>}
          {notice && <div className="message">{notice}</div>}

          {(isAdminPortal || mode === 'login') && (
            <form className="auth-form" onSubmit={handleLogin}>
              <div className="input-group">
                <label htmlFor="login-email">Địa chỉ Email</label>
                <div className="input-icon-wrap">
                  <Mail size={16} className="input-leading" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="input-group">
                <div className="label-row">
                  <label htmlFor="login-password">Mật khẩu</label>
                  {!isAdminPortal && (
                    <button type="button" className="text-link" onClick={() => switchMode('forgot')}>
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <div className="input-icon-wrap">
                  <Lock size={16} className="input-leading" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Hiện hoặc ẩn mật khẩu"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button className="primary wide auth-submit" disabled={busy}>
                {busy ? 'Đang xác thực…' : isAdminPortal ? 'Đăng nhập Quản trị' : 'Đăng nhập'}{' '}
                <ArrowRight size={16} />
              </button>
            </form>
          )}

          {!isAdminPortal && mode === 'register' && (
            <form className="auth-form" onSubmit={handleRegister}>
              <div className="auth-form-row">
                <div className="input-group">
                  <label htmlFor="reg-name">Họ và tên</label>
                  <div className="input-icon-wrap">
                    <User size={16} className="input-leading" />
                    <input
                      id="reg-name"
                      required
                      minLength={2}
                      placeholder="Nguyễn Văn A"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="input-group">
                  <label htmlFor="reg-phone">Số điện thoại</label>
                  <div className="input-icon-wrap">
                    <Phone size={16} className="input-leading" />
                    <input
                      id="reg-phone"
                      required
                      minLength={8}
                      placeholder="0901234567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="reg-email">Địa chỉ Email</label>
                <div className="input-icon-wrap">
                  <Mail size={16} className="input-leading" />
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="reg-pass">Mật khẩu</label>
                <div className="input-icon-wrap">
                  <Lock size={16} className="input-leading" />
                  <input
                    id="reg-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Tối thiểu 6 ký tự"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Hiện hoặc ẩn mật khẩu"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="reg-confirm">Xác nhận mật khẩu</label>
                <div className="input-icon-wrap">
                  <Lock size={16} className="input-leading" />
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Nhập lại mật khẩu"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>

              <button className="primary wide auth-submit" disabled={busy}>
                {busy ? 'Đang khởi tạo tài khoản…' : 'Tạo tài khoản'} <ArrowRight size={16} />
              </button>
            </form>
          )}

          {!isAdminPortal && mode === 'forgot' && (
            <>
              {resetStep === 'request' ? (
                <form className="auth-form" onSubmit={handleRequestReset}>
                  <div className="input-group">
                    <label htmlFor="forgot-email">Email tài khoản</label>
                    <div className="input-icon-wrap">
                      <Mail size={16} className="input-leading" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        placeholder="name@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <button className="primary wide auth-submit" disabled={busy}>
                    {busy ? 'Đang xử lý…' : 'Gửi mã xác thực'} <ArrowRight size={16} />
                  </button>
                </form>
              ) : (
                <form className="auth-form" onSubmit={handleResetSubmit}>
                  {issuedCode && (
                    <div className="otp-demo-box">
                      <span>Mã xác thực OTP của bạn:</span>
                      <strong>{issuedCode}</strong>
                    </div>
                  )}
                  <div className="input-group">
                    <label htmlFor="reset-otp">Mã xác thực (6 chữ số)</label>
                    <div className="input-icon-wrap">
                      <KeyRound size={16} className="input-leading" />
                      <input
                        id="reset-otp"
                        required
                        minLength={6}
                        maxLength={12}
                        placeholder="Nhập mã 6 chữ số"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="input-group">
                    <label htmlFor="reset-pass">Mật khẩu mới</label>
                    <div className="input-icon-wrap">
                      <Lock size={16} className="input-leading" />
                      <input
                        id="reset-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Tối thiểu 6 ký tự"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label="Hiện hoặc ẩn mật khẩu"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <button className="primary wide auth-submit" disabled={busy}>
                    {busy ? 'Đang cập nhật…' : 'Đặt lại mật khẩu'} <ArrowRight size={16} />
                  </button>
                </form>
              )}

              <div className="auth-back-row">
                <button type="button" className="text-link" onClick={() => switchMode('login')}>
                  <ArrowLeft size={14} /> Quay lại trang đăng nhập
                </button>
              </div>
            </>
          )}

          {!isAdminPortal && mode === 'login' && (
            <p className="auth-switch-hint">
              Chưa có tài khoản?{' '}
              <button type="button" className="text-link" onClick={() => switchMode('register')}>
                Đăng ký miễn phí
              </button>
            </p>
          )}

          {!isAdminPortal && mode === 'register' && (
            <p className="auth-switch-hint">
              Đã có tài khoản?{' '}
              <button type="button" className="text-link" onClick={() => switchMode('login')}>
                Đăng nhập ngay
              </button>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
