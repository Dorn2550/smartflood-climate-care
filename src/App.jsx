/**
 * Thaivivat SmartFlood & Climate Care — Interactive Working Prototype
 * Thaivivat Innovation Camp 5 · "Insurance for a Better Quality of Life"
 *
 * Single-file React app (Tailwind CSS + lucide-react). ไม่ใช้ API ภายนอก — ข้อมูลทั้งหมดเป็นข้อมูลจำลอง
 * ใช้ Simulation Control Panel ปรับค่าฝน / PM2.5 / ตำแหน่งรถ แล้วทุกหน้าจออัปเดตแบบเรียลไทม์
 */
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CloudRain, Wind, Car, ShieldCheck, ShieldAlert, ShieldOff, MapPin, Navigation, SquareParking,
  Timer, Wallet, Bell, Radar, SlidersHorizontal, ChevronRight, Check, X, Loader2, Banknote, Gift,
  Droplets, Building2, Info, TrendingUp, TrendingDown, Minus, RotateCcw, Layers, CalendarDays,
  BadgeCheck, Satellite, ChevronDown, Signal, Wifi, BatteryFull, Sparkles, CircleAlert, Zap, Gauge,
  HeartPulse, Route,
} from 'lucide-react';

/* ============================================================
 * 1) RISK MODEL — AI Spatio-Temporal Risk Score + Parametric Trigger
 * ============================================================ */
export const CFG = {
  DRAIN_CAP: 60,      // mm/ชม. — ความสามารถระบายน้ำโดยประมาณของ กทม.
  RAIN_TRIGGER: 80,   // mm/ชม. — เกณฑ์ Parametric น้ำท่วมขัง
  PM_TRIGGER: 75,     // µg/m³ — ระดับสีแดงของ คพ. (75.1 ขึ้นไป)
  DWELL_MIN: 30,      // นาที — รถต้องอยู่ในโซนแดงต่อเนื่อง
  DUST_HOURS: 6,      // ชม. — ผู้ใช้อยู่ในเขตฝุ่นสีแดงต่อเนื่อง
  FLOOD_PAY: 1500,
  DUST_PAY: 500,
  DAILY: 19,
  WATCH: 40,
  DANGER: 70,
  REWARD: 150,
};
const V_RISK = 0.9;   // ดัชนีความเปราะบางเชิงพื้นที่ของจุดจอดเดิม (ที่ลุ่มต่ำ + สถิติท่วมซ้ำ)
const V_SAFE = 0.1;   // อาคารจอดรถชั้นสูง

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** FloodScore(x,t) = 100 × min(1, 0.50·R/100 + 0.20·Overload + 0.30·V) */
export function floodScore(R, V) {
  const overload = clamp((R - 30) / CFG.DRAIN_CAP, 0, 1);
  return Math.round(100 * clamp(0.5 * (R / 100) + 0.2 * overload + 0.3 * V, 0, 1));
}
/** DustScore เทียบแถบสีของ คพ.: ≤37.5 → 0–39, 37.6–75 → 40–70, >75 → 70–100 */
export function dustScore(pm) {
  if (pm <= 37.5) return Math.round((pm / 37.5) * 39);
  if (pm <= 75) return Math.round(40 + ((pm - 37.5) / 37.5) * 30);
  return Math.round(clamp(70 + ((pm - 75) / 75) * 30, 0, 100));
}
export const waterCm = (R, V) => Math.round(Math.max(0, R - 25) * 0.55 * V);
export const levelOf = (s) => (s >= CFG.DANGER ? 'danger' : s >= CFG.WATCH ? 'watch' : 'safe');

const TREND = {
  up: [1, 1.5, 2, 2.5, 2.7, 2.4, 1.9],
  flat: [1, 1.05, 1, 0.95, 0.9, 0.85, 0.8],
  down: [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.15],
};
/** Nowcast 0–3 ชม. ทุก 30 นาที */
export function forecast(R, trend, V) {
  return TREND[trend].map((f, i) => {
    const r = Math.min(120, Math.round(R * f));
    return { t: i * 30, r, s: floodScore(r, V) };
  });
}
/** นาทีจนกว่าคะแนนจะแตะ 70 (อันตราย) — null = ไม่ถึงใน 3 ชม. */
export function minutesToDanger(fc) {
  if (fc[0].s >= CFG.DANGER) return 0;
  for (let i = 1; i < fc.length; i++) {
    if (fc[i].s >= CFG.DANGER) {
      const a = fc[i - 1], b = fc[i];
      return Math.round(a.t + (30 * (CFG.DANGER - a.s)) / (b.s - a.s));
    }
  }
  return null;
}
const PM_BANDS = [
  { max: 15, label: 'ดีมาก', c: '#3BA7E5' },
  { max: 25, label: 'ดี', c: '#00A651' },
  { max: 37.5, label: 'ปานกลาง', c: '#E2B100' },
  { max: 75, label: 'เริ่มมีผลต่อสุขภาพ', c: '#F08C00' },
  { max: Infinity, label: 'มีผลต่อสุขภาพ', c: '#EF4444' },
];
const pmBand = (pm) => PM_BANDS.find((b) => pm <= b.max);

/* ============================================================
 * 2) MAP DATA (จำลอง)
 * ============================================================ */
const CAR_RISK = { x: 150, y: 184 };
const ZONES = [
  { id: 'a', name: 'ซอยลุ่มต่ำ — จุดจอดรถของคุณ', x: 150, y: 178, r: 64, v: 0.9 },
  { id: 'b', name: 'ถนนเลียบคลอง', x: 240, y: 120, r: 48, v: 0.75 },
  { id: 'c', name: 'ทางลอดใต้สะพาน', x: 74, y: 240, r: 40, v: 0.8 },
  { id: 'd', name: 'ย่านที่ดอน', x: 292, y: 252, r: 40, v: 0.15 },
];
const SAFE = [
  { id: 'p3', name: 'อาคารจอดรถ สถานีรถไฟฟ้า', x: 58, y: 92, slots: 34, floors: 'ชั้น 3–5', h: 9 },
  { id: 'p1', name: 'อาคารจอดรถ ศูนย์การค้าพันธมิตร', x: 262, y: 56, slots: 128, floors: 'ชั้น 4–7', h: 12 },
  { id: 'p2', name: 'ลานจอดอาคารสำนักงานพันธมิตร', x: 314, y: 194, slots: 46, floors: 'ชั้น 2–4', h: 7 },
];
const distKm = (s) => Math.hypot(s.x - CAR_RISK.x, s.y - CAR_RISK.y) / 100;

/* ============================================================
 * 3) THEME
 * ============================================================ */
const LV = {
  safe: { c: '#00A651', bg: 'bg-tv-green', fg: 'text-white', soft: 'bg-emerald-50', text: 'text-tv-green', label: 'ปลอดภัย' },
  watch: { c: '#FFB800', bg: 'bg-tv-amber', fg: 'text-tv-ink', soft: 'bg-amber-50', text: 'text-amber-600', label: 'เฝ้าระวัง' },
  danger: { c: '#EF4444', bg: 'bg-tv-red', fg: 'text-white', soft: 'bg-red-50', text: 'text-tv-red', label: 'อันตราย' },
};
const baht = (n) => '฿' + n.toLocaleString('th-TH');
const pad = (n) => String(n).padStart(2, '0');
const fmtCountdown = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
const thTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/* ============================================================
 * 4) HOOKS
 * ============================================================ */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Parametric claim state machine: idle → verifying → approved → paid (หรือ void) */
function useClaim({ met, reason, onPaid, resetWhen, speed = 2.5 }) {
  const [c, setC] = useState({ status: 'idle', p: 0 });
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;
  const reasonRef = useRef(reason);
  reasonRef.current = reason;

  useEffect(() => {
    if ((c.status === 'idle' || c.status === 'void') && met) setC({ status: 'verifying', p: 0 });
  }, [met, c.status]);

  useEffect(() => {
    if (c.status !== 'verifying') return;
    if (!met) {
      setC((s) => ({ ...s, status: 'void', reason: reasonRef.current }));
      return;
    }
    const id = setInterval(() => {
      setC((s) => {
        if (s.status !== 'verifying') return s;
        const p = s.p + speed;
        return p >= 100
          ? { ...s, p: 100, status: 'approved', tx: 'TV-SF-' + Math.floor(100000 + Math.random() * 899999) }
          : { ...s, p };
      });
    }, 100);
    return () => clearInterval(id);
  }, [c.status, met, speed]);

  useEffect(() => {
    if (c.status !== 'approved') return;
    const id = setTimeout(() => setC((s) => ({ ...s, status: 'paid', at: Date.now() })), 1600);
    return () => clearTimeout(id);
  }, [c.status]);

  useEffect(() => {
    if (c.status === 'paid') paidRef.current && paidRef.current(c);
  }, [c.status]); // eslint-disable-line

  useEffect(() => {
    if (resetWhen && (c.status === 'paid' || c.status === 'void')) setC({ status: 'idle', p: 0 });
  }, [resetWhen, c.status]);

  const reset = useCallback(() => setC({ status: 'idle', p: 0 }), []);
  return [c, reset];
}

/* ============================================================
 * 5) RADAR MAP (Interactive SVG)
 * ============================================================ */
