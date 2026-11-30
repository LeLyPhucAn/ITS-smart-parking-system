const API = 'http://localhost:8000/api/v1';

export type SessionUser = { id:number; name:string; email:string; role:'admin'|'user'; phone:string };
type LoginResult = { access_token:string; token_type:string; user:SessionUser };

export class ApiError extends Error {
  constructor(message:string, public status:number) { super(message); }
}

export function storedUser():SessionUser|null {
  try { const raw=localStorage.getItem('its-user'); return raw ? JSON.parse(raw) as SessionUser : null; }
  catch { return null; }
}

export function saveSession(token:string,user:SessionUser) {
  localStorage.setItem('its-token',token);
  localStorage.setItem('its-user',JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem('its-token');
  localStorage.removeItem('its-user');
}

export async function signIn(email:string,password:string) {
  const result=await request<LoginResult>('/auth/login',{method:'POST',body:JSON.stringify({email,password}),auth:false});
  saveSession(result.access_token,result.user);
  return result.user;
}

export async function apiRequest<T>(path:string,options:RequestInit={}) {
  return request<T>(path,options);
}

async function request<T>(path:string,options:RequestInit & {auth?:boolean}={}) {
  const headers=new Headers(options.headers);
  if(options.body && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
  const token=localStorage.getItem('its-token');
  if(options.auth!==false && token) headers.set('Authorization','Bearer '+token);
  const response=await fetch(API+path,{...options,headers});
  const body=await response.json().catch(()=>({}));
  if(!response.ok) throw new ApiError(body.detail||'Yêu cầu không thành công',response.status);
  return body as T;
}
