import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  CircleAlert,
  Scan,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  Video,
  XCircle,
} from 'lucide-react';
import type { DashboardData } from '../../App';

// ─── Tesseract lazy import ────────────────────────────────────────────────────
// We load Tesseract.js only when user activates real camera to avoid blocking startup
let tessWorker: import('tesseract.js').Worker | null = null;
let tessReady = false;

async function getTessWorker() {
  if (tessReady && tessWorker) return tessWorker;
  const { createWorker } = await import('tesseract.js');
  tessWorker = await createWorker('eng', 1, {
    logger: () => {},
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js',
    langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core.wasm.js',
  });
  await tessWorker.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
    tessedit_pageseg_mode: '7' as never,
  });
  tessReady = true;
  return tessWorker;
}

// Vietnamese license plate patterns: 51F-12345 / 51F-123456 / 30A-12345B
const PLATE_RE = /\b(\d{2}[A-Z]{1,2}[-\s]?\d{4,5}[A-Z]?)\b/g;

function extractPlate(text: string): string | null {
  const clean = text.toUpperCase().replace(/[^A-Z0-9\-\s]/g, ' ');
  const matches = clean.match(PLATE_RE);
  if (!matches) return null;
  // Normalize: ensure dash present
  const plate = matches[0].replace(/\s/g, '');
  if (plate.length < 7) return null;
  // Insert dash if missing: 51F12345 → 51F-12345
  return plate.includes('-') ? plate : plate.replace(/^(\d{2}[A-Z]{1,2})/, '$1-');
}

// ─── Types ───────────────────────────────────────────────────────────────────

type ScanPhase = 'idle' | 'detecting' | 'scanning' | 'recognized' | 'verifying' | 'done' | 'denied';

type CamEvent = {
  id: number;
  time: string;
  gate: 'entry' | 'exit';
  plate: string;
  slot: string | null;
  result: 'ok' | 'denied';
};

type DetectionBox = { x: number; y: number; w: number; h: number; opacity: number };

// ─── Demo plates pool ─────────────────────────────────────────────────────────

const DEMO_PLATES = [
  '51F-12345', '51G-67890', '51B-11111', '30A-99887',
  '43C-77654', '59P-00234', '61A-55500', '29B-44321',
  '51F-9000', '51F-9001', '51F-9002', '51F-9003',
];

function randomPlate() {
  return DEMO_PLATES[Math.floor(Math.random() * DEMO_PLATES.length)];
}

// ─── Canvas Camera Feed (animated) ───────────────────────────────────────────