function RiskMap({ rain, pm, layer, car, carLevel, selectedSafe, onSelectSafe, zone, onZone, route, height = 280 }) {
  const rainOp = clamp(rain / 140, 0, 0.75);
  const dustOp = clamp((pm - 20) / 260, 0, 0.55);
  const showFlood = layer !== 'dust';
  const showDust = layer !== 'flood';
  const sel = SAFE.find((s) => s.id === selectedSafe);
  return (
    <svg viewBox="0 0 360 300" className="w-full block rounded-2xl" style={{ height }} role="img" aria-label="แผนที่เรดาร์ความเสี่ยงรอบตัวคุณ">
      <defs>
        {ZONES.map((z) => {
          const s = floodScore(rain, z.v);
          const c = LV[levelOf(s)].c;
          return (
            <radialGradient key={z.id} id={'hz' + z.id}>
              <stop offset="0%" stopColor={c} stopOpacity={0.25 + (s / 100) * 0.6} />
              <stop offset="60%" stopColor={c} stopOpacity={0.12 + (s / 100) * 0.3} />
              <stop offset="100%" stopColor={c} stopOpacity="0" />
            </radialGradient>
          );
        })}
        <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#00A651" stopOpacity="0" />
          <stop offset="100%" stopColor="#00A651" stopOpacity="0.35" />
        </linearGradient>
        <pattern id="rainPat" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
          <line x1="7" y1="0" x2="7" y2="7" stroke="#2F6FB0" strokeWidth="1.2" strokeLinecap="round" />
        </pattern>
        <filter id="blur8"><feGaussianBlur stdDeviation="10" /></filter>
        <clipPath id="mapClip"><rect width="360" height="300" rx="16" /></clipPath>
      </defs>
      <g clipPath="url(#mapClip)">
        {/* land + blocks */}
        <rect width="360" height="300" fill="#E9F1EA" />
        {[...Array(6)].map((_, i) =>
          [...Array(5)].map((__, j) => (
            <rect key={i + '-' + j} x={8 + i * 60} y={8 + j * 60} width="44" height="44" rx="6" fill="#DCE7DE" />
          ))
        )}
        {/* roads */}
        <g stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round">
          {[0, 1, 2, 3, 4, 5].map((i) => <line key={'v' + i} x1={56 + i * 60} y1="0" x2={56 + i * 60} y2="300" />)}
          {[0, 1, 2, 3, 4].map((i) => <line key={'h' + i} x1="0" y1={56 + i * 60} x2="360" y2={56 + i * 60} />)}
        </g>
        <path d="M0 300 L360 20" stroke="#FFF4D6" strokeWidth="10" />
        {/* river / canal */}
        <path d="M205 -10 C 230 60, 300 90, 268 150 S 230 240, 300 310" stroke="#A9D6F2" strokeWidth="16" fill="none" />
        <text x="292" y="296" fontSize="9" fill="#3E7FAE">คลอง</text>

        {/* flood heat */}
        {showFlood && ZONES.map((z) => (
          <circle key={z.id} cx={z.x} cy={z.y} r={z.r * (0.75 + (rain / 120) * 0.6)} fill={`url(#hz${z.id})`}
            className="cursor-pointer" onClick={() => onZone && onZone(z.id === zone ? null : z.id)} />
        ))}
        {showFlood && rain >= 60 && (
          <g>
            {[0, 1, 2].map((i) => (
              <circle key={i} cx={ZONES[0].x} cy={ZONES[0].y} r="10" fill="none" stroke="#2F6FB0" strokeWidth="1.5" className="ripple" style={{ animationDelay: i * 0.8 + 's' }} />
            ))}
          </g>
        )}
        {/* rain streaks */}
        {rain > 3 && (
          <g style={{ opacity: rainOp }} pointerEvents="none">
            <rect x="-40" y="-60" width="440" height="420" fill="url(#rainPat)" className="rainfall" />
          </g>
        )}
        {/* dust haze */}
        {showDust && (
          <g pointerEvents="none" style={{ opacity: dustOp }}>
            <rect width="360" height="300" fill="#9C8A66" />
            <circle cx="90" cy="70" r="60" fill="#7D6B4A" filter="url(#blur8)" className="drift" />
            <circle cx="270" cy="230" r="70" fill="#7D6B4A" filter="url(#blur8)" className="drift2" />
          </g>
        )}

        {/* route */}
        {route && sel && (
          <path d={`M${CAR_RISK.x} ${CAR_RISK.y} L${CAR_RISK.x} ${sel.y < CAR_RISK.y ? 116 : 236} L${sel.x} ${sel.y < CAR_RISK.y ? 116 : 236} L${sel.x} ${sel.y}`}
            fill="none" stroke="#00A651" strokeWidth="4" strokeDasharray="2 7" strokeLinecap="round" className="dash" />
        )}

        {/* safe zones */}
        {SAFE.map((s) => {
          const on = s.id === selectedSafe;
          return (
            <g key={s.id} transform={`translate(${s.x} ${s.y})`} className="cursor-pointer" onClick={() => onSelectSafe && onSelectSafe(s.id)}>
              <circle r="22" fill="transparent" />
              <rect x="-13" y="-13" width="26" height="26" rx="7" fill={on ? '#00A651' : '#FFFFFF'} stroke="#00A651" strokeWidth="2" />
              <text x="0" y="5" textAnchor="middle" fontSize="14" fontWeight="700" fill={on ? '#fff' : '#00A651'}>P</text>
              {on && <g><rect x="-30" y="-33" width="60" height="15" rx="7.5" fill="#fff" opacity=".92" /><text x="0" y="-22" textAnchor="middle" fontSize="9" fontWeight="600" fill="#00733A">สูง {s.h} ม.</text></g>}
            </g>
          );
        })}

        {/* radar rings + sweep around car */}
        <g transform={`translate(${car.x} ${car.y})`} pointerEvents="none">
          <circle r="100" fill="none" stroke="#00A651" strokeOpacity=".35" strokeDasharray="3 5" />
          <circle r="50" fill="none" stroke="#00A651" strokeOpacity=".3" strokeDasharray="3 5" />
          <text x="4" y="-102" fontSize="8.5" fill="#00733A">1 กม.</text>
          <g>
            <path d="M0 0 L100 0 A100 100 0 0 0 70.7 -70.7 Z" fill="url(#sweep)" />
            <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="4s" repeatCount="indefinite" />
          </g>
        </g>
        {/* car */}
        <g transform={`translate(${car.x} ${car.y})`} pointerEvents="none">
          {carLevel !== 'safe' && <circle r="16" fill={LV[carLevel].c} opacity=".35" className="pulse" />}
          <circle r="15" fill="#FFFFFF" stroke={LV[carLevel].c} strokeWidth="3" />
          <Car x={-9} y={-9} width={18} height={18} color="#0F1F17" strokeWidth={2.2} />
        </g>
      </g>
    </svg>
  );
}

/* ============================================================
 * 6) SMALL UI PIECES
 * ============================================================ */
const Card = ({ className = '', children }) => (
  <div className={'bg-white rounded-3xl p-4 shadow-[0_1px_2px_rgba(15,31,23,.06),0_8px_24px_rgba(15,31,23,.06)] ' + className}>{children}</div>
);
const SectionTitle = ({ icon: I, children, right }) => (
  <div className="flex items-center justify-between mb-3">
    <div className="flex items-center gap-2 font-semibold text-[15px] text-tv-ink">{I && <I size={18} className="text-tv-green" />}{children}</div>
    {right}
  </div>
);
const Bar = ({ value, color, className = '' }) => (
  <div className={'h-2 rounded-full bg-slate-100 overflow-hidden ' + className}>
    <div className="h-full rounded-full transition-all duration-500" style={{ width: clamp(value, 0, 100) + '%', background: color }} />
  </div>
);

