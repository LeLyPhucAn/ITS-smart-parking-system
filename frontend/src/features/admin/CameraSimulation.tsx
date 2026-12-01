/**
 * CameraSimulation.tsx — Hệ thống Camera Giám sát Thông minh (ITS)
 *
 * Mô-đun này mô phỏng hai luồng camera độc lập:
 *   Camera 1 (Cổng vào/ra): ANPR — đọc biển số xe, tra cứu đặt chỗ, check-in/check-out
 *   Camera 2 (Góc nhìn trên cao): Overhead — phát hiện xe đỗ sai/đúng vị trí đã đặt
 *
 * Thuật toán ITS được áp dụng (theo Chương 3.3 đề tài):
 *
 *  3.3.1 Weighted Scoring / Best-Fit (xếp chỗ tối ưu):
 *        Khi xe vào, hệ thống tra cứu reservation → slot_code đã được thuật toán
 *        Best-Fit phân bổ trước. Camera 2 xác nhận xe có đỗ đúng slot đó không.
 *
 *  3.3.2 TTL Expiry (kiểm soát xung đột & tự hủy quá hạn):
 *        ANPR từ chối (DENIED) nếu reservation.status không phải 'assigned' —
 *        bao gồm cả lượt đã hết hạn (expired) hoặc chưa được phân bổ (pending).
 *
 *  3.3.3 Dynamic/Tiered Pricing (tính phí linh hoạt):
 *        Khi check-out, backend tính phí 3.000₫/giờ (06–18h) hay 5.000₫/giờ (18–06h).
 *        Camera 2 hiển thị thông tin ô gồm mức phí áp dụng theo khung giờ hiện tại.
 *
 *  3.3.4 Capacity Forecast (dự báo tỷ lệ lấp đầy):
 *        Overhead camera cập nhật màu sắc ô theo trạng thái thực tế, giúp admin
 *        nhìn thấy xu hướng lấp đầy ngay trên sơ đồ trực tiếp.
 *
 *  3.3.5 Decision Logic (luật quyết định):
 *        Gate camera áp dụng bảng quyết định:
 *          assigned   → GRANT entry  → check-in → slot highlight xanh lá
 *          checked_in → GRANT exit   → check-out → slot released
 *          pending/waitlisted/expired/unknown → DENY → cảnh báo đỏ
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  CircleAlert,
  MapPin,
  Scan,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  Video,
  XCircle,
} from 'lucide-react';
import type { DashboardData, Reservation, Slot } from '../../App';

// ═══════════════════════════════════════════════════════
// TESSERACT.JS — Lazy-load OCR engine (browser-side)
// ═══════════════════════════════════════════════════════

let tessWorker: import('tesseract.js').Worker | null = null;
let tessLoading = false;
let tessReady = false;

async function getTessWorker() {
  if (tessReady && tessWorker) return tessWorker;
  if (tessLoading) {
    await new Promise<void>((res) => {
      const id = setInterval(() => {
        if (tessReady || !tessLoading) { clearInterval(id); res(); }
      }, 200);
    });
    return tessWorker!;
  }
  tessLoading = true;
  try {
    const { createWorker } = await import('tesseract.js');
    tessWorker = await createWorker('eng');
    // PSM 6 = single uniform text block — phù hợp đọc biển số trên giấy
    await tessWorker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.',
      tessedit_pageseg_mode: '6' as never,
    });
    tessReady = true;
  } finally {
    tessLoading = false;
  }
  return tessWorker!;
}

/**
 * Preprocess đúng vùng khung xanh ở giữa (70% rộng × 35% cao):
 * grayscale + tăng contrast + upscale 2x để OCR chính xác và không đọc nhầm nền xung quanh
 */
function preprocessCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const dst = document.createElement('canvas');
  const cw = Math.max(100, Math.round(src.width * 0.7));
  const ch = Math.max(60, Math.round(src.height * 0.35));
  const cx = Math.round((src.width - cw) / 2);
  const cy = Math.round((src.height - ch) / 2);
  // Upscale 2x để Tesseract đọc rõ chữ/số trong khung xanh
  dst.width = cw * 2;
  dst.height = ch * 2;
  const ctx = dst.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, cx, cy, cw, ch, 0, 0, dst.width, dst.height);
  const imgData = ctx.getImageData(0, 0, dst.width, dst.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    // Grayscale
    let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // Contrast mạnh (hệ số 2.2) + brighten nhẹ để nền giấy ra trắng hơn
    g = Math.min(255, Math.max(0, (g - 128) * 2.2 + 148));
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(imgData, 0, 0);
  return dst;
}

/**
 * Chuẩn hóa text OCR: uppercase, đổi chữ nhầm thành số
 * Ví dụ: O→0, I→1 (trước chữ số), S→5 (trước chữ số)
 */