function CameraCanvas({
  phase,
  plate,
  box,
}: {
  phase: ScanPhase;
  plate: string;
  box: DetectionBox | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const noiseRef = useRef<number>(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    noiseRef.current += 1;
    const t = noiseRef.current;

    // ─── Background: dark parking lot gradient ──────────────────────────────
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d1824');
    bg.addColorStop(1, '#111f32');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── Parking lane lines ─────────────────────────────────────────────────
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let lx = 0; lx < W; lx += 56) {
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, H);
      ctx.stroke();
    }
    for (let ly = 0; ly < H; ly += 40) {
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(W, ly);
      ctx.stroke();
    }

    // ─── Parked car silhouettes (static bkg cars) ───────────────────────────
    const bgCars = [
      { x: 18, y: 22, w: 70, h: 38, angle: 0 },
      { x: 180, y: 15, w: 70, h: 38, angle: 0 },
      { x: 350, y: 22, w: 70, h: 38, angle: 0 },
      { x: 50, y: H - 60, w: 70, h: 38, angle: 0 },
      { x: 250, y: H - 65, w: 70, h: 38, angle: 0 },
    ];
    for (const c of bgCars) {
      drawCarSilhouette(ctx, c.x, c.y, c.w, c.h, '#1e3049', '#253d5b');
    }

    // ─── Scan overlay (scanline animation) ─────────────────────────────────
    if (phase === 'scanning' || phase === 'detecting') {
      const scanY = ((t * 2.4) % H);
      const scanGrad = ctx.createLinearGradient(0, scanY - 12, 0, scanY + 12);
      scanGrad.addColorStop(0, 'rgba(47,180,255,0)');
      scanGrad.addColorStop(0.5, 'rgba(47,180,255,0.6)');
      scanGrad.addColorStop(1, 'rgba(47,180,255,0)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanY - 12, W, 24);
    }

    // ─── Detection bounding box ─────────────────────────────────────────────
    if (box && box.opacity > 0) {
      const { x, y, w, h, opacity } = box;

      // Corner brackets
      const cornerLen = 16;
      const isOk = phase === 'recognized' || phase === 'done';
      const isDenied = phase === 'denied';
      const boxColor = isDenied
        ? `rgba(255,80,80,${opacity})`
        : isOk
          ? `rgba(50,210,120,${opacity})`
          : `rgba(47,180,255,${opacity})`;

      ctx.strokeStyle = boxColor;
      ctx.lineWidth = 2.5;

      // top-left
      ctx.beginPath(); ctx.moveTo(x, y + cornerLen); ctx.lineTo(x, y); ctx.lineTo(x + cornerLen, y); ctx.stroke();
      // top-right
      ctx.beginPath(); ctx.moveTo(x + w - cornerLen, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + cornerLen); ctx.stroke();
      // bottom-left
      ctx.beginPath(); ctx.moveTo(x, y + h - cornerLen); ctx.lineTo(x, y + h); ctx.lineTo(x + cornerLen, y + h); ctx.stroke();
      // bottom-right
      ctx.beginPath(); ctx.moveTo(x + w - cornerLen, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - cornerLen); ctx.stroke();

      // Semi-transparent fill
      ctx.fillStyle = `rgba(47,120,255,${opacity * 0.07})`;
      ctx.fillRect(x, y, w, h);

      // ─── Main vehicle silhouette inside box ─────────────────────────────
      drawCarSilhouette(ctx, x + 12, y + 10, w - 24, h - 22, '#1e3a5f', '#2d5280');

      // ─── License plate at bottom of box ─────────────────────────────────
      if (phase !== 'idle' && plate) {
        const plateX = x + w / 2 - 42;
        const plateY = y + h - 28;

        // Plate background
        ctx.fillStyle = `rgba(255,245,160,${opacity * 0.95})`;
        roundRect(ctx, plateX, plateY, 84, 20, 4);
        ctx.fill();

        // Plate border
        ctx.strokeStyle = `rgba(60,50,0,${opacity})`;
        ctx.lineWidth = 1;
        roundRect(ctx, plateX, plateY, 84, 20, 4);
        ctx.stroke();

        // Plate text (scrambled while scanning, real when done)
        const displayPlate =
          phase === 'scanning' || phase === 'detecting'
            ? scramblePlate(plate, t)
            : plate;

        ctx.fillStyle = `rgba(10,10,10,${opacity})`;
        ctx.font = `bold ${Math.min(12, 84 / displayPlate.length * 1.6)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayPlate, plateX + 42, plateY + 10);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    }

    // ─── Camera HUD overlays ────────────────────────────────────────────────
    // Vignette
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Status overlay top-left
    const statusText =
      phase === 'idle' ? 'ĐANG CHỜ XE VÀO'
        : phase === 'detecting' ? 'PHÁT HIỆN PHƯƠNG TIỆN...'
          : phase === 'scanning' ? 'ĐANG QUÉT BIỂN SỐ...'
            : phase === 'recognized' ? `ĐÃ NHẬN DẠNG: ${plate}`
              : phase === 'verifying' ? 'KIỂM TRA HỆ THỐNG...'
                : phase === 'done' ? `XÁC NHẬN VÀO BÃI · ${plate}`
                  : `TỪ CHỐI: KHÔNG TÌM THẤY ${plate}`;
    const statusColor = phase === 'denied' ? '#ff5050' : phase === 'done' ? '#2bd48a' : '#2fb4ff';

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    roundRect(ctx, 8, 8, Math.min(W - 16, statusText.length * 7.2 + 20), 26, 6);
    ctx.fill();
    ctx.fillStyle = statusColor;
    ctx.font = 'bold 10px monospace';
    ctx.fillText(statusText, 18, 26);

    // REC indicator top-right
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

    // Timestamp bottom-right
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, W - 130, H - 28, 122, 20, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '9px monospace';
    ctx.fillText(new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }), W - 126, H - 14);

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
      style={{ width: '100%', height: '100%', display: 'block', borderRadius: '10px' }}
    />
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function drawCarSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  bodyColor: string, roofColor: string
) {
  // Body
  ctx.fillStyle = bodyColor;
  roundRect(ctx, x, y + h * 0.38, w, h * 0.62, 6);
  ctx.fill();
  // Roof
  ctx.fillStyle = roofColor;
  roundRect(ctx, x + w * 0.18, y, w * 0.64, h * 0.52, 5);
  ctx.fill();
  // Wheels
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
  return plate
    .split('')
    .map((ch, i) => {
      if (ch === '-' || ch === ' ') return ch;
      const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      return Math.sin(t * 0.3 + i * 2.1) > 0.3 ? ch : alpha[Math.floor(Math.random() * alpha.length)];
    })
    .join('');
}

// ─── Real Webcam + OCR Component ─────────────────────────────────────────────

type WebcamOCRProps = {
  onPlateDetected: (plate: string) => void;
  active: boolean;
};

function WebcamOCR({ onPlateDetected, active }: WebcamOCRProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const capRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [status, setStatus] = useState<'starting' | 'running' | 'reading' | 'error'>('starting');
  const [lastText, setLastText] = useState('');
  const detectedRef = useRef(false);

  useEffect(() => {
    if (!active) return;
    detectedRef.current = false;

    navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360, facingMode: 'environment' } })
      .then((stream) => {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setStatus('running');

        // OCR polling every 1.5s
        intervalRef.current = setInterval(async () => {
          if (detectedRef.current) return;
          const video = videoRef.current;
          const cap = capRef.current;
          if (!video || !cap || video.readyState < 2) return;
          const ctx = cap.getContext('2d');
          if (!ctx) return;
          cap.width = video.videoWidth;
          cap.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          setStatus('reading');
          try {
            const worker = await getTessWorker();
            const { data } = await worker.recognize(cap);
            const plate = extractPlate(data.text);
            setLastText(data.text.trim().slice(0, 60).replace(/\n/g, ' '));
            if (plate) {
              detectedRef.current = true;
              onPlateDetected(plate);
            }
          } catch {
            /* OCR error — keep polling */
          }
          setStatus('running');
        }, 1500);
      })
      .catch(() => setStatus('error'));

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [active, onPlateDetected]);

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
      {/* OCR status bar */}
      <div className="webcam-ocr-bar">
        {status === 'reading' ? (
          <><Scan size={12} className="spin" /> Đang đọc biển số…</>
        ) : status === 'error' ? (
          <><XCircle size={12} /> Không thể truy cập camera máy tính</>
        ) : (
          <><ScanLine size={12} /> Đưa biển số vào khung hình…</>
        )}
        {lastText && status !== 'error' && (
          <span className="webcam-ocr-raw" title={lastText}>OCR: {lastText.slice(0, 30)}{lastText.length > 30 ? '…' : ''}</span>
        )}
      </div>
    </div>
  );
}

// ─── Main Camera Panel Component ─────────────────────────────────────────────

export function CameraSimulationPanel({
  data,
  act,
  busy,
}: {
  data: DashboardData;
  act: (path: string, body?: unknown) => Promise<void>;
  busy: boolean;
}) {
  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [gate, setGate] = useState<'entry' | 'exit'>('entry');
  const [currentPlate, setCurrentPlate] = useState('');
  const [currentSlot, setCurrentSlot] = useState<string | null>(null);
  const [box, setBox] = useState<DetectionBox | null>(null);
  const [events, setEvents] = useState<CamEvent[]>([]);
  const [eventCounter, setEventCounter] = useState(0);
  const [camOn, setCamOn] = useState(true);
  const [realCam, setRealCam] = useState(false);
  const [realCamGate, setRealCamGate] = useState<'entry' | 'exit'>('entry');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const assignedReservations = data.reservations.filter(
    (r) => r.status === 'assigned' && r.slot_code
  );
  const activeSessions = data.sessions.filter((s) => !s.exit_at);

  function clearTimers() {
    if (timerRef.current) clearTimeout(timerRef.current);
  }

  function pushEvent(plate: string, gate: 'entry' | 'exit', slot: string | null, result: 'ok' | 'denied') {
    const ev: CamEvent = {
      id: Date.now(),
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      gate,
      plate,
      slot,
      result,
    };
    setEvents((prev) => [ev, ...prev.slice(0, 11)]);
    setEventCounter((n) => n + 1);
  }

  const startScan = useCallback(
    (chosenGate: 'entry' | 'exit', manualPlate?: string) => {
      if (phase !== 'idle') return;
      clearTimers();

      // Pick plate
      let plate = manualPlate ?? '';
      let reservationId: number | null = null;
      let sessionId: number | null = null;
      let slot: string | null = null;
      let willSucceed = false;

      if (chosenGate === 'entry') {
        // Try to pick a real assigned reservation
        const matched = assignedReservations.find(
          (r) => !manualPlate || r.plate === manualPlate
        );
        if (matched) {
          plate = matched.plate;
          reservationId = matched.id;
          slot = matched.slot_code;
          willSucceed = true;
        } else {
          plate = manualPlate || randomPlate();
          willSucceed = false;
        }
      } else {
        // Pick an active session
        const matched = activeSessions.find(
          (s) => !manualPlate || s.plate === manualPlate
        );
        if (matched) {
          plate = matched.plate;
          sessionId = matched.id;
          slot = matched.slot_code;
          willSucceed = true;
        } else {
          plate = manualPlate || randomPlate();
          willSucceed = false;
        }
      }

      setGate(chosenGate);
      setCurrentPlate(plate);
      setCurrentSlot(slot);

      // Phase 1: detecting
      setPhase('detecting');
      setBox({ x: 120, y: 55, w: 220, h: 130, opacity: 0.4 });

      timerRef.current = setTimeout(() => {
        setPhase('scanning');
        setBox({ x: 110, y: 50, w: 230, h: 135, opacity: 0.9 });

        timerRef.current = setTimeout(() => {
          setPhase('recognized');

          timerRef.current = setTimeout(() => {
            setPhase('verifying');

            timerRef.current = setTimeout(async () => {
              if (willSucceed) {
                setPhase('done');
                pushEvent(plate, chosenGate, slot, 'ok');
                // Call backend
                try {
                  if (chosenGate === 'entry' && reservationId) {
                    await act('/sessions/check-in/' + reservationId);
                  } else if (chosenGate === 'exit' && sessionId) {
                    await act('/sessions/' + sessionId + '/check-out');
                  }
                } catch {/* backend error handled by parent */ }
              } else {
                setPhase('denied');
                pushEvent(plate, chosenGate, null, 'denied');
              }

              timerRef.current = setTimeout(() => {
                setPhase('idle');
                setBox(null);
                setCurrentPlate('');
                setCurrentSlot(null);
              }, 2500);
            }, 1200);
          }, 900);
        }, 1800);
      }, 1000);
    },
    [phase, assignedReservations, activeSessions, act]
  );

  // When real camera OCR detects a plate → trigger ANPR sequence
  const handleRealPlate = useCallback(
    (plate: string) => {
      setRealCam(false);
      startScan(realCamGate, plate);
    },
    [realCamGate, startScan]
  );

  useEffect(() => () => clearTimers(), []);

  const isRunning = phase !== 'idle';

  return (
    <article className="panel cam-panel">
      <div className="panelhead" style={{ marginBottom: 14 }}>
        <div>
          <h2>Camera Giám sát &amp; Nhận diện Biển số</h2>
          <p>ANPR tự động (AI OCR) · Check-in / Check-out theo thời gian thực · Hỗ trợ camera máy tính</p>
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

      <div className="cam-layout">
        {/* ── Camera feed ─────────────────────────────── */}
        <div className="cam-feed-wrap">
          {camOn ? (
            realCam ? (
              <WebcamOCR active={realCam} onPlateDetected={handleRealPlate} />
            ) : (
              <CameraCanvas phase={phase} plate={currentPlate} box={box} />
            )
          ) : (
            <div className="cam-offline">
              <CameraOff size={36} />
              <span>Luồng hình ảnh đã bị tắt</span>
            </div>
          )}

          {/* Gate label */}
          <div className="cam-gate-badge">
            {gate === 'entry' ? '📥 Cổng VÀO' : '📤 Cổng RA'}
          </div>

          {/* Phase overlay badge */}
          {isRunning && (
            <div className={`cam-phase-badge ${phase}`}>
              {phase === 'detecting' && <><ScanLine size={12} /> Phát hiện phương tiện…</>}
              {phase === 'scanning' && <><ScanLine size={12} className="spin" /> Quét biển số (AI OCR)…</>}
              {phase === 'recognized' && <><CheckCircle2 size={12} /> Nhận dạng: <b>{currentPlate}</b></>}
              {phase === 'verifying' && <><ShieldCheck size={12} /> Xác thực trong hệ thống…</>}
              {phase === 'done' && <><CheckCircle2 size={12} /> Xác nhận thành công · Ô {currentSlot || '—'}</>}
              {phase === 'denied' && <><XCircle size={12} /> Không tìm thấy đặt chỗ hợp lệ</>}
            </div>
          )}
        </div>

        {/* ── Control panel ───────────────────────────── */}
        <div className="cam-controls">
          <div className="cam-ctrl-section">
            <div className="cam-ctrl-title">
              <Camera size={14} /> Mô phỏng xe vào bãi
            </div>
            <p className="cam-ctrl-hint">
              Chọn xe có lượt đặt chỗ <b>Đã xếp</b> hoặc bấm quét ngẫu nhiên.
            </p>
            {assignedReservations.length > 0 ? (
              <div className="cam-vehicle-list">
                {assignedReservations.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="cam-vehicle-row"
                    disabled={isRunning || busy || !camOn}
                    onClick={() => startScan('entry', r.plate)}
                  >
                    <span className="plate" style={{ fontSize: 11 }}>{r.plate}</span>
                    <span className="cam-slot-badge">Ô {r.slot_code}</span>
                    <CheckCircle2 size={14} color="#169c6c" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="cam-empty-hint">
                <TriangleAlert size={14} />
                Chưa có lượt xe nào được xếp chỗ. Chạy thuật toán phân bổ trước.
              </div>
            )}
            <button
              type="button"
              className="primary cam-scan-btn"
              disabled={isRunning || !camOn}
              onClick={() => startScan('entry')}
            >
              <ScanLine size={15} /> Quét ngẫu nhiên (Xe vào)
            </button>
            <button
              type="button"
              className="cam-scan-btn cam-realcam-btn"
              disabled={isRunning || !camOn || realCam}
              onClick={() => { setRealCamGate('entry'); setRealCam(true); }}
              title="Bật camera máy tính, đưa tờ giấy ghi biển số vào khung hình để hệ thống tự đọc"
            >
              <Video size={15} /> {realCam && realCamGate === 'entry' ? 'Đang đọc biển số…' : 'Dùng Camera Thật (Xe vào)'}
            </button>
          </div>

          <div className="cam-ctrl-section cam-ctrl-exit">
            <div className="cam-ctrl-title cam-ctrl-title--exit">
              <Camera size={14} /> Mô phỏng xe ra bãi
            </div>
            <p className="cam-ctrl-hint">
              Chọn xe đang gửi hoặc quét ngẫu nhiên xe ra.
            </p>
            {activeSessions.length > 0 ? (
              <div className="cam-vehicle-list">
                {activeSessions.slice(0, 5).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="cam-vehicle-row cam-vehicle-row--exit"
                    disabled={isRunning || busy || !camOn}
                    onClick={() => startScan('exit', s.plate)}
                  >
                    <span className="plate" style={{ fontSize: 11 }}>{s.plate}</span>
                    <span className="cam-slot-badge cam-slot-badge--exit">Ô {s.slot_code}</span>
                    <span style={{ fontSize: 11, color: '#8494ac' }}>
                      {new Date(s.entry_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="cam-empty-hint">
                <CircleAlert size={14} />
                Chưa có xe đang gửi trong bãi.
              </div>
            )}
            <button
              type="button"
              className="cam-scan-btn cam-scan-btn--exit"
              disabled={isRunning || !camOn}
              onClick={() => startScan('exit')}
            >
              <ScanLine size={15} /> Quét ngẫu nhiên (Xe ra)
            </button>
            <button
              type="button"
              className="cam-scan-btn cam-realcam-btn cam-realcam-btn--exit"
              disabled={isRunning || !camOn || realCam}
              onClick={() => { setRealCamGate('exit'); setRealCam(true); }}
              title="Bật camera máy tính, đưa tờ giấy ghi biển số vào khung hình để hệ thống tự đọc"
            >
              <Video size={15} /> {realCam && realCamGate === 'exit' ? 'Đang đọc biển số…' : 'Dùng Camera Thật (Xe ra)'}
            </button>
          </div>
        </div>
      </div>

      {/* ── Event log ─────────────────────────────────────────────────────── */}
      {events.length > 0 && (
        <div className="cam-eventlog">
          <div className="cam-eventlog-head">
            <ScanLine size={13} /> Nhật ký sự kiện camera
            <span className="cam-eventlog-count">{eventCounter} sự kiện</span>
          </div>
          {events.map((ev) => (
            <div key={ev.id} className={`cam-event-row ${ev.result}`}>
              {ev.result === 'ok' ? (
                <CheckCircle2 size={14} className="cam-event-icon ok" />
              ) : (
                <XCircle size={14} className="cam-event-icon denied" />
              )}
              <span className="cam-event-time">{ev.time}</span>
              <span className={`cam-gate-label ${ev.gate}`}>
                {ev.gate === 'entry' ? 'VÀO' : 'RA'}
              </span>
              <span className="plate" style={{ fontSize: 11 }}>{ev.plate}</span>
              {ev.slot && <span className="cam-slot-badge" style={{ marginLeft: 4 }}>Ô {ev.slot}</span>}
              <span className={`cam-result-label ${ev.result}`}>
                {ev.result === 'ok' ? 'Xác nhận' : 'Từ chối'}
              </span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