function ForecastChart({ fc }) {
  const X = (i) => 26 + i * 52;
  const Y = (s) => 118 - s;
  const line = fc.map((p, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(p.s)}`).join(' ');
  const area = `${line} L${X(fc.length - 1)} 118 L${X(0)} 118 Z`;
  const labels = ['ตอนนี้', '+30น.', '+1ชม.', '+1.5', '+2ชม.', '+2.5', '+3ชม.'];
  return (
    <svg viewBox="0 0 360 158" className="w-full block" role="img" aria-label="กราฟพยากรณ์ความเสี่ยงน้ำท่วม 3 ชั่วโมง">
      <defs>
        <linearGradient id="riskGrad" gradientUnits="userSpaceOnUse" x1="0" y1="18" x2="0" y2="118">
          <stop offset="0%" stopColor="#EF4444" /><stop offset="30%" stopColor="#EF4444" />
          <stop offset="30%" stopColor="#FFB800" /><stop offset="60%" stopColor="#FFB800" />
          <stop offset="60%" stopColor="#00A651" /><stop offset="100%" stopColor="#00A651" />
        </linearGradient>
      </defs>
      {fc.map((p, i) => (
        <rect key={i} x={X(i) - 9} y={118 - (p.r / 120) * 60} width="18" height={(p.r / 120) * 60} rx="4" fill="#2F8FD8" opacity=".16" />
      ))}
      <line x1="14" x2="348" y1={Y(70)} y2={Y(70)} stroke="#EF4444" strokeDasharray="4 4" strokeOpacity=".7" />
      <line x1="14" x2="348" y1={Y(40)} y2={Y(40)} stroke="#FFB800" strokeDasharray="4 4" strokeOpacity=".8" />
      <text x="348" y={Y(70) - 4} textAnchor="end" fontSize="9" fill="#C53030">อันตราย 70</text>
      <text x="348" y={Y(40) - 4} textAnchor="end" fontSize="9" fill="#B07D00">เฝ้าระวัง 40</text>
      <path d={area} fill="url(#riskGrad)" opacity=".14" />
      <path d={line} fill="none" stroke="url(#riskGrad)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {fc.map((p, i) => (
        <g key={i}>
          <circle cx={X(i)} cy={Y(p.s)} r={i === 0 ? 5 : 3.5} fill="#fff" stroke={LV[levelOf(p.s)].c} strokeWidth="2.5" />
          <text x={X(i)} y={Y(p.s) - 9} textAnchor="middle" fontSize="10" fontWeight="600" fill="#0F1F17">{p.s}</text>
          <text x={X(i)} y="134" textAnchor="middle" fontSize="9.5" fill="#55645B">{labels[i]}</text>
          <text x={X(i)} y="149" textAnchor="middle" fontSize="9" fill="#2F6FB0">{p.r} mm</text>
        </g>
      ))}
    </svg>
  );
}

/* ============================================================
 * 7) SCREENS
 * ============================================================ */
function RadarScreen(p) {
  const { rain, pm, overall, driver, carFlood, dust, statusTitle, statusSub, active, mode, layer, setLayer, zone, setZone,
    car, fc, points, selectedSafe, setSelectedSafe, inRisk } = p;
  const L = LV[overall];
  const z = ZONES.find((x) => x.id === zone);
  const band = pmBand(pm);
  const ShieldI = mode === 'off' ? ShieldOff : overall === 'safe' ? ShieldCheck : ShieldAlert;
  return (
    <div className="space-y-3">
      <div className={`${L.bg} ${L.fg} rounded-3xl p-4 transition-colors duration-500`}>
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/25 grid place-items-center shrink-0"><ShieldI size={24} /></div>
          <div className="min-w-0">
            <div className="text-[12px] font-medium opacity-90">{L.label} · คะแนนความเสี่ยง {Math.max(carFlood, dust)}/100</div>
            <div className="text-[19px] font-bold leading-tight mt-0.5">{statusTitle}</div>
            <div className="text-[13px] mt-1 opacity-95">{statusSub}</div>
          </div>
        </div>
        <div className="mt-3 flex gap-2 text-[12px]">
          <span className="px-2.5 py-1 rounded-full bg-white/25 flex items-center gap-1"><CloudRain size={13} />{rain} mm/ชม.</span>
          <span className="px-2.5 py-1 rounded-full bg-white/25 flex items-center gap-1"><Wind size={13} />PM2.5 {pm}</span>
          <span className="px-2.5 py-1 rounded-full bg-white/25 flex items-center gap-1">{active ? <Zap size={13} /> : <Minus size={13} />}{active ? 'คุ้มครองอยู่' : 'สแตนด์บาย'}</span>
        </div>
      </div>

      <Card className="!p-3">
        <div className="flex items-center justify-between px-1 pb-2">
          <div className="flex items-center gap-2 font-semibold text-[15px]"><Radar size={18} className="text-tv-green" />เรดาร์ความเสี่ยงรอบตัว</div>
          <div className="flex bg-tv-mist rounded-full p-0.5 text-[12px]">
            {[['both', 'ทั้งหมด'], ['flood', 'น้ำ'], ['dust', 'ฝุ่น']].map(([k, t]) => (
              <button key={k} onClick={() => setLayer(k)} className={`px-2.5 py-1.5 rounded-full ${layer === k ? 'bg-white shadow text-tv-ink font-semibold' : 'text-slate-500'}`}>{t}</button>
            ))}
          </div>
        </div>
        <RiskMap rain={rain} pm={pm} layer={layer} car={car} carLevel={levelOf(carFlood)} selectedSafe={selectedSafe} onSelectSafe={setSelectedSafe} zone={zone} onZone={setZone} />
        <div className="px-1 pt-2 text-[12.5px] text-slate-600 min-h-[38px]">
          {z ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-tv-ink">{z.name}</span>
              <span className={LV[levelOf(floodScore(rain, z.v))].text + ' font-semibold'}>คะแนน {floodScore(rain, z.v)} · น้ำขัง ~{waterCm(rain, z.v)} ซม.</span>
            </div>
          ) : (
            <span className="flex items-center gap-1.5"><Info size={14} />แตะวงสีบนแผนที่เพื่อดูระดับน้ำขังคาดการณ์ · แตะ P เพื่อเลือกจุดจอดปลอดภัย</span>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3.5">
          <div className="flex items-center gap-1.5 text-[12.5px] text-slate-500"><Droplets size={14} className="text-tv-sky" />น้ำท่วมขัง {inRisk ? '(จุดจอดรถ)' : '(Safe Zone)'}</div>
          <div className="flex items-baseline gap-1 mt-1"><span className={`text-[30px] font-bold ${LV[levelOf(carFlood)].text}`}>{carFlood}</span><span className="text-[12px] text-slate-400">/100</span></div>
          <Bar value={carFlood} color={LV[levelOf(carFlood)].c} />
          <div className="text-[11.5px] text-slate-500 mt-1.5">น้ำขังคาดการณ์ ~{waterCm(rain, inRisk ? V_RISK : V_SAFE)} ซม.</div>
        </Card>
        <Card className="!p-3.5">
          <div className="flex items-center gap-1.5 text-[12.5px] text-slate-500"><Wind size={14} style={{ color: band.c }} />ฝุ่น PM2.5</div>
          <div className="flex items-baseline gap-1 mt-1"><span className={`text-[30px] font-bold ${LV[levelOf(dust)].text}`}>{dust}</span><span className="text-[12px] text-slate-400">/100</span></div>
          <Bar value={dust} color={LV[levelOf(dust)].c} />
          <div className="text-[11.5px] mt-1.5" style={{ color: band.c }}>{pm} µg/m³ · {band.label}</div>
        </Card>
      </div>

      <Card>
        <SectionTitle icon={TrendingUp} right={<span className="text-[11.5px] text-slate-400">AI Nowcast · อัปเดตทุก 5 นาที</span>}>พยากรณ์ 3 ชม. ข้างหน้า</SectionTitle>
        <ForecastChart fc={fc} />
        <div className="text-[12px] text-slate-500 mt-1">คะแนนความเสี่ยงน้ำท่วมที่จุดจอดรถของคุณ (เส้น) และปริมาณฝนคาดการณ์ (แท่ง)</div>
      </Card>

      <Card className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 grid place-items-center shrink-0"><Gift size={24} className="text-amber-500" /></div>
        <div className="flex-1 min-w-0">
          <div className="text-[12.5px] text-slate-500">Safe-Driver Points</div>
          <div className="text-[22px] font-bold leading-tight">{points.toLocaleString('th-TH')} <span className="text-[13px] font-medium text-slate-500">แต้ม</span></div>
          <div className="text-[12px] text-tv-green font-medium">≈ ส่วนลดเบี้ยปีหน้า {baht(Math.floor(points / 10))}</div>
        </div>
        <ChevronRight className="text-slate-300" />
      </Card>
    </div>
  );
}

function AlertScreen(p) {
  const { rain, pm, inRisk, floodAtSpot, countdown, mins, selectedSafe, setSelectedSafe, nav, startNav, car, setZone, zone, rewardedNow, dust } = p;
  const lv = levelOf(floodAtSpot);
  const band = pmBand(pm);
  const sel = SAFE.find((s) => s.id === selectedSafe);
  const floodAlert = lv !== 'safe';
  const slotsOf = (s) => Math.max(3, s.slots - Math.round(floodAtSpot * 0.6 * (s.slots / 128)));
  return (
    <div className="space-y-3">
      {floodAlert && inRisk && (
        <div className={`${LV[lv].bg} ${LV[lv].fg} rounded-3xl p-4`}>
          <div className="flex items-center gap-2 text-[13px] font-semibold"><CircleAlert size={18} />{lv === 'danger' ? 'อันตราย — น้ำท่วมขังแล้ว' : 'เตือนภัยล่วงหน้า'}</div>
          {mins === 0 ? (
            <>
              <div className="text-[26px] font-bold leading-tight mt-1">น้ำขัง ~{waterCm(rain, V_RISK)} ซม. รอบรถคุณ</div>
              <div className="text-[13px] mt-1 opacity-95">ย้ายรถทันทีถ้าทางยังสัญจรได้ ระบบกำลังตรวจสอบเงื่อนไขจ่ายชดเชยอัตโนมัติให้</div>
            </>
          ) : (
            <>
              <div className="text-[13px] mt-1 opacity-95">น้ำจะเริ่มท่วมขังที่จุดจอดรถของคุณในอีก</div>
              <div className="text-[40px] font-bold tabular-nums leading-none mt-1 tracking-tight">{mins == null ? '—' : fmtCountdown(countdown)}</div>
              <div className="text-[13px] mt-2 opacity-95">ฝนตอนนี้ {rain} mm/ชม. และกำลังหนักขึ้น เกินกำลังระบายน้ำ ~{CFG.DRAIN_CAP} mm/ชม.</div>
            </>
          )}
        </div>
      )}

      {!inRisk && (
        <div className="bg-tv-green text-white rounded-3xl p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><BadgeCheck size={18} />ย้ายรถสำเร็จ</div>
          <div className="text-[20px] font-bold leading-tight mt-1">รถของคุณอยู่ที่ {sel.name}</div>
          <div className="text-[13px] mt-1 opacity-95">{sel.floors} · สูงจากถนน {sel.h} ม. {rewardedNow ? `· ได้รับ +${CFG.REWARD} Safe-Driver Points แล้ว` : ''}</div>
        </div>
      )}

      {!floodAlert && inRisk && (
        <Card className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 grid place-items-center shrink-0"><ShieldCheck className="text-tv-green" /></div>
          <div>
            <div className="font-semibold">ยังไม่มีการเตือนภัยน้ำท่วม</div>
            <div className="text-[12.5px] text-slate-500">AI เฝ้าดูฝน ระดับน้ำ และพิกัดรถให้ทุก 5 นาที หากเสี่ยงใน 1–2 ชม. จะแจ้งทันที</div>
          </div>
        </Card>
      )}

      <Card className="!p-3">
        <div className="px-1 pb-2 flex items-center gap-2 font-semibold text-[15px]"><Route size={18} className="text-tv-green" />เส้นทางไปจุดจอดปลอดภัย</div>
        <RiskMap rain={rain} pm={pm} layer="flood" car={car} carLevel={levelOf(inRisk ? floodAtSpot : floodScore(rain, V_SAFE))} selectedSafe={selectedSafe}
          onSelectSafe={nav.state === 'nav' ? null : setSelectedSafe} zone={zone} onZone={setZone} route={inRisk} height={230} />
      </Card>

      <Card>
        <SectionTitle icon={SquareParking} right={<span className="text-[11.5px] text-slate-400">ที่ว่างอัปเดตสด</span>}>Safe Zones ใกล้คุณ</SectionTitle>
        <div className="space-y-2">
          {SAFE.map((s) => {
            const on = s.id === selectedSafe;
            const slots = slotsOf(s);
            return (
              <button key={s.id} disabled={nav.state === 'nav' || !inRisk} onClick={() => setSelectedSafe(s.id)}
                className={`w-full text-left flex items-center gap-3 p-3 rounded-2xl border-2 transition ${on ? 'border-tv-green bg-emerald-50/60' : 'border-transparent bg-tv-mist'}`}>
                <div className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${on ? 'bg-tv-green text-white' : 'bg-white text-tv-green'}`}><Building2 size={20} /></div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[14px] truncate">{s.name}</div>
                  <div className="text-[12px] text-slate-500">{distKm(s).toFixed(1)} กม. · ~{Math.round(distKm(s) * 3 + 1)} นาที · {s.floors}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-[17px] font-bold ${slots < 15 ? 'text-tv-red' : 'text-tv-green'}`}>{slots}</div>
                  <div className="text-[11px] text-slate-500">ช่องว่าง</div>
                </div>
              </button>
            );
          })}
        </div>
        {inRisk && (
          nav.state === 'nav' ? (
            <div className="mt-3 rounded-2xl bg-tv-ink text-white p-3.5">
              <div className="flex items-center gap-2 text-[14px] font-semibold"><Loader2 size={16} className="animate-spin" />กำลังนำทางไป {sel.name}</div>
              <Bar value={nav.p} color="#00A651" className="mt-2 !bg-white/15" />
              <div className="text-[12px] opacity-80 mt-1.5">เหลือ {(distKm(sel) * (1 - nav.p / 100)).toFixed(1)} กม. · GPS ยืนยันตำแหน่งเมื่อถึงที่หมาย</div>
            </div>
          ) : (
            <button onClick={startNav} className="mt-3 w-full min-h-[52px] rounded-2xl bg-tv-green text-white font-semibold text-[15px] flex items-center justify-center gap-2 active:scale-[.98] transition shadow-[0_6px_16px_rgba(0,166,81,.35)]">
              <Navigation size={18} />นำทางและย้ายรถไปจุดปลอดภัย
              {floodAlert && <span className="ml-1 px-2 py-0.5 rounded-full bg-white/25 text-[12px]">+{CFG.REWARD} แต้ม</span>}
            </button>
          )
        )}
      </Card>

      {dust >= CFG.WATCH && (
        <Card>
          <SectionTitle icon={Wind} right={<span className="text-[12px] font-semibold px-2.5 py-1 rounded-full text-white" style={{ background: band.c }}>{band.label}</span>}>ฝุ่น PM2.5 {pm} µg/m³</SectionTitle>
          <ul className="text-[13px] text-slate-600 space-y-1.5">
            <li className="flex gap-2"><Check size={16} className="text-tv-green shrink-0 mt-0.5" />ปิดกระจก เปิดแอร์โหมดหมุนเวียนอากาศภายในรถ</li>
            <li className="flex gap-2"><Check size={16} className="text-tv-green shrink-0 mt-0.5" />สวมหน้ากาก N95 เมื่อลงจากรถ เลี่ยงกิจกรรมกลางแจ้ง</li>
            <li className="flex gap-2"><Check size={16} className="text-tv-green shrink-0 mt-0.5" />ถ้าค่าเกิน {CFG.PM_TRIGGER} ต่อเนื่อง {CFG.DUST_HOURS} ชม. รับค่าดูแลสุขภาพ {baht(CFG.DUST_PAY)} อัตโนมัติ</li>
          </ul>
        </Card>
      )}
    </div>
  );
}

function ClaimTimeline({ kind, claim, c1, c1Text, c1Val, c2, c2Text, active, amount }) {
  const st = claim.status;
  const steps = kind === 'flood'
    ? [
        { t: `ตรวจพบฝน ${c1Val} mm/ชม. เกินเกณฑ์ ${CFG.RAIN_TRIGGER}`, d: 'ยืนยันจากเรดาร์กรมอุตุฯ + สถานีวัดฝน IoT 3 จุด' },
        { t: `ยืนยันพิกัดรถอยู่ในพื้นที่สีแดง ${CFG.DWELL_MIN} นาที`, d: 'GPS/Telematics ต่อเนื่อง ไม่ใช้รูปถ่ายหรือเอกสาร' },
        { t: 'อนุมัติอัตโนมัติด้วย Smart Contract', d: 'ผ่าน Dual-Condition ครบ — ไม่ต้องส่งพนักงานสำรวจภัย' },
        { t: `โอนเงินชดเชย ${baht(amount)} เข้าบัญชีแล้ว`, d: 'ค่าล้างรถ/ตรวจเช็กช่วงล่าง · เข้าพร้อมเพย์ที่ผูกไว้' },
      ]
    : [
        { t: `ตรวจพบ PM2.5 ${c1Val} µg/m³ เกินเกณฑ์ ${CFG.PM_TRIGGER}`, d: 'ยืนยันจากสถานีตรวจวัด คพ. + เซนเซอร์ชุมชน' },
        { t: `ยืนยันว่าคุณอยู่ในเขตฝุ่นสีแดง ${CFG.DUST_HOURS} ชม.`, d: 'พิกัดโทรศัพท์ต่อเนื่อง (เดโมเร่งเวลา)' },
        { t: 'อนุมัติอัตโนมัติ', d: 'ไม่ต้องใช้ใบรับรองแพทย์' },
        { t: `โอนค่าดูแลสุขภาพ ${baht(amount)} แล้ว`, d: 'ใช้ซื้อหน้ากาก/ไส้กรองอากาศ/พบแพทย์' },
      ];
  const done = st === 'paid' ? 4 : st === 'approved' ? 3 : st === 'verifying' ? 1 : 0;
  const cur = st === 'verifying' ? 1 : st === 'approved' ? 3 : -1;
  const dwellText = kind === 'flood' ? `${Math.floor((claim.p / 100) * CFG.DWELL_MIN)}/${CFG.DWELL_MIN} นาที` : `${((claim.p / 100) * CFG.DUST_HOURS).toFixed(1)}/${CFG.DUST_HOURS} ชม.`;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {[[c1, c1Text], [c2, c2Text]].map(([ok, t], i) => (
          <div key={i} className={`rounded-2xl p-2.5 text-[12px] leading-snug ${ok ? 'bg-emerald-50 text-emerald-800' : 'bg-tv-mist text-slate-600'}`}>
            <div className="flex items-center gap-1 font-semibold mb-0.5">{ok ? <Check size={14} /> : <X size={14} />}เงื่อนไข {i + 1}</div>{t}
          </div>
        ))}
      </div>
      {!active && <div className="mb-3 rounded-2xl bg-red-50 text-red-700 text-[12.5px] p-2.5 flex gap-2"><ShieldOff size={16} className="shrink-0" />ความคุ้มครองปิดอยู่ — ระบบจะไม่จ่ายแม้ครบเงื่อนไข</div>}
      {st === 'void' && <div className="mb-3 rounded-2xl bg-amber-50 text-amber-800 text-[12.5px] p-2.5 flex gap-2"><Info size={16} className="shrink-0" />{claim.reason}</div>}
      <ol className="relative">
        {steps.map((s, i) => {
          const isDone = i < done && !(i === cur);
          const isCur = i === cur || (st === 'verifying' && i === 1);
          const isFirstDone = st === 'verifying' && i === 0;
          const on = isDone || isFirstDone;
          return (
            <li key={i} className="flex gap-3 pb-3 last:pb-0 relative">
              {i < steps.length - 1 && <span className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${on ? 'bg-tv-green' : 'bg-slate-200'}`} />}
              <span className={`w-7 h-7 rounded-full grid place-items-center shrink-0 z-10 ${on ? 'bg-tv-green text-white' : isCur ? 'bg-tv-amber text-tv-ink' : 'bg-slate-100 text-slate-400'}`}>
                {on ? <Check size={15} strokeWidth={3} /> : isCur ? <Loader2 size={15} className="animate-spin" /> : <span className="text-[12px] font-semibold">{i + 1}</span>}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className={`text-[13.5px] font-semibold ${on || isCur ? 'text-tv-ink' : 'text-slate-400'}`}>{s.t}</div>
                <div className={`text-[12px] ${on || isCur ? 'text-slate-500' : 'text-slate-300'}`}>{s.d}</div>
                {i === 1 && st === 'verifying' && (
                  <div className="mt-1.5"><Bar value={claim.p} color="#FFB800" /><div className="text-[11.5px] text-slate-500 mt-1">อยู่ในพื้นที่แล้ว {dwellText} (เดโมเร่งเวลา)</div></div>
                )}
                {i === 3 && st === 'paid' && <div className="text-[11.5px] text-slate-400 mt-0.5">เลขอ้างอิง {claim.tx} · {thTime(new Date(claim.at))} น.</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PayoutScreen(p) {
  const { rain, pm, inRisk, active, floodClaim, dustClaim, history } = p;
  const total = history.reduce((a, h) => a + h.amount, 0);
  const statusChip = (st) => ({
    idle: ['เฝ้าดูอยู่', 'bg-tv-mist text-slate-600'],
    verifying: ['กำลังตรวจสอบ', 'bg-amber-100 text-amber-800'],
    approved: ['อนุมัติแล้ว', 'bg-emerald-100 text-emerald-800'],
    paid: ['โอนแล้ว', 'bg-tv-green text-white'],
    void: ['ไม่เข้าเงื่อนไข', 'bg-slate-200 text-slate-600'],
  })[st];
  return (
    <div className="space-y-3">
      <div className="rounded-3xl p-4 bg-tv-ink text-white">
        <div className="flex items-center gap-2 text-[13px] opacity-80"><Wallet size={16} />เงินชดเชยอัตโนมัติที่ได้รับปีนี้</div>
        <div className="text-[34px] font-bold leading-tight mt-1 tabular-nums">{baht(total)}</div>
        <div className="text-[12.5px] mt-2 flex flex-wrap gap-x-3 gap-y-1 opacity-90">
          <span className="flex items-center gap-1"><Check size={14} className="text-tv-green" />ไม่ต้องยื่นเอกสาร</span>
          <span className="flex items-center gap-1"><Check size={14} className="text-tv-green" />ไม่ต้องรอพนักงานสำรวจ</span>
          <span className="flex items-center gap-1"><Check size={14} className="text-tv-green" />เงินเข้าในไม่กี่นาที</span>
        </div>
      </div>

      {[
        { k: 'flood', icon: CloudRain, title: 'น้ำท่วมขัง (รถยนต์)', claim: floodClaim, amount: CFG.FLOOD_PAY, c1: rain >= CFG.RAIN_TRIGGER, c1Val: rain,
          c1Text: `ฝน ${rain}/${CFG.RAIN_TRIGGER} mm/ชม.`, c2: inRisk, c2Text: inRisk ? 'รถอยู่ในพื้นที่สีแดง' : 'รถอยู่ใน Safe Zone' },
        { k: 'dust', icon: HeartPulse, title: 'ฝุ่น PM2.5 (สุขภาพ)', claim: dustClaim, amount: CFG.DUST_PAY, c1: pm > CFG.PM_TRIGGER, c1Val: pm,
          c1Text: `PM2.5 ${pm}/${CFG.PM_TRIGGER} µg/m³`, c2: true, c2Text: 'คุณอยู่ในเขตตรวจวัด' },
      ].map((x) => {
        const [chip, cls] = statusChip(x.claim.status);
        return (
          <Card key={x.k}>
            <SectionTitle icon={x.icon} right={<span className={`text-[11.5px] font-semibold px-2.5 py-1 rounded-full ${cls}`}>{chip}</span>}>{x.title} · {baht(x.amount)}</SectionTitle>
            <ClaimTimeline kind={x.k} claim={x.claim} c1={x.c1} c1Text={x.c1Text} c1Val={x.c1Val} c2={x.c2} c2Text={x.c2Text} active={active} amount={x.amount} />
          </Card>
        );
      })}

      <Card>
        <SectionTitle icon={Banknote}>ประวัติการรับเงิน</SectionTitle>
        <div className="divide-y divide-slate-100">
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-3 py-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 grid place-items-center shrink-0">{h.kind === 'flood' ? <CloudRain size={17} className="text-tv-green" /> : <Wind size={17} className="text-tv-green" />}</div>
              <div className="flex-1 min-w-0"><div className="text-[13.5px] font-medium truncate">{h.label}</div><div className="text-[11.5px] text-slate-400">{h.date}</div></div>
              <div className="font-semibold text-tv-green">+{baht(h.amount)}</div>
            </div>
          ))}
        </div>
        <div className="text-[11px] text-slate-400 mt-1">รายการแรกเป็นข้อมูลตัวอย่าง</div>
      </Card>
    </div>
  );
}