function normalizeOCR(raw: string): string {
  return raw.toUpperCase()
    .replace(/O(?=\d)/g, '0')   // O đứng trước chữ số → 0
    .replace(/(?<=\d)O/g, '0')  // O đứng sau chữ số → 0
    .replace(/\bO(\d)/g, '0$1')
    .replace(/I(?=\d)/g, '1')
    .replace(/S(?=\d)/g, '5')
    .replace(/B(?=\d)/g, '8')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trích xuất biển số Việt Nam từ chuỗi OCR thô.
 * Hỗ trợ cả biển ô tô và xe máy / biển có số ở seri:
 *   51F-12345, 51F-123, 30A-123.45
 *   76-N6 2004, 76-N92004, 59-P1 12345
 */
function extractPlate(text: string): string | null {
  const norm = normalizeOCR(text);
  const clean = norm.replace(/[^A-Z0-9.\-\s]/g, ' ');

  // Pattern 1: biển xe máy / có chữ + số ở seri (vd: 76-N6 2004, 76-N92004, 59P1-12345)
  const moto = clean.match(/(\d{2})\s*[-]?\s*([A-Z]{1,2}\d)\s*[-.\s]?\s*(\d{3,5})/);
  if (moto) return `${moto[1]}-${moto[2]}${moto[3]}`;

  // Pattern 2: biển ô tô chuẩn — 2 số + 1-2 chữ + dấu phân cách + 3-5 số (vd: 51F-12345, 51F-123)
  const p1 = clean.match(/(\d{2}[A-Z]{1,2})\s*[-.\s]\s*(\d{3,5})/);
  if (p1) return `${p1[1]}-${p1[2]}`;

  // Pattern 3: liền không có dấu — 2 số + 1-2 chữ + 3-5 số
  const p2 = clean.match(/\b(\d{2}[A-Z]{1,2})(\d{3,5})\b/);
  if (p2) return `${p2[1]}-${p2[2]}`;

  // Pattern 4: có khoảng trắng giữa prefix và số (OCR hay bị tách token)
  const tokens = clean.split(/\s+/);
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i].replace('-', ''), b = tokens[i + 1].replace('.', '');
    if (/^\d{2}[A-Z]{1,2}\d?$/.test(a) && /^\d{3,5}$/.test(b)) {
      return `${a}-${b}`;
    }
  }

  return null;
}

// ═══════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════

type ScanPhase = 'idle' | 'detecting' | 'scanning' | 'recognized' | 'verifying' | 'done' | 'denied';

type CamEvent = {
  id: number;
  time: string;
  gate: 'entry' | 'exit';
  plate: string;
  slot: string | null;
  result: 'ok' | 'denied';
  reason?: string;
};

type OverheadPhase = 'idle' | 'scanning' | 'match' | 'mismatch';

type DetectionBox = { x: number; y: number; w: number; h: number; opacity: number };

const DEMO_PLATES = [
  '51F-12345', '51G-67890', '51B-11111', '30A-99887',
  '43C-77654', '59P-00234', '61A-55500', '29B-44321',
];

function randomPlate() {
  return DEMO_PLATES[Math.floor(Math.random() * DEMO_PLATES.length)];
}

// ═══════════════════════════════════════════════════════
// CAMERA 1 — ANPR Gate Canvas (Animated simulation)
// ═══════════════════════════════════════════════════════

