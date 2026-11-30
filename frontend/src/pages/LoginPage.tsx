import { useState } from 'react';
import { ArrowRight, CarFront, ShieldCheck, UserRound } from 'lucide-react';
import { signIn, type SessionUser } from '../services/api';

export function LoginPage({onLogin}:{onLogin:(user:SessionUser)=>void}) {
  const [email,setEmail]=useState('admin@parkwise.demo');
  const [password,setPassword]=useState('admin123');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { onLogin(await signIn(email,password)); }
    catch (err) { setError(err instanceof Error?err.message:'Không đăng nhập được'); }
    finally { setBusy(false); }
  }
  return <div className="login-shell"><div className="login-brand"><div className="logoicon"><CarFront/></div><div><b>Parkwise</b><small>SMART PARKING</small></div></div><section className="login-card"><div className="login-symbol"><ShieldCheck/></div><label className="login-eyebrow">ITS SMART PARKING</label><h1>Chào mừng trở lại</h1><p>Đăng nhập để tiếp tục vào hệ thống bãi xe.</p>{error&&<div className="message">{error}</div>}<form onSubmit={submit}><label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Mật khẩu<input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary wide" disabled={busy}>{busy?'Đang đăng nhập…':'Đăng nhập'} <ArrowRight size={16}/></button></form><div className="demo-logins"><b>Tài khoản demo</b><button onClick={()=>{setEmail('admin@parkwise.demo');setPassword('admin123')}}><ShieldCheck size={15}/> Admin <span>admin123</span></button><button onClick={()=>{setEmail('user@parkwise.demo');setPassword('user123')}}><UserRound size={15}/> Người dùng <span>user123</span></button></div></section><small className="login-foot">BẢN DEMO HỌC THUẬT · KHÔNG DÙNG DỮ LIỆU THẬT</small></div>;
}