function PlanScreen(p) {
  const { mode, setMode, active, activeSince, points, overall } = p;
  const [days, setDays] = useState(45);
  const [pkg, setPkg] = useState('auto');
  const flexi = days * CFG.DAILY;
  const classic = 2900; // สมมติฐานเพื่อเปรียบเทียบ
  const disc = Math.floor(points / 10);
  const flexiNet = Math.max(0, flexi - disc);
  const maxV = Math.max(classic, flexi);
  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle icon={ShieldCheck}>ความคุ้มครองเปิด-ปิด</SectionTitle>
        <div className="grid grid-cols-3 bg-tv-mist rounded-2xl p-1 text-[13.5px]">
          {[['auto', 'อัตโนมัติ'], ['on', 'เปิด'], ['off', 'ปิด']].map(([k, t]) => (
            <button key={k} onClick={() => setMode(k)} className={`min-h-[44px] rounded-xl font-semibold transition ${mode === k ? (k === 'off' ? 'bg-slate-700 text-white' : 'bg-tv-green text-white shadow') : 'text-slate-500'}`}>{t}</button>
          ))}
        </div>
        <div className={`mt-3 rounded-2xl p-3 flex items-center gap-3 ${active ? 'bg-emerald-50' : 'bg-tv-mist'}`}>
          <span className={`w-3 h-3 rounded-full shrink-0 ${active ? 'bg-tv-green animate-pulse' : mode === 'off' ? 'bg-slate-400' : 'bg-tv-amber'}`} />
          <div className="text-[13px]">
            {active
              ? <><b>คุ้มครองอยู่ตอนนี้</b> · {mode === 'auto' ? `เปิดอัตโนมัติเมื่อ ${activeSince} น. เพราะความเสี่ยงสูงขึ้น` : 'เปิดเองทั้งวัน'} · คิด {baht(CFG.DAILY)} วันนี้</>
              : mode === 'off'
                ? <><b>ปิดอยู่</b> · ไม่เสียค่าเบี้ยวันนี้ แต่จะไม่ได้รับเงินชดเชยอัตโนมัติ</>
                : <><b>สแตนด์บาย</b> · ยังไม่คิดเงินวันนี้ ระบบจะเปิดเองเมื่อคะแนนความเสี่ยงถึง {CFG.WATCH}</>}
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle icon={CalendarDays}>เลือกแพ็กเกจ</SectionTitle>
        <div className="space-y-2">
          {[
            { k: 'auto', t: 'Auto-On Climate', price: `${baht(CFG.DAILY)}/วัน`, d: 'จ่ายเฉพาะวันที่ AI ตรวจพบความเสี่ยง', tag: 'แนะนำ' },
            { k: 'daily', t: 'รายวัน เปิดเอง', price: `${baht(CFG.DAILY)}/วัน`, d: 'กดเปิดก่อนออกเดินทาง ปิดเมื่อจอดในที่ปลอดภัย' },
            { k: 'month', t: 'รายเดือนหน้าฝน', price: `${baht(399)}/เดือน`, d: 'คุ้มครองทุกวัน พ.ค.–ต.ค. หรือ ธ.ค.–มี.ค. (ฤดูฝุ่น)' },
          ].map((x) => (
            <button key={x.k} onClick={() => setPkg(x.k)} className={`w-full text-left p-3 rounded-2xl border-2 flex items-center gap-3 ${pkg === x.k ? 'border-tv-green bg-emerald-50/60' : 'border-transparent bg-tv-mist'}`}>
              <span className={`w-5 h-5 rounded-full border-2 grid place-items-center shrink-0 ${pkg === x.k ? 'border-tv-green' : 'border-slate-300'}`}>{pkg === x.k && <span className="w-2.5 h-2.5 rounded-full bg-tv-green" />}</span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-[14px] flex items-center gap-2">{x.t}{x.tag && <span className="text-[10.5px] px-1.5 py-0.5 rounded-md bg-tv-amber text-tv-ink">{x.tag}</span>}</div>
                <div className="text-[12px] text-slate-500">{x.d}</div>
              </div>
              <div className="font-bold text-tv-green text-[14px] shrink-0">{x.price}</div>
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
          {[[CloudRain, `น้ำท่วมขัง ${baht(CFG.FLOOD_PAY)}/ครั้ง`], [HeartPulse, `ฝุ่นสีแดง ${baht(CFG.DUST_PAY)}/ครั้ง`], [Bell, 'เตือนล่วงหน้า 1–2 ชม.'], [Gift, 'สะสมแต้มลดเบี้ย']].map(([I, t], i) => (
            <div key={i} className="flex items-center gap-2 bg-tv-mist rounded-xl p-2"><I size={15} className="text-tv-green shrink-0" />{t}</div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle icon={Gauge}>คุ้มกว่าประกันแบบเดิมแค่ไหน</SectionTitle>
        <label className="text-[13px] text-slate-600 flex justify-between" htmlFor="daysR"><span>วันที่มีความเสี่ยงต่อปี</span><b className="text-tv-ink">{days} วัน</b></label>
        <input id="daysR" type="range" min="10" max="150" value={days} onChange={(e) => setDays(+e.target.value)} className="w-full mt-1 accent-[#00A651] h-8" />
        <div className="space-y-2.5 mt-2">
          <div>
            <div className="flex justify-between text-[13px]"><span>Flexi-Climate (หักแต้มแล้ว)</span><b className="text-tv-green">{baht(flexiNet)}/ปี</b></div>
            <div className="h-3 rounded-full bg-tv-mist mt-1 overflow-hidden"><div className="h-full rounded-full bg-tv-green transition-all" style={{ width: (flexiNet / maxV) * 100 + '%' }} /></div>
          </div>
          <div>
            <div className="flex justify-between text-[13px]"><span>ส่วนเพิ่มคุ้มครองภัยธรรมชาติแบบรายปี</span><b className="text-slate-600">{baht(classic)}/ปี</b></div>
            <div className="h-3 rounded-full bg-tv-mist mt-1 overflow-hidden"><div className="h-full rounded-full bg-slate-400" style={{ width: (classic / maxV) * 100 + '%' }} /></div>
          </div>
        </div>
        <div className={`mt-3 rounded-2xl p-3 text-[13px] ${classic > flexiNet ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
          {classic > flexiNet
            ? <>ประหยัดได้ <b>{baht(classic - flexiNet)}</b> ต่อปี และได้เงินชดเชยเร็วกว่าเคลมแบบเดิม</>
            : <>ถ้าเสี่ยงเกิน {Math.ceil(classic / CFG.DAILY)} วัน/ปี แนะนำแพ็กเกจรายเดือนหน้าฝน</>}
        </div>
        <div className="text-[11px] text-slate-400 mt-2">ราคาแบบเดิมเป็นสมมติฐานเพื่อการเปรียบเทียบในต้นแบบ</div>
      </Card>
    </div>
  );
}

/* ============================================================
 * 8) SIMULATION CONTROL PANEL
 * ============================================================ */
function SimPanel({ s, onPreset, set, scores }) {
  const { rain, pm, inRisk, trend, mode } = s;
  const presetBtn = (k, n, t, icon) => {
    const I = icon;
    return (
      <button key={k} onClick={() => onPreset(k)} className="flex-1 min-h-[56px] rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 p-2 text-left transition">
        <div className="flex items-center gap-1.5 text-[11px] text-white/70"><I size={13} />{n}</div>
        <div className="text-[13px] font-semibold text-white leading-tight">{t}</div>
      </button>
    );
  };
  const overload = clamp((rain - 30) / CFG.DRAIN_CAP, 0, 1);
  const V = inRisk ? V_RISK : V_SAFE;
  return (
    <div className="text-white">
      <div className="text-[12px] text-white/60 mb-2">สถานการณ์ด่วน</div>
      <div className="flex gap-2">
        {presetBtn(1, '1', 'สถานะปกติ', ShieldCheck)}
        {presetBtn(2, '2', 'เตือนภัยล่วงหน้า', Bell)}
        {presetBtn(3, '3', 'น้ำท่วมเกินเกณฑ์', Zap)}
      </div>

      <div className="mt-5">
        <label htmlFor="rainS" className="flex justify-between text-[13px]"><span className="flex items-center gap-1.5"><CloudRain size={15} />ปริมาณน้ำฝน</span><b className="tabular-nums">{rain} mm/ชม.</b></label>
        <input id="rainS" type="range" min="0" max="120" value={rain} onChange={(e) => set.rain(+e.target.value)} className="sim w-full" style={{ '--p': (rain / 120) * 100 + '%' }} />
        <div className="flex justify-between text-[10.5px] text-white/50"><span>0</span><span>ระบายได้ {CFG.DRAIN_CAP}</span><span>Trigger {CFG.RAIN_TRIGGER}</span><span>120</span></div>
      </div>
      <div className="mt-4">
        <label htmlFor="pmS" className="flex justify-between text-[13px]"><span className="flex items-center gap-1.5"><Wind size={15} />ค่าฝุ่น PM2.5</span><b className="tabular-nums">{pm} µg/m³</b></label>
        <input id="pmS" type="range" min="15" max="200" value={pm} onChange={(e) => set.pm(+e.target.value)} className="sim w-full" style={{ '--p': ((pm - 15) / 185) * 100 + '%' }} />
        <div className="flex justify-between text-[10.5px] text-white/50"><span>15</span><span>มาตรฐาน 37.5</span><span>สีแดง 75</span><span>200</span></div>
      </div>

      <div className="mt-4">
        <div className="text-[13px] mb-1.5 flex items-center gap-1.5"><Car size={15} />ตำแหน่งรถของผู้ใช้</div>
        <div className="grid grid-cols-2 bg-white/10 rounded-2xl p-1 text-[13px]">
          <button onClick={() => set.inRisk(true)} className={`min-h-[42px] rounded-xl font-semibold ${inRisk ? 'bg-tv-red text-white' : 'text-white/70'}`}>อยู่ในพื้นที่เสี่ยง</button>
          <button onClick={() => set.inRisk(false)} className={`min-h-[42px] rounded-xl font-semibold ${!inRisk ? 'bg-tv-green text-white' : 'text-white/70'}`}>ย้ายไป Safe Zone</button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <div className="text-[12px] text-white/60 mb-1.5">แนวโน้มฝน (Nowcast)</div>
          <div className="grid grid-cols-3 bg-white/10 rounded-xl p-0.5">
            {[['up', TrendingUp], ['flat', Minus], ['down', TrendingDown]].map(([k, I]) => (
              <button key={k} aria-label={k} onClick={() => set.trend(k)} className={`min-h-[38px] rounded-lg grid place-items-center ${trend === k ? 'bg-white text-tv-ink' : 'text-white/70'}`}><I size={16} /></button>
            ))}
          </div>
        </div>
        <div>
          <div className="text-[12px] text-white/60 mb-1.5">ความคุ้มครอง</div>
          <div className="grid grid-cols-3 bg-white/10 rounded-xl p-0.5 text-[11.5px]">
            {[['auto', 'Auto'], ['on', 'เปิด'], ['off', 'ปิด']].map(([k, t]) => (
              <button key={k} onClick={() => set.mode(k)} className={`min-h-[38px] rounded-lg font-semibold ${mode === k ? 'bg-white text-tv-ink' : 'text-white/70'}`}>{t}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-2xl bg-black/25 p-3 font-mono text-[11.5px] leading-relaxed">
        <div className="text-white/60 font-sans text-[12px] mb-1">สูตรคำนวณสด</div>
        <div>Flood = 100×(0.50×{(rain / 100).toFixed(2)} + 0.20×{overload.toFixed(2)} + 0.30×{V}) = <b className="text-white">{scores.carFlood}</b></div>
        <div>Dust({pm}) = <b className="text-white">{scores.dust}</b> · Risk = max = <b className="text-white">{Math.max(scores.carFlood, scores.dust)}</b></div>
        <div className="mt-1">
          Trigger: R≥{CFG.RAIN_TRIGGER} <b className={rain >= CFG.RAIN_TRIGGER ? 'text-emerald-300' : 'text-white/40'}>{rain >= CFG.RAIN_TRIGGER ? '✓' : '✗'}</b>
          {' ∧ '}GPS ในโซนแดง <b className={inRisk ? 'text-emerald-300' : 'text-white/40'}>{inRisk ? '✓' : '✗'}</b>
          {' ∧ '}คุ้มครอง <b className={scores.active ? 'text-emerald-300' : 'text-white/40'}>{scores.active ? '✓' : '✗'}</b>
        </div>
      </div>
      <button onClick={() => onPreset(1, true)} className="mt-3 text-[12.5px] text-white/70 hover:text-white flex items-center gap-1.5 min-h-[40px]"><RotateCcw size={14} />รีเซ็ตเดโม (แต้ม + ประวัติ)</button>
    </div>
  );
}

/* ============================================================
 * 9) APP
 * ============================================================ */
const SAMPLE_HISTORY = [{ kind: 'flood', amount: 1500, label: 'ฝน 92 mm/ชม. · ถนนเลียบคลอง', date: '18 ส.ค. 2569' }];

export default function App() {
  const [rain, setRain] = useState(5);
  const [pm, setPm] = useState(24);
  const [inRisk, setInRisk] = useState(true);
  const [trend, setTrend] = useState('flat');
  const [mode, setMode] = useState('auto');
  const [tab, setTab] = useState('radar');
  const [layer, setLayer] = useState('both');
  const [zone, setZone] = useState(null);
  const [selectedSafe, setSelectedSafe] = useState('p3');
  const [points, setPoints] = useState(1240);
  const [rewarded, setRewarded] = useState(false);
  const [rewardedNow, setRewardedNow] = useState(false);
  const [nav, setNav] = useState({ state: 'idle', p: 0 });
  const [history, setHistory] = useState(SAMPLE_HISTORY);
  const [notif, setNotif] = useState(null);
  const [toast, setToast] = useState(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeSince, setActiveSince] = useState(null);
  const now = useNow(1000);
  const scrollRef = useRef(null);

  /* ---- derived ---- */
  const V = inRisk ? V_RISK : V_SAFE;
  const carFlood = floodScore(rain, V);
  const floodAtSpot = floodScore(rain, V_RISK);
  const dust = dustScore(pm);
  const overallScore = Math.max(carFlood, dust);
  const overall = levelOf(overallScore);
  const driver = carFlood >= dust ? 'flood' : 'dust';
  const active = mode === 'on' || (mode === 'auto' && Math.max(floodAtSpot, dust) >= CFG.WATCH);
  const fc = useMemo(() => forecast(rain, trend, V), [rain, trend, V]);
  const mins = useMemo(() => minutesToDanger(forecast(rain, trend, V_RISK)), [rain, trend]);
  const [target, setTarget] = useState(null);
  useEffect(() => { setTarget(mins == null ? null : Date.now() + mins * 60000); }, [mins]);
  const countdown = target ? target - now : 0;

  useEffect(() => { if (active && !activeSince) setActiveSince(thTime(new Date())); if (!active) setActiveSince(null); }, [active]); // eslint-disable-line

  /* ---- notifications ---- */
  const notify = useCallback((n) => setNotif({ ...n, id: Math.random() }), []);
  useEffect(() => { if (!notif) return; const id = setTimeout(() => setNotif(null), 6000); return () => clearTimeout(id); }, [notif]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 3200); return () => clearTimeout(id); }, [toast]);

  const order = { safe: 0, watch: 1, danger: 2 };
  const prevFlood = useRef(levelOf(floodAtSpot));
  useEffect(() => {
    const l = levelOf(floodAtSpot);
    if (inRisk && order[l] > order[prevFlood.current]) {
      if (l === 'watch') notify({ tone: 'watch', title: 'เตือนภัยล่วงหน้า: ฝนกำลังหนักขึ้น', body: `น้ำอาจท่วมขังที่จุดจอดรถใน ~${mins ?? 90} นาที แตะเพื่อดูจุดจอดปลอดภัย`, tab: 'alert' });
      if (l === 'danger') notify({ tone: 'danger', title: 'อันตราย: น้ำเริ่มท่วมขังรอบรถคุณ', body: 'ย้ายรถถ้ายังทำได้ · ระบบเริ่มตรวจสอบเงื่อนไขจ่ายชดเชยแล้ว', tab: 'alert' });
    }
    prevFlood.current = l;
  }, [floodAtSpot]); // eslint-disable-line
  const prevDust = useRef(levelOf(dust));
  useEffect(() => {
    const l = levelOf(dust);
    if (order[l] > order[prevDust.current] && l === 'danger') notify({ tone: 'danger', title: `PM2.5 ระดับสีแดง (${pm} µg/m³)`, body: 'ปิดกระจกรถ ใช้โหมดหมุนเวียนอากาศภายใน สวม N95', tab: 'alert' });
    prevDust.current = l;
  }, [dust]); // eslint-disable-line

  /* ---- reward for moving car ---- */
  const prevIn = useRef(inRisk);
  useEffect(() => {
    if (prevIn.current && !inRisk) {
      if (floodScore(rain, V_RISK) >= CFG.WATCH && !rewarded) {
        setPoints((p) => p + CFG.REWARD);
        setRewarded(true);
        setRewardedNow(true);
        setToast(`+${CFG.REWARD} Safe-Driver Points · ขอบคุณที่ช่วยป้องกันความเสียหาย`);
      }
    }
    if (inRisk) setRewardedNow(false);
    prevIn.current = inRisk;
  }, [inRisk]); // eslint-disable-line
  useEffect(() => { if (rain < 20 && rewarded) setRewarded(false); }, [rain, rewarded]);

  /* ---- navigation sim ---- */
  useEffect(() => {
    if (nav.state !== 'nav') return;
    const id = setInterval(() => setNav((n) => (n.p + 4 >= 100 ? { state: 'done', p: 100 } : { ...n, p: n.p + 4 })), 100);
    return () => clearInterval(id);
  }, [nav.state]);
  useEffect(() => { if (nav.state === 'done') { setInRisk(false); setNav({ state: 'idle', p: 0 }); } }, [nav.state]);
  const startNav = () => setNav({ state: 'nav', p: 0 });

  const sel = SAFE.find((s) => s.id === selectedSafe);
  const car = inRisk
    ? nav.state === 'nav'
      ? { x: CAR_RISK.x + (sel.x - CAR_RISK.x) * (nav.p / 100), y: CAR_RISK.y + (sel.y - CAR_RISK.y) * (nav.p / 100) }
      : CAR_RISK
    : { x: sel.x, y: sel.y + 20 };

  /* ---- parametric claims ---- */
  const live = useRef({});
  live.current = { rain, pm };
  const floodMet = rain >= CFG.RAIN_TRIGGER && inRisk && active;
  const floodReason = rain < CFG.RAIN_TRIGGER ? 'ฝนลดลงต่ำกว่าเกณฑ์ก่อนครบเวลา — ไม่เข้าเงื่อนไขจ่าย'
    : !inRisk ? 'คุณย้ายรถออกก่อนครบ 30 นาที รถไม่เสียหาย จึงไม่ต้องจ่ายชดเชย และคุณได้รับแต้ม Safe-Driver แทน'
      : 'ความคุ้มครองถูกปิดระหว่างตรวจสอบ';
  const [floodClaim, resetFlood] = useClaim({
    met: floodMet, reason: floodReason, resetWhen: rain < 50,
    onPaid: () => {
      setHistory((h) => [{ kind: 'flood', amount: CFG.FLOOD_PAY, label: `ฝน ${live.current.rain} mm/ชม. · ซอยลุ่มต่ำ`, date: 'วันนี้ ' + thTime(new Date()) + ' น.' }, ...h]);
      notify({ tone: 'safe', title: `โอนเงินชดเชย ${baht(CFG.FLOOD_PAY)} เรียบร้อย`, body: 'ครบ Dual-Condition · ไม่ต้องยื่นเอกสาร เงินเข้าพร้อมเพย์แล้ว', tab: 'payout' });
    },
  });
  const dustMet = pm > CFG.PM_TRIGGER && active;
  const [dustClaim, resetDust] = useClaim({
    met: dustMet, reason: pm <= CFG.PM_TRIGGER ? 'ค่าฝุ่นลดลงก่อนครบ 6 ชม. — ไม่เข้าเงื่อนไขจ่าย' : 'ความคุ้มครองถูกปิดระหว่างตรวจสอบ', resetWhen: pm < 60, speed: 3.5,
    onPaid: () => {
      setHistory((h) => [{ kind: 'dust', amount: CFG.DUST_PAY, label: `PM2.5 ${live.current.pm} µg/m³ ต่อเนื่อง 6 ชม.`, date: 'วันนี้ ' + thTime(new Date()) + ' น.' }, ...h]);
      notify({ tone: 'safe', title: `โอนค่าดูแลสุขภาพ ${baht(CFG.DUST_PAY)} แล้ว`, body: 'ฝุ่นระดับสีแดงต่อเนื่อง · จ่ายอัตโนมัติ', tab: 'payout' });
    },
  });

  /* ---- presets ---- */
  const goTab = (t) => { setTab(t); scrollRef.current && scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' }); };
  const onPreset = (k, full) => {
    setNav({ state: 'idle', p: 0 });
    setZone(null);
    if (k === 1) {
      setRain(5); setPm(24); setInRisk(true); setTrend('flat'); setRewarded(false); resetFlood(); resetDust(); goTab('radar');
      if (full) { setPoints(1240); setHistory(SAMPLE_HISTORY); setMode('auto'); setNotif(null); }
    }
    if (k === 2) { setRain(30); setPm(58); setInRisk(true); setTrend('up'); setRewarded(false); resetFlood(); goTab('alert'); }
    if (k === 3) { setRain(85); setPm(48); setInRisk(true); setTrend('flat'); resetFlood(); goTab('payout'); }
    setPanelOpen(false);
  };

  /* ---- status copy ---- */
  let statusTitle, statusSub;
  if (overall === 'safe') statusTitle = 'พื้นที่ของคุณปลอดภัย';
  else if (driver === 'flood') {
    statusTitle = overall === 'danger'
      ? (inRisk ? `น้ำเริ่มท่วมขังรอบรถคุณ (~${waterCm(rain, V_RISK)} ซม.)` : 'ฝนหนักมาก แต่รถคุณอยู่ในจุดปลอดภัย')
      : (inRisk ? 'ฝนกำลังหนักขึ้น ควรย้ายรถไปที่สูง' : 'ฝนกำลังหนัก รถคุณอยู่ที่สูงแล้ว');
  } else statusTitle = overall === 'danger' ? 'ฝุ่น PM2.5 ระดับสีแดง' : 'ฝุ่น PM2.5 เริ่มมีผลต่อสุขภาพ';
  if (mode === 'off') statusSub = 'ความคุ้มครองปิดอยู่ — จะไม่ได้รับเงินชดเชยอัตโนมัติ';
  else if (active) statusSub = mode === 'auto' ? `ความคุ้มครองเปิดอัตโนมัติแล้ว · ${baht(CFG.DAILY)} วันนี้` : 'ความคุ้มครองเปิดอยู่';
  else statusSub = 'ความคุ้มครองพร้อมเปิดอัตโนมัติเมื่อมีความเสี่ยง';

  const common = { rain, pm, inRisk, overall, driver, carFlood, dust, floodAtSpot, statusTitle, statusSub, active, mode, setMode, layer, setLayer,
    zone, setZone, car, fc, points, selectedSafe, setSelectedSafe, countdown, mins, nav, startNav, floodClaim, dustClaim, history, activeSince, rewardedNow };

  const alertBadge = (inRisk && levelOf(floodAtSpot) !== 'safe') || dust >= CFG.DANGER;
  const payBadge = floodClaim.status === 'verifying' || floodClaim.status === 'approved' || dustClaim.status === 'verifying' || dustClaim.status === 'approved';
  const TABS = [
    { k: 'radar', t: 'เรดาร์', I: Radar },
    { k: 'alert', t: 'แจ้งเตือน', I: Bell, badge: alertBadge },
    { k: 'payout', t: 'ชดเชย', I: Wallet, badge: payBadge },
    { k: 'plan', t: 'แผนของฉัน', I: ShieldCheck },
  ];
  const d = new Date(now);
  const nTone = notif ? LV[notif.tone] : null;

  const panel = (
    <SimPanel s={{ rain, pm, inRisk, trend, mode }} onPreset={onPreset} scores={{ carFlood, dust, active }}
      set={{ rain: setRain, pm: setPm, inRisk: (v) => { setNav({ state: 'idle', p: 0 }); setInRisk(v); }, trend: setTrend, mode: setMode }} />
  );

  return (
    <div className="min-h-[100dvh] bg-tv-deep text-white flex justify-center items-stretch lg:items-center gap-8 xl:gap-12 lg:p-6">
      {/* Intro (wide screens) */}
      <aside className="hidden xl:block w-[300px] shrink-0">
        <div className="text-[13px] text-white/70 font-medium">Thaivivat Innovation Camp 5 · Prototype</div>
        <h1 className="text-[38px] font-bold leading-[1.08] mt-2">SmartFlood &amp; Climate Care</h1>
        <p className="text-[15.5px] text-white/85 mt-3">ประกันที่เตือนก่อนน้ำท่วม และจ่ายเงินชดเชยให้อัตโนมัติเมื่อเกินเกณฑ์ ไม่ต้องยื่นเอกสาร</p>
        <ol className="mt-6 space-y-3">
          {[[Satellite, 'AI อ่านฝน ระดับน้ำ ฝุ่น และพิกัดรถ'], [Bell, 'Prevent: เตือนล่วงหน้า 1–2 ชม. พาไปจุดจอดที่สูง'], [Gift, 'ย้ายรถทัน รับ Safe-Driver Points'], [Banknote, 'Auto-Payout: ครบ 2 เงื่อนไข โอนเงินทันที']].map(([I, t], i) => (
            <li key={i} className="flex gap-3 items-start"><span className="w-9 h-9 rounded-xl bg-white/12 grid place-items-center shrink-0"><I size={18} /></span><span className="text-[14.5px] pt-1.5">{t}</span></li>
          ))}
        </ol>
        <div className="text-[12px] text-white/55 mt-8">ข้อมูลทั้งหมดในต้นแบบนี้เป็นข้อมูลจำลอง</div>
      </aside>

      {/* Phone */}
      <div className="relative w-full sm:w-[392px] shrink-0 sm:h-[820px] h-[100dvh] sm:rounded-[46px] sm:border-[10px] sm:border-[#0A1510] sm:shadow-[0_30px_80px_rgba(0,0,0,.45)] bg-tv-mist text-tv-ink overflow-hidden flex flex-col">
        {/* status bar */}
        <div className="h-9 shrink-0 bg-white flex items-center justify-between px-6 text-[13px] font-semibold">
          <span className="tabular-nums">{pad(d.getHours())}:{pad(d.getMinutes())}</span>
          <span className="flex items-center gap-1.5"><Signal size={14} /><Wifi size={14} /><BatteryFull size={18} /></span>
        </div>
        {/* app header */}
        <header className="shrink-0 bg-white px-4 pb-3 pt-1 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-tv-green grid place-items-center text-white"><Umbrella2 /></div>
            <div className="leading-tight">
              <div className="font-bold text-[16px]">SmartFlood</div>
              <div className="text-[11.5px] text-slate-500">Climate Care · ไทยวิวัฒน์</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setPanelOpen(true)} className="lg:hidden h-10 px-3 rounded-full bg-tv-ink text-white text-[12.5px] font-semibold flex items-center gap-1.5"><SlidersHorizontal size={15} />จำลอง</button>
            <button onClick={() => goTab('alert')} aria-label="การแจ้งเตือน" className="relative w-10 h-10 rounded-full grid place-items-center hover:bg-tv-mist">
              <Bell size={20} />{alertBadge && <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-tv-red ring-2 ring-white" />}
            </button>
          </div>
        </header>

        {/* push notification */}
        {notif && (
          <button key={notif.id} onClick={() => { goTab(notif.tab); setNotif(null); }} className="notif absolute left-3 right-3 top-11 z-30 text-left rounded-2xl bg-white/95 backdrop-blur shadow-[0_10px_30px_rgba(0,0,0,.18)] p-3 flex gap-3 border border-slate-100">
            <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${nTone.bg} ${nTone.fg}`}>{notif.tone === 'safe' ? <Banknote size={20} /> : <CircleAlert size={20} />}</span>
            <span className="min-w-0">
              <span className="block text-[11px] text-slate-400">SmartFlood · ตอนนี้</span>
              <span className="block text-[13.5px] font-semibold leading-snug">{notif.title}</span>
              <span className="block text-[12.5px] text-slate-600 leading-snug">{notif.body}</span>
            </span>
          </button>
        )}

        {/* content */}
        <main ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-6 overscroll-contain">
          {tab === 'radar' && <RadarScreen {...common} />}
          {tab === 'alert' && <AlertScreen {...common} />}
          {tab === 'payout' && <PayoutScreen {...common} />}
          {tab === 'plan' && <PlanScreen {...common} />}
        </main>

        {toast && (
          <div className="toast absolute left-4 right-4 bottom-[88px] z-30 rounded-2xl bg-tv-ink text-white text-[13px] font-medium px-4 py-3 flex items-center gap-2 shadow-lg">
            <Sparkles size={16} className="text-tv-amber shrink-0" />{toast}
          </div>
        )}

        {/* bottom nav */}
        <nav className="shrink-0 bg-white border-t border-slate-100 grid grid-cols-4 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5">
          {TABS.map(({ k, t, I, badge }) => (
            <button key={k} onClick={() => goTab(k)} className={`relative min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[11.5px] ${tab === k ? 'text-tv-green font-semibold' : 'text-slate-400'}`}>
              <span className={`w-12 h-7 rounded-full grid place-items-center ${tab === k ? 'bg-emerald-50' : ''}`}><I size={20} /></span>
              {t}
              {badge && <span className="absolute top-1.5 right-[calc(50%-20px)] w-2.5 h-2.5 rounded-full bg-tv-red ring-2 ring-white" />}
            </button>
          ))}
        </nav>
      </div>

      {/* Desktop control panel */}
      <aside className="hidden lg:block w-[340px] shrink-0 self-center">
        <div className="flex items-center gap-2 mb-1"><SlidersHorizontal size={18} /><h2 className="text-[19px] font-bold">Simulation Control Panel</h2></div>
        <p className="text-[13px] text-white/65 mb-4">ปรับค่าสดระหว่างนำเสนอ ทุกหน้าจอในแอปเปลี่ยนตามทันที</p>
        {panel}
      </aside>

      {/* Mobile control sheet */}
      {panelOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end" onClick={() => setPanelOpen(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="sheet relative w-full max-h-[88dvh] overflow-y-auto bg-tv-deep rounded-t-[28px] p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2"><SlidersHorizontal size={18} /><span className="text-[17px] font-bold">แผงจำลองสถานการณ์</span></div>
              <button onClick={() => setPanelOpen(false)} aria-label="ปิด" className="w-10 h-10 rounded-full bg-white/10 grid place-items-center"><ChevronDown size={20} /></button>
            </div>
            {panel}
          </div>
        </div>
      )}
    </div>
  );
}

/* โลโก้แอป (ไอคอนร่ม + หยดน้ำ) — ออกแบบใหม่ ไม่ใช่โลโก้บริษัท */
function Umbrella2() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 18 0Z" fill="currentColor" fillOpacity=".25" />
      <path d="M12 12v6a2 2 0 0 0 4 0" />
      <path d="M12 3v0" />
    </svg>
  );
}