function GateCameraCanvas({
  phase, plate, box,
}: { phase: ScanPhase; plate: string; box: DetectionBox | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const noiseRef = useRef<number>(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    noiseRef.current++;
    const t = noiseRef.current;

    // Dark parking lot background
    ctx.fillStyle = '#0a1220';
    ctx.fillRect(0, 0, W, H);

    // Ground grid
    ctx.strokeStyle = 'rgba(30,80,160,0.18)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Animated cars background
    const bgCars = [
      { x: 30, y: 60 }, { x: 160, y: 90 }, { x: 320, y: 50 },
      { x: 50, y: 170 }, { x: 250, y: 160 }, { x: 380, y: 140 },
    ];
    for (const c of bgCars) {
      drawCarSilhouette(ctx, c.x, c.y, 72, 50, 'rgba(30,60,90,0.6)', 'rgba(20,40,70,0.5)');
    }

    // Scan beam animation (ITS Algorithm 3.3.1 — visual cue for ANPR active)
    if (phase === 'scanning' || phase === 'detecting') {
      const scanY = H * 0.1 + ((t * 2.5) % (H * 0.8));
      const grad = ctx.createLinearGradient(0, scanY - 10, 0, scanY + 10);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.5, 'rgba(0,220,130,0.4)');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, scanY - 10, W, 20);
    }

    // Detection bounding box
    if (box && phase !== 'idle') {
      const { x, y, w, h, opacity } = box;
      ctx.strokeStyle = `rgba(0,220,130,${opacity})`;
      ctx.lineWidth = 2;
      ctx.setLineDash(phase === 'scanning' ? [4, 3] : []);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      // Corner marks
      const cs = 12;
      ctx.strokeStyle = `rgba(0,255,160,${opacity})`;
      ctx.lineWidth = 2.5;
      for (const [ex, ey, dx, dy] of [
        [x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1],
      ] as [number, number, number, number][]) {
        ctx.beginPath();
        ctx.moveTo(ex + dx * cs, ey);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex, ey + dy * cs);
        ctx.stroke();
      }
    }

    // Plate scramble reveal
    if (plate && (phase === 'scanning' || phase === 'recognized')) {
      const displayPlate = phase === 'scanning' ? scramblePlate(plate, t) : plate;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      roundRect(ctx, W / 2 - 90, H - 44, 180, 30, 6);
      ctx.fill();
      ctx.fillStyle = phase === 'recognized' ? '#4ade80' : '#93c5fd';
      ctx.font = `bold ${phase === 'recognized' ? 15 : 13}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(displayPlate, W / 2, H - 24);
      ctx.textAlign = 'left';
    }

    // Status overlay top-left
    const statusMap: Record<ScanPhase, string> = {
      idle: 'ĐANG CHỜ XE VÀO', detecting: 'PHÁT HIỆN PHƯƠNG TIỆN',
      scanning: 'ĐANG QUÉT BIỂN SỐ...', recognized: 'NHẬN DẠNG THÀNH CÔNG',
      verifying: 'XÁC THỰC HỆ THỐNG...', done: 'XÁC NHẬN VÀO BÃI ✓',
      denied: 'TỪ CHỐI — KHÔNG HỢP LỆ ✗',
    };
    const statusColors: Record<ScanPhase, string> = {
      idle: 'rgba(100,160,255,0.85)', detecting: 'rgba(255,210,0,0.9)',
      scanning: 'rgba(0,200,120,0.9)', recognized: 'rgba(0,255,160,0.95)',
      verifying: 'rgba(180,120,255,0.9)', done: 'rgba(74,222,128,1)',
      denied: 'rgba(239,68,68,1)',
    };
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, 10, 8, 240, 24, 5);
    ctx.fill();
    ctx.fillStyle = statusColors[phase];
    ctx.font = 'bold 10px monospace';
    ctx.fillText(statusMap[phase], 18, 25);

    // REC
    if (phase !== 'idle') {
      const pulse = Math.sin(t * 0.12) > 0;
      ctx.fillStyle = pulse ? '#ff3b3b' : 'rgba(255,59,59,0.3)';
      ctx.beginPath();
      ctx.arc(W - 20, 20, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('REC', W - 48, 25);
    }

    // Timestamp
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, W - 134, H - 28, 126, 20, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '9px monospace';
    ctx.fillText(
      new Date().toLocaleString('vi-VN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        day: '2-digit', month: '2-digit', year: 'numeric',
      }),
      W - 130, H - 14
    );

    rafRef.current = requestAnimationFrame(draw);
  }, [phase, plate, box]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [draw]);

  return (
    <canvas
      ref={canvasRef}
      width={460}
      height={240}
      style={{ width: '100%', height: '100%', display: 'block', borderRadius: 10 }}
    />
  );
}

// ═══════════════════════════════════════════════════════
// CAMERA 2 — Overhead (Bird's Eye) Slot Monitor
//
// ITS Thuật toán 3.3.4 — Giám sát tỷ lệ lấp đầy:
//   Mỗi ô được tô màu theo trạng thái thực tế từ API.
//   Khi xe vào (check-in), camera 2 sẽ:
//     1. Zoom vào khu vực chứa slot được đặt
//     2. So sánh vị trí thực tế với vị trí đã phân bổ (Best-Fit)
//     3. Nếu khớp → viền xanh + thông báo "Đúng vị trí"
//     4. Nếu không khớp → viền đỏ + cảnh báo "Sai vị trí"
// ═══════════════════════════════════════════════════════

function OverheadCameraCanvas({
  slots, highlightSlot, overheadPhase,
}: {
  slots: Slot[];
  highlightSlot: string | null;
  overheadPhase: OverheadPhase;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const tRef = useRef<number>(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    tRef.current++;
    const t = tRef.current;

    // Dark asphalt background
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, W, H);

    // Parking lot asphalt texture
    ctx.fillStyle = '#1a2535';
    ctx.fillRect(10, 10, W - 20, H - 20);

    // Road lines
    ctx.strokeStyle = '#f9f871';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2, 10);
    ctx.lineTo(W / 2, H - 10);
    ctx.stroke();
    ctx.setLineDash([]);

    // Group slots by zone for rendering (cumulative Y to prevent zone overlap)
    const zones = Array.from(new Set(slots.map((s) => s.zone)));
    const perRow = 8;
    const slotW = 48, slotH = 32, gapX = 6, gapY = 5;
    const startX = 17;
    let cursorY = 50;

    zones.forEach((zone) => {
      const zoneSlots = slots.filter((s) => s.zone === zone);
      const rows = Math.max(1, Math.ceil(zoneSlots.length / perRow));
      const baseY = cursorY;

      // Zone label
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(startX, baseY - 19, 58, 15);
      ctx.fillStyle = '#d1d5db';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`KHU ${zone}`, startX + 5, baseY - 8);

      zoneSlots.forEach((slot, idx) => {
        const col = idx % perRow;
        const row = Math.floor(idx / perRow);
        const sx = startX + col * (slotW + gapX);
        const sy = baseY + row * (slotH + gapY);
        const isHighlight = slot.code === highlightSlot;

        // Slot color by status (ITS Decision Logic 3.3.5)
        let fillColor = '#1e3a2f'; // free = dark green
        let borderColor = '#16a34a';
        if (slot.status === 'occupied') { fillColor = '#3b1f1f'; borderColor = '#dc2626'; }
        else if (slot.status === 'reserved') { fillColor = '#1e2f4a'; borderColor = '#2563eb'; }

        // Highlight pulsing (overhead detection result)
        if (isHighlight) {
          const pulse = Math.sin(t * 0.15);
          if (overheadPhase === 'match') {
            fillColor = `rgba(22,163,74,${0.5 + pulse * 0.3})`;
            borderColor = '#4ade80';
          } else if (overheadPhase === 'mismatch') {
            fillColor = `rgba(220,38,38,${0.5 + pulse * 0.3})`;
            borderColor = '#f87171';
          } else if (overheadPhase === 'scanning') {
            fillColor = `rgba(234,179,8,${0.3 + pulse * 0.3})`;
            borderColor = '#fde047';
          }
          // Outer glow
          ctx.shadowColor = borderColor;
          ctx.shadowBlur = 10 + pulse * 6;
        }

        // Draw slot rectangle
        ctx.fillStyle = fillColor;
        roundRect(ctx, sx, sy, slotW, slotH, 4);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = isHighlight ? borderColor : borderColor + '88';
        ctx.lineWidth = isHighlight ? 2 : 1;
        ctx.strokeRect(sx + 1, sy + 1, slotW - 2, slotH - 2);

        // Car silhouette for occupied slots
        if (slot.status === 'occupied') {
          ctx.fillStyle = 'rgba(220,38,38,0.4)';
          roundRect(ctx, sx + 8, sy + 10, slotW - 16, slotH - 18, 3);
          ctx.fill();
        }

        // Slot code label
        ctx.fillStyle = isHighlight ? '#ffffff' : '#9ca3af';
        ctx.font = `${isHighlight ? 'bold ' : ''}8px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(slot.code, sx + slotW / 2, sy + slotH - 6);

        // Kind indicator
        if (slot.kind === 'ev') {
          ctx.fillStyle = '#38bdf8';
          ctx.font = '6px sans-serif';
          ctx.fillText('EV', sx + slotW - 10, sy + 9);
        } else if (slot.kind === 'accessible') {
          ctx.fillStyle = '#a78bfa';
          ctx.font = '7px sans-serif';
          ctx.fillText('P', sx + slotW - 8, sy + 9);
        }

        ctx.textAlign = 'left';

        // Scan crosshair on highlighted slot
        if (isHighlight && overheadPhase === 'scanning') {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          const cx = sx + slotW / 2, cy = sy + slotH / 2;
          ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 10); ctx.stroke();
          ctx.setLineDash([]);
        }
      });

      cursorY += rows * (slotH + gapY) + 22;
    });

    // Status overlay
    if (overheadPhase !== 'idle') {
      const ovMsg = overheadPhase === 'scanning'
        ? '🔍 ĐANG KIỂM TRA VỊ TRÍ...'
        : overheadPhase === 'match'
        ? '✅ XE ĐỖ ĐÚNG VỊ TRÍ ĐÃ ĐẶT'
        : '⚠️  XE KHÔNG ĐÚNG VỊ TRÍ ĐÃ ĐẶT';
      const ovColor = overheadPhase === 'match'
        ? 'rgba(74,222,128,0.95)'
        : overheadPhase === 'mismatch'
        ? 'rgba(239,68,68,0.95)'
        : 'rgba(253,224,71,0.95)';

      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      roundRect(ctx, 8, H - 28, W - 16, 20, 5);
      ctx.fill();
      ctx.fillStyle = ovColor;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ovMsg, W / 2, H - 14);
      ctx.textAlign = 'left';
    }

    // Capacity counter top-right (ITS 3.3.4 — Capacity Forecast)
    const freeCount = slots.filter((s) => s.status === 'free').length;
    const occupiedCount = slots.filter((s) => s.status === 'occupied').length;
    const pct = slots.length ? Math.round((occupiedCount / slots.length) * 100) : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, W - 110, 8, 102, 36, 6);
    ctx.fill();
    ctx.fillStyle = freeCount < 5 ? '#f87171' : '#4ade80';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`${freeCount} TRỐNG`, W - 100, 24);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '8px monospace';
    ctx.fillText(`${pct}% LẤP ĐẦY`, W - 100, 38);

    rafRef.current = requestAnimationFrame(draw);
  }, [slots, highlightSlot, overheadPhase]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [draw]);

  return (
    <canvas
      ref={canvasRef}
      width={460}
      height={280}
      style={{ width: '100%', height: '100%', display: 'block', borderRadius: 10 }}
    />
  );
}

