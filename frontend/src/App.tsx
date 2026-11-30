import { useCallback, useEffect, useState } from 'react';
import { CarFront, CircleParking, LayoutDashboard, LogOut, MapPinned, RefreshCw } from 'lucide-react';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { UserPortal } from './features/user/UserPortal';
import { LoginPage } from './pages/LoginPage';
import { apiRequest, clearSession, storedUser, type SessionUser } from './services/api';

export type Slot={id:number;code:string;zone:string;kind:string;status:string};
export type Reservation={id:number;customer_name:string;phone:string;plate:string;vehicle_type:string;start_at:string;end_at:string;status:string;slot_code:string|null};
export type DashboardData={capacity:{total:number;free:number;occupied:number;reserved:number;occupancy_percent:number;forecast_percent_2h:number;alerts:{level:string;message:string}[]};summary:{total_slots:number;free_slots:number;occupied_slots:number;reserved_slots:number;pending_requests:number;today_revenue:number};slots:Slot[];reservations:Reservation[];sessions:{id:number;plate:string;slot_code:string;entry_at:string;exit_at:string|null;amount:number}[]};

export function App(){
 const [user,setUser]=useState<SessionUser|null>(storedUser);
 const [data,setData]=useState<DashboardData|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{if(!user)return;try{setData(await apiRequest<DashboardData>('/dashboard'));setMessage('')}catch(e){if(e instanceof Error){setMessage(e.message);if('status'in e&&(e as {status:number}).status===401){clearSession();setUser(null)}}}},[user]);
 useEffect(()=>{if(!user)return;void refresh();const timer=setInterval(()=>void refresh(),10000);return()=>clearInterval(timer)},[user,refresh]);
 async function act(path:string,body?:unknown){setBusy(true);setMessage('');try{const result=await apiRequest<{message?:string}>(path,{method:'POST',...(body!==undefined?{body:JSON.stringify(body)}:{})});setMessage(result.message||'Đã cập nhật');await refresh()}catch(e){setMessage(e instanceof Error?e.message:'Có lỗi xảy ra')}finally{setBusy(false)}}
 function logout(){clearSession();setUser(null);setData(null)}
 if(!user)return <LoginPage onLogin={setUser}/>;
 const admin=user.role==='admin';
 return <div className="layout"><aside><div className="logo"><div className="logoicon"><CarFront/></div><div><b>Parkwise</b><small>SMART PARKING</small></div></div><div className="navcaption">KHÔNG GIAN LÀM VIỆC</div><div className="nav active">{admin?<LayoutDashboard/>:<MapPinned/>}{admin?'Điều hành bãi':'Đặt chỗ xe'}</div><div className="sidefoot"><i/> DEMO SYSTEM ONLINE</div></aside><main><header><span>ITS <b>/</b> {admin?'Trung tâm điều hành':'Dịch vụ khách hàng'}</span><div className="user-menu"><span><b>{user.name}</b><small>{admin?'Quản trị viên':'Người dùng'}</small></span><button className="logout" onClick={logout}><LogOut size={15}/> Đăng xuất</button></div></header><section className="content"><div className="hero"><div><label>INTELLIGENT TRANSPORTATION SYSTEM</label><h1>{admin?'Trung tâm điều hành':'Đặt chỗ thông minh'}</h1><p>{admin?'Theo dõi sức chứa và điều phối lượt xe trong bãi.':'Đăng ký lượt đỗ và theo dõi lịch sử của bạn.'}</p></div><button className="refresh" onClick={()=>void refresh()}><RefreshCw size={16}/> Làm mới</button></div>{message&&<div className="message">{message}</div>}{!data?<div className="empty"><RefreshCw className="spin"/> Đang tải dữ liệu bãi xe…</div>:admin?<AdminDashboard data={data} act={act} busy={busy}/>:<UserPortal data={data} act={act} busy={busy} user={user}/>}<footer>ITS SMART PARKING · BẢN DEMO HỌC THUẬT</footer></section></main></div>;
}
