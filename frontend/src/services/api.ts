const API = 'http://localhost:8000/api/v1';

export type SessionUser = { id: number; name: string; email: string; role: 'admin' | 'user'; phone: string };
export type PortalRole = 'user' | 'admin';
type LoginResult = { access_token: string; token_type: string; user: SessionUser };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function storedUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem('its-user');
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: SessionUser) {
  localStorage.setItem('its-token', token);
  localStorage.setItem('its-user', JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem('its-token');
  localStorage.removeItem('its-user');
}

export async function signIn(email: string, password: string, portal: PortalRole) {
  const result = await request<LoginResult>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, portal }),
    auth: false,
  });
  saveSession(result.access_token, result.user);
  return result.user;
}

export async function registerUser(payload: { name: string; email: string; phone: string; password: string }) {
  const result = await request<LoginResult>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
    auth: false,
  });
  return result.user;
}

export async function requestPasswordReset(email: string) {
  return request<{ message: string; demo_code: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
    auth: false,
  });
}

export async function resetPassword(payload: { email: string; code: string; new_password: string }) {
  return request<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
    auth: false,
  });
}

export async function updateProfile(payload: { name: string; phone: string }) {
  const user = await request<SessionUser>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  localStorage.setItem('its-user', JSON.stringify(user));
  return user;
}

export async function changePassword(payload: { current_password: string; new_password: string }) {
  return request<{ message: string }>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type SavedVehicle = {
  id: string;
  plate: string;
  vehicleType: 'car' | 'motorbike' | 'ev' | 'accessible';
  label: string;
  isDefault?: boolean;
};

export type UserPreferences = {
  defaultPlate: string;
  defaultVehicleType: 'car' | 'motorbike' | 'ev' | 'accessible';
  vehicles: SavedVehicle[];
  defaultDurationHours: number;
  preferredZone: string;
  paymentMethod: 'ewallet' | 'card' | 'cash';
  autoFillBooking: boolean;
  autoRefresh: boolean;
  expiryReminder: boolean;
};

const DEFAULT_PREFS: UserPreferences = {
  defaultPlate: '',
  defaultVehicleType: 'car',
  vehicles: [],
  defaultDurationHours: 3,
  preferredZone: 'ANY',
  paymentMethod: 'ewallet',
  autoFillBooking: true,
  autoRefresh: true,
  expiryReminder: true,
};

export function loadUserPreferences(userId: number): UserPreferences {
  try {
    const raw = localStorage.getItem(`its-prefs-${userId}`);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<UserPreferences>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUserPreferences(userId: number, prefs: UserPreferences) {
  localStorage.setItem(`its-prefs-${userId}`, JSON.stringify(prefs));
}

export async function apiRequest<T>(path: string, options: RequestInit = {}) {
  return request<T>(path, options);
}

async function request<T>(path: string, options: RequestInit & { auth?: boolean } = {}) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = localStorage.getItem('its-token');
  if (options.auth !== false && token) headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(API + path, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.detail || 'Yêu cầu không thành công', response.status);
  return body as T;
}