// ═══════════════════════════════════════════════════════
// REAL WEBCAM OCR COMPONENT (Camera 1 — real mode)
// ═══════════════════════════════════════════════════════

function WebcamOCR({
  onPlateDetected,
  active,
  onManualOverride,
  onClose,
}: {
  onPlateDetected: (p: string) => void;
  active: boolean;
  onManualOverride?: (raw: string) => void;
  onClose?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const capRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [status, setStatus] = useState<'starting' | 'running' | 'reading' | 'error'>('starting');
  const [lastText, setLastText] = useState('');      // text OCR thô gần nhất
  const [ocrPlate, setOcrPlate] = useState('');      // biển rút ra gần nhất
  const [scanCount, setScanCount] = useState(0);     // số lần đã scan
  const detectedRef = useRef(false);
  const prevPlateRef = useRef('');
  const busyRef = useRef(false);
  const onPlateRef = useRef(onPlateDetected);
  onPlateRef.current = onPlateDetected;

  useEffect(() => {
    if (!active) return;
    detectedRef.current = false;
    prevPlateRef.current = '';
    busyRef.current = false;
    setLastText('');
    setOcrPlate('');
    setScanCount(0);

    navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360, facingMode: 'environment' } })
      .then((stream) => {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setStatus('running');

        // Scan mỗi 1500ms — có khóa busyRef để không chồng chéo tác vụ Tesseract
        intervalRef.current = setInterval(async () => {
          if (detectedRef.current || busyRef.current) return;
          const video = videoRef.current;
          const cap = capRef.current;
          if (!video || !cap || video.readyState < 2) return;

          busyRef.current = true;
          cap.width = video.videoWidth || 640;
          cap.height = video.videoHeight || 360;
          const ctx = cap.getContext('2d');
          if (!ctx) { busyRef.current = false; return; }
          ctx.drawImage(video, 0, 0);

          setStatus('reading');
          try {
            const processed = preprocessCanvas(cap);
            const worker = await getTessWorker();
            const { data } = await worker.recognize(processed);
            const rawText = data.text.trim().replace(/\n/g, ' ');
            setLastText(rawText.slice(0, 80));
            setScanCount((n) => n + 1);
            const plate = extractPlate(rawText);
            if (plate) {
              setOcrPlate(plate);
              // Chỉ tự động xác nhận khi đọc khớp 2 lần liên tiếp để tránh đọc nhầm 1 khung hình nhiễu
              if (prevPlateRef.current === plate) {
                detectedRef.current = true;
                onPlateRef.current(plate);
              } else {
                prevPlateRef.current = plate;
              }
            } else {
              prevPlateRef.current = '';
              setOcrPlate('');
            }
          } catch {
            /* tiếp tục polling */
          } finally {
            busyRef.current = false;
            setStatus('running');
          }
        }, 1500);
      })
      .catch(() => setStatus('error'));

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className="webcam-wrap">
      <video
        ref={videoRef}
        muted
        playsInline
        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10, display: 'block' }}
      />
      <canvas ref={capRef} style={{ display: 'none' }} />

      {/* Guide overlay — khung xanh để người dùng căn biển số vào */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          border: '2px solid #22c55e', borderRadius: 8,
          width: '70%', height: '35%',
          boxShadow: '0 0 0 2000px rgba(0,0,0,0.3)',
        }} />
      </div>

      {/* Status bar */}
      <div className="webcam-ocr-bar">
        {status === 'reading'
          ? <><Scan size={12} className="spin" /> Đang nhận dạng…</>
          : status === 'error'
          ? <><XCircle size={12} /> Không thể truy cập camera</>
          : <><ScanLine size={12} /> Đặt biển số vào khung xanh</>}
        <span style={{ marginLeft: 'auto', fontSize: 10, color: '#6b7280' }}>#{scanCount}</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(239,68,68,0.85)', color: '#fff', border: 'none',
              borderRadius: 4, padding: '2px 8px', fontSize: 11, cursor: 'pointer',
            }}
          >
            Đóng
          </button>
        )}
      </div>

      {/* OCR result bar — hiện kết quả thô để người dùng biết đang đọc gì */}
      {lastText && (
        <div style={{
          position: 'absolute', bottom: 36, left: 0, right: 0,
          background: 'rgba(0,0,0,0.78)', padding: '5px 10px',
          fontSize: 11, color: '#d1fae5', fontFamily: 'monospace',
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        }}>
          <span style={{ color: '#6b7280' }}>OCR:</span>
          <span>{lastText.slice(0, 60)}</span>
          {ocrPlate && (
            <button
              type="button"
              onClick={() => { detectedRef.current = true; onPlateRef.current(ocrPlate); }}
              style={{
                background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4,
                padding: '2px 8px', fontWeight: 700, fontSize: 12, cursor: 'pointer',
              }}
            >
              Quét: {ocrPlate}
            </button>
          )}
          {/* Nút dùng kết quả thủ công nếu có text nhưng không rút được biển */}
          {!ocrPlate && lastText.length > 2 && onManualOverride && (
            <button
              type="button"
              onClick={() => onManualOverride(lastText)}
              style={{
                background: '#2563eb', color: '#fff', border: 'none',
                borderRadius: 4, padding: '2px 8px', fontSize: 11,
                cursor: 'pointer', marginLeft: 'auto',
              }}
            >
              Dùng kết quả này
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════

function drawCarSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  bodyColor: string, roofColor: string
) {
  ctx.fillStyle = bodyColor;
  roundRect(ctx, x, y + h * 0.38, w, h * 0.62, 6);
  ctx.fill();
  ctx.fillStyle = roofColor;
  roundRect(ctx, x + w * 0.18, y, w * 0.64, h * 0.52, 5);
  ctx.fill();
  ctx.fillStyle = '#0a1220';
  for (const wx of [x + w * 0.18, x + w * 0.72]) {
    ctx.beginPath();
    ctx.ellipse(wx, y + h, w * 0.11, h * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function scramblePlate(plate: string, t: number): string {
  return plate.split('').map((ch, i) => {
    if (ch === '-' || ch === ' ') return ch;
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return Math.sin(t * 0.3 + i * 2.1) > 0.3 ? ch : alpha[Math.floor(Math.random() * alpha.length)];
  }).join('');
}

// ═══════════════════════════════════════════════════════
// MAIN PANEL COMPONENT
// ═══════════════════════════════════════════════════════

export function CameraSimulationPanel({
  data, act, busy,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
}) {
  // ── Camera 1 (Gate ANPR) state ──
  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [gate, setGate] = useState<'entry' | 'exit'>('entry');
  const [currentPlate, setCurrentPlate] = useState('');
  const [currentSlot, setCurrentSlot] = useState<string | null>(null);
  const [box, setBox] = useState<DetectionBox | null>(null);
  const [camOn, setCamOn] = useState(true);
  const [realCam, setRealCam] = useState(false);
  const [realCamGate, setRealCamGate] = useState<'entry' | 'exit'>('entry');
  const [manualPlateInput, setManualPlateInput] = useState('');
  const [denyMsg, setDenyMsg] = useState('');

  // ── Camera 2 (Overhead) state ──
  const [overheadPhase, setOverheadPhase] = useState<OverheadPhase>('idle');
  const [highlightSlot, setHighlightSlot] = useState<string | null>(null);
  const [overheadMsg, setOverheadMsg] = useState('');

  // ── Shared ──
  const [events, setEvents] = useState<CamEvent[]>([]);
  const [eventCounter, setEventCounter] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * ITS 3.3.1: Danh sách xe đã được phân bổ slot (status = assigned + có slot_code).
   * Đây là đầu vào cho Camera 1 — chỉ những xe này mới được phép vào cổng.
   * Xe chưa qua bước "Xếp chỗ" (pending/waitlisted) → bị từ chối ở cổng.
   */
  const assignedReservations = data.reservations.filter(
    (r) => r.status === 'assigned' && r.slot_code
  );
  const activeSessions = data.sessions.filter((s) => !s.exit_at);

  function clearTimers() {
    if (timerRef.current) clearTimeout(timerRef.current);
  }

  function pushEvent(plate: string, g: 'entry' | 'exit', slot: string | null, result: 'ok' | 'denied', reason?: string) {
    const ev: CamEvent = {
      id: Date.now(),
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      gate: g, plate, slot, result, reason,
    };
    setEvents((prev) => [ev, ...prev.slice(0, 11)]);
    setEventCounter((n) => n + 1);
  }

  /**
   * ITS Decision Logic (Thuật toán 3.3.5):
   *   - Xe vào: chỉ được vào nếu status === 'assigned' (đã được Best-Fit phân bổ)
   *   - Xe ra: chỉ được ra nếu có session đang mở (checked_in)
   *   - Mọi trường hợp khác → DENY (TTL Expiry 3.3.2: lượt hết hạn hoặc chưa phân bổ)
   *
   * Sau khi gate ANPR xác nhận, Camera 2 (overhead) kích hoạt:
   *   - Quét từ trên xuống ô được đặt
   *   - Nếu slot_code khớp reservation → "match" (xanh)
   *   - Nếu không khớp hoặc sai khu → "mismatch" (đỏ)
   */
  const startScan = useCallback(
    (chosenGate: 'entry' | 'exit', manualPlate?: string) => {
      if (phase !== 'idle') return;
      clearTimers();

      let plate = manualPlate ?? '';
      let reservationId: number | null = null;
      let sessionId: number | null = null;
      let slot: string | null = null;
      let willSucceed = false;
      let denyReason = '';

      if (chosenGate === 'entry') {
        // ITS 3.3.1: Chỉ nhận xe nếu đã được phân bổ slot (status = assigned)
        // Normalize biển số: bỏ dấu gạch/khoảng trắng + uppercase để so sánh mềm
        const normInput = manualPlate ? manualPlate.toUpperCase().replace(/[\s\-\.]/g, '') : '';
        const matched = assignedReservations.find((r) => {
          if (!manualPlate) return true; // quét ngẫu nhiên → lấy bất kỳ
          if (!normInput) return false;
          const normDB = r.plate.toUpperCase().replace(/[\s\-\.]/g, '');
          return (
            normDB === normInput ||
            (normInput.length >= 3 && (normDB.includes(normInput) || normInput.includes(normDB)))
          );
        });
        if (matched) {
          plate = matched.plate;
          reservationId = matched.id;
          slot = matched.slot_code;
          willSucceed = true;
        } else {
          plate = manualPlate || randomPlate();
          // ITS 3.3.2: Lý do từ chối (TTL Expiry / chưa được phân bổ)
          const anyReserv = data.reservations.find((r) => {
            if (!manualPlate || !normInput) return false;
            const normDB = r.plate.toUpperCase().replace(/[\s\-\.]/g, '');
            return normDB === normInput;
          });
          denyReason = anyReserv
            ? `Trạng thái: ${anyReserv.status === 'pending' ? 'Chờ xếp chỗ' : anyReserv.status === 'expired' ? 'Quá hạn 15p (TTL)' : anyReserv.status}`
            : 'Biển số chưa có lịch đặt chỗ trong hệ thống';
          willSucceed = false;
        }
      } else {
        // ITS 3.3.2: Xe ra — tìm phiên đang mở (checked_in), so khớp mềm
        const normInput = manualPlate ? manualPlate.toUpperCase().replace(/[\s\-\.]/g, '') : '';
        const matched = activeSessions.find((s) => {
          if (!manualPlate) return true;
          if (!normInput) return false;
          const normDB = s.plate.toUpperCase().replace(/[\s\-\.]/g, '');
          return (
            normDB === normInput ||
            (normInput.length >= 3 && (normDB.includes(normInput) || normInput.includes(normDB)))
          );
        });
        if (matched) {
          plate = matched.plate;
          sessionId = matched.id;
          slot = matched.slot_code;
          willSucceed = true;
        } else {
          plate = manualPlate || randomPlate();
          denyReason = 'Không tìm thấy phiên gửi xe đang mở';
          willSucceed = false;
        }
      }

      setGate(chosenGate);
      setCurrentPlate(plate);
      setCurrentSlot(slot);
      setDenyMsg(denyReason);
      setOverheadPhase('idle');
      setHighlightSlot(null);
      setOverheadMsg('');

      setPhase('detecting');
      setBox({ x: 120, y: 55, w: 220, h: 130, opacity: 0.4 });

      timerRef.current = setTimeout(() => {
        setPhase('scanning');
        setBox({ x: 110, y: 50, w: 230, h: 135, opacity: 0.9 });

        timerRef.current = setTimeout(() => {
          setPhase('recognized');

          timerRef.current = setTimeout(() => {
            setPhase('verifying');

            // === Camera 2: Overhead bắt đầu quét ===
            if (slot) {
              setHighlightSlot(slot);
              setOverheadPhase('scanning');
            }

            timerRef.current = setTimeout(async () => {
              if (willSucceed) {
                setPhase('done');
                pushEvent(plate, chosenGate, slot, 'ok');

                // Camera 2: Kết quả xác nhận
                // ITS 3.3.1: slot đã phân bổ bởi Best-Fit → luôn match khi xe đúng
                if (slot) {
                  timerRef.current = setTimeout(() => {
                    setOverheadPhase('match');
                    setOverheadMsg(`Xe ${plate} đỗ đúng ô ${slot} ✓`);
                  }, 400);
                }

                try {
                  if (chosenGate === 'entry' && reservationId) {
                    await act('/sessions/check-in/' + reservationId);
                  } else if (chosenGate === 'exit' && sessionId) {
                    await act('/sessions/' + sessionId + '/check-out');
                  }
                } catch { /* handled by parent */ }
              } else {
                setPhase('denied');
                pushEvent(plate, chosenGate, null, 'denied', denyReason);
                // Camera 2: mismatch / slot không tìm thấy
                if (slot) {
                  setOverheadPhase('mismatch');
                  setOverheadMsg(`Từ chối — ${denyReason}`);
                }
              }

              timerRef.current = setTimeout(() => {
                setPhase('idle');
                setBox(null);
                setCurrentPlate('');
                setCurrentSlot(null);
                setOverheadPhase('idle');
                setHighlightSlot(null);
                setOverheadMsg('');
              }, 3000);
            }, 1200);
          }, 900);
        }, 1800);
      }, 1000);
    },
    [phase, assignedReservations, activeSessions, act, data.reservations]
  );

  const handleRealPlate = useCallback(
    (plate: string) => { setRealCam(false); startScan(realCamGate, plate); },
    [realCamGate, startScan]
  );

  useEffect(() => () => clearTimers(), []);

  const isRunning = phase !== 'idle';

  return (
    <article className="panel cam-panel">
      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="panelhead" style={{ marginBottom: 14 }}>
        <div>
          <h2>Hệ thống Camera Giám sát ITS</h2>
          <p>
            Camera 1: ANPR cổng vào/ra · Camera 2: Kiểm tra vị trí trên cao ·
            ITS Thuật toán 3.3.1–3.3.5
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={`cam-status-pill ${camOn ? 'online' : 'offline'}`}>
            {camOn ? <><Camera size={12} /> Trực tuyến</> : <><CameraOff size={12} /> Tắt</>}
          </span>
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={() => { setCamOn((v) => !v); setPhase('idle'); setBox(null); setRealCam(false); }}
          >
            {camOn ? <CameraOff size={14} /> : <Camera size={14} />}
            {camOn ? ' Tắt camera' : ' Bật camera'}
          </button>
        </div>
      </div>

      {/* ── Dual Camera Layout ────────────────────────────────────── */}
      <div className="dual-cam-grid">

        {/* ── CAMERA 1: Gate ANPR ─────────────────────── */}
        <div className="dual-cam-col">
          <div className="cam-col-header gate">
            <Camera size={13} />
            <span>Camera 1 — Cổng {gate === 'entry' ? 'VÀO' : 'RA'}</span>
            <span className="cam-col-sub">ANPR · Nhận diện biển số</span>
          </div>

          <div className="cam-feed-wrap">
            {camOn ? (
              realCam
                ? <WebcamOCR
                    active={realCam}
                    onPlateDetected={handleRealPlate}
                    onClose={() => setRealCam(false)}
                    onManualOverride={(raw) => {
                      // Người dùng bấm "Dùng kết quả này" từ OCR raw → paste vào ô nhập thủ công
                      const cleaned = raw.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 12);
                      setManualPlateInput(cleaned);
                      setRealCam(false);
                    }}
                  />
                : <GateCameraCanvas phase={phase} plate={currentPlate} box={box} />
            ) : (
              <div className="cam-offline"><CameraOff size={36} /><span>Luồng hình ảnh đã tắt</span></div>
            )}

            <div className="cam-gate-badge">
              {gate === 'entry' ? '📥 Cổng VÀO' : '📤 Cổng RA'}
            </div>

            {isRunning && (
              <div className={`cam-phase-badge ${phase}`}>
                {phase === 'detecting' && <><ScanLine size={12} /> Phát hiện phương tiện…</>}
                {phase === 'scanning' && <><ScanLine size={12} className="spin" /> Quét biển số (ANPR)…</>}
                {phase === 'recognized' && <><CheckCircle2 size={12} /> Nhận dạng: <b>{currentPlate}</b></>}
                {phase === 'verifying' && <><ShieldCheck size={12} /> Xác thực trong hệ thống…</>}
                {phase === 'done' && <><CheckCircle2 size={12} /> {gate === 'entry' ? 'Xác nhận vào bãi' : 'Xác nhận ra bãi'} · Ô {currentSlot || '—'}</>}
                {phase === 'denied' && <><XCircle size={12} /> Từ chối — {denyMsg || 'Không có đặt chỗ hợp lệ'}</>}
              </div>
            )}
          </div>

          {/* Gate Controls */}
          <div className="cam-controls-compact">
            {/* Entry controls */}
            <div className="cam-ctrl-section">
              <div className="cam-ctrl-title"><Camera size={13} /> Xe vào bãi</div>
              {assignedReservations.length > 0 ? (
                <div className="cam-vehicle-list">
                  {assignedReservations.slice(0, 4).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="cam-vehicle-row"
                      disabled={isRunning || busy || !camOn}
                      onClick={() => startScan('entry', r.plate)}
                    >
                      <span className="plate" style={{ fontSize: 11 }}>{r.plate}</span>
                      <span className="cam-slot-badge">Ô {r.slot_code}</span>
                      <span className="badge pending" style={{ fontSize: 10 }}>Chưa vào</span>
                      <CheckCircle2 size={13} color="#169c6c" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="cam-empty-hint">
                  <TriangleAlert size={13} /> Chạy xếp chỗ trước để xe được phân bổ slot.
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="primary cam-scan-btn" disabled={isRunning || !camOn} onClick={() => startScan('entry')}>
                  <ScanLine size={14} /> Quét ngẫu nhiên
                </button>
                <button
                  type="button"
                  className="cam-scan-btn cam-realcam-btn"
                  disabled={isRunning || !camOn || realCam}
                  onClick={() => { setRealCamGate('entry'); setRealCam(true); }}
                >
                  <Video size={14} /> {realCam && realCamGate === 'entry' ? 'Đang đọc…' : 'Camera thật'}
                </button>
              </div>
            </div>

            {/* Exit controls */}
            <div className="cam-ctrl-section cam-ctrl-exit">
              <div className="cam-ctrl-title cam-ctrl-title--exit"><Camera size={13} /> Xe ra bãi</div>
              {activeSessions.length > 0 ? (
                <div className="cam-vehicle-list">
                  {activeSessions.slice(0, 4).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="cam-vehicle-row cam-vehicle-row--exit"
                      disabled={isRunning || busy || !camOn}
                      onClick={() => startScan('exit', s.plate)}
                    >
                      <span className="plate" style={{ fontSize: 11 }}>{s.plate}</span>
                      <span className="cam-slot-badge cam-slot-badge--exit">Ô {s.slot_code}</span>
                      <span className="badge checked_in" style={{ fontSize: 10 }}>Đang trong bãi</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="cam-empty-hint"><CircleAlert size={13} /> Chưa có xe trong bãi.</div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="cam-scan-btn cam-scan-btn--exit" disabled={isRunning || !camOn} onClick={() => startScan('exit')}>
                  <ScanLine size={14} /> Quét ngẫu nhiên
                </button>
                <button
                  type="button"
                  className="cam-scan-btn cam-realcam-btn cam-realcam-btn--exit"
                  disabled={isRunning || !camOn || realCam}
                  onClick={() => { setRealCamGate('exit'); setRealCam(true); }}
                >
                  <Video size={14} /> {realCam && realCamGate === 'exit' ? 'Đang đọc…' : 'Camera thật'}
                </button>
              </div>
            </div>

            {/* Manual plate input */}
            <div className="cam-manual-input">
              <span>Nhập biển số thủ công:</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  value={manualPlateInput}
                  onChange={(e) => setManualPlateInput(e.target.value.toUpperCase())}
                  placeholder="Nhập biển số..."
                  style={{ flex: 1 }}
                  disabled={isRunning || !camOn}
                />
                <button
                  type="button"
                  className="primary"
                  style={{ padding: '7px 12px', fontSize: 12 }}
                  disabled={isRunning || !camOn || !manualPlateInput.trim()}
                  onClick={() => { startScan('entry', manualPlateInput.trim()); setManualPlateInput(''); }}
                >
                  Vào
                </button>
                <button
                  type="button"
                  className="secondary"
                  style={{ padding: '7px 12px', fontSize: 12 }}
                  disabled={isRunning || !camOn || !manualPlateInput.trim()}
                  onClick={() => { startScan('exit', manualPlateInput.trim()); setManualPlateInput(''); }}
                >
                  Ra
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── CAMERA 2: Overhead Slot Monitor ─────────── */}
        <div className="dual-cam-col">
          <div className="cam-col-header overhead">
            <MapPin size={13} />
            <span>Camera 2 — Góc nhìn trên cao</span>
            <span className="cam-col-sub">Kiểm tra vị trí đỗ xe · ITS 3.3.4</span>
          </div>

          <div className="cam-feed-wrap overhead-feed">
            {camOn ? (
              <OverheadCameraCanvas
                slots={data.slots}
                highlightSlot={highlightSlot}
                overheadPhase={overheadPhase}
              />
            ) : (
              <div className="cam-offline"><CameraOff size={36} /><span>Luồng hình ảnh đã tắt</span></div>
            )}

            {/* Result banner */}
            {overheadPhase === 'match' && (
              <div className="overhead-result match">
                <CheckCircle2 size={16} /> {overheadMsg || 'Xe đỗ đúng vị trí đã đặt'}
              </div>
            )}
            {overheadPhase === 'mismatch' && (
              <div className="overhead-result mismatch">
                <XCircle size={16} /> {overheadMsg || 'Xe không đúng vị trí đã đặt'}
              </div>
            )}
            {overheadPhase === 'scanning' && (
              <div className="overhead-result scanning">
                <ScanLine size={14} className="spin" />
                Đang xác minh vị trí ô {highlightSlot}…
              </div>
            )}
          </div>

          {/* Overhead legend + slot summary */}
          <div className="overhead-legend">
            <div className="overhead-legend-row">
              <span className="oh-dot free" /> Trống ({data.slots.filter(s => s.status === 'free').length})
              <span className="oh-dot reserved" /> Đã đặt ({data.slots.filter(s => s.status === 'reserved').length})
              <span className="oh-dot occupied" /> Có xe ({data.slots.filter(s => s.status === 'occupied').length})
            </div>
            <div className="overhead-info-box">
              <MapPin size={12} />
              {highlightSlot
                ? <>Đang theo dõi ô <b>{highlightSlot}</b> — {overheadPhase === 'idle' ? 'chờ xe vào' : overheadPhase === 'scanning' ? 'đang quét…' : overheadPhase === 'match' ? '✓ Đúng vị trí' : '✗ Sai vị trí'}</>
                : 'Chờ Camera 1 xác nhận xe vào/ra để kiểm tra vị trí'}
            </div>
          </div>
        </div>
      </div>

      {/* ── Event Log ────────────────────────────────────────────── */}
      {events.length > 0 && (
        <div className="cam-eventlog">
          <div className="cam-eventlog-head">
            <ScanLine size={13} /> Nhật ký sự kiện hệ thống ITS
            <span className="cam-eventlog-count">{eventCounter} sự kiện</span>
          </div>
          {events.map((ev) => (
            <div key={ev.id} className={`cam-event-row ${ev.result}`}>
              {ev.result === 'ok'
                ? <CheckCircle2 size={14} className="cam-event-icon ok" />
                : <XCircle size={14} className="cam-event-icon denied" />}
              <span className="cam-event-time">{ev.time}</span>
              <span className={`cam-gate-label ${ev.gate}`}>
                {ev.gate === 'entry' ? 'VÀO' : 'RA'}
              </span>
              <span className="plate" style={{ fontSize: 11 }}>{ev.plate}</span>
              {ev.slot && <span className="cam-slot-badge" style={{ marginLeft: 4 }}>Ô {ev.slot}</span>}
              <span className={`cam-result-label ${ev.result}`}>
                {ev.result === 'ok' ? 'Xác nhận' : 'Từ chối'}
              </span>
              {ev.reason && <span style={{ fontSize: 10, color: '#8494ac', marginLeft: 4 }}>· {ev.reason}</span>}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
