import { useAuth } from '@clerk/react';
import {
  Briefcase,
  Cpu,
  Database,
  FileCheck2,
  Lock,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { RecruitFlowMark } from '../components/layout/AppShell.js';
import { HERO_BACKGROUND_VIDEO_URL } from '../lib/utils.js';

function hexToRgb(h: string): [number, number, number] {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function smoothstep(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const Q_KEYS = [0, 0.03, 0.08, 0.18, 0.4, 0.66, 0.87, 1.15, 1.43, 1.8];
const TIP_KEYS = [0.3, 0.45, 0.65, 0.8, 0.95, 1.05, 1.05, 1.1, 1.3, 2.4];
const HALF_KEYS = [0.34, 0.38, 0.38, 0.38, 0.38, 0.46, 0.66, 0.9, 1.6, 3.0];
const SOFT_KEYS = [0.22, 0.26, 0.22, 0.22, 0.19, 0.16, 0.13, 0.1, 0.1, 0.1];

function sampleTable(arr: number[], q: number): number {
  if (q <= Q_KEYS[0]!) return arr[0]!;
  for (let i = 1; i < Q_KEYS.length; i++) {
    if (q <= Q_KEYS[i]!) {
      const k = (q - Q_KEYS[i - 1]!) / (Q_KEYS[i]! - Q_KEYS[i - 1]!);
      return lerp(arr[i - 1]!, arr[i]!, k);
    }
  }
  return arr[arr.length - 1]!;
}

interface CharRef {
  el: HTMLSpanElement;
  hl: boolean;
  lastT?: number;
}

function paintChars(
  chars: CharRef[],
  progress: number,
  spread: number,
  finalRgb: [number, number, number],
  accentRgb: [number, number, number],
  ghostRgb: [number, number, number],
  hlRgb: [number, number, number] = [91, 124, 240]
) {
  const n = chars.length;
  for (let i = 0; i < n; i++) {
    const ch = chars[i]!;
    const t = Math.min(1, Math.max(0, (progress * (1 + spread) - i / n) / spread));
    if (t === ch.lastT) continue;
    ch.lastT = t;

    let c: [number, number, number];
    let a: number;
    let blur: number;

    if (t <= 0) {
      a = 0;
      c = ghostRgb;
      blur = 8;
    } else if (t < 0.35) {
      const k = t / 0.35;
      a = k;
      c = ghostRgb;
      blur = 8 * (1 - k) + 1.5;
    } else if (t < 0.7) {
      const k = (t - 0.35) / 0.35;
      a = 1;
      c = mixRgb(ghostRgb, accentRgb, k);
      blur = 1.5 * (1 - k);
    } else {
      const k = (t - 0.7) / 0.3;
      a = 1;
      c = mixRgb(accentRgb, ch.hl ? hlRgb : finalRgb, k);
      blur = 0;
    }

    ch.el.style.color = `rgba(${c.map(Math.round).join(',')},${a})`;
    ch.el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
  }
}

function ChevronSvg() {
  return (
    <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M4.5 2.5 8 6l-3.5 3.5"
        stroke="#0b1d3a"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function splitToCharRefs(container: HTMLElement): CharRef[] {
  const refs: CharRef[] = [];
  const walk = (node: Node, isHl: boolean) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        const tokens = (child.textContent ?? '').split(/(\s+)/);
        for (const tok of tokens) {
          if (!tok) continue;
          if (/^\s+$/.test(tok)) {
            frag.appendChild(document.createTextNode(' '));
            continue;
          }
          const wordSpan = document.createElement('span');
          wordSpan.style.whiteSpace = 'nowrap';
          wordSpan.style.display = 'inline-block';
          for (const ch of tok) {
            const span = document.createElement('span');
            span.textContent = ch;
            span.style.display = 'inline';
            span.style.color = 'transparent';
            wordSpan.appendChild(span);
            refs.push({ el: span, hl: isHl });
          }
          frag.appendChild(wordSpan);
        }
        node.replaceChild(frag, child);
      } else if (child.nodeType === 1 && (child as HTMLElement).tagName !== 'BR') {
        const el = child as HTMLElement;
        walk(el, isHl || el.classList.contains('hl'));
      }
    });
  };
  walk(container, false);
  return refs;
}

const CAPABILITY_GRID = [
  { label: 'GEMINI AI', icon: Sparkles },
  { label: 'OPENROUTER', icon: Workflow },
  { label: 'RUBRIC 100', icon: FileCheck2 },
  { label: 'PII REDACT', icon: ShieldCheck },
  { label: 'BULLMQ', icon: Cpu },
  { label: 'PRIVATE S3', icon: Database },
  { label: 'CLERK RBAC', icon: Lock },
  { label: 'CAREERS', icon: Briefcase },
];

export function LandingPage() {
  const { isSignedIn } = useAuth();
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const navRef = React.useRef<HTMLElement | null>(null);
  const h1Ref = React.useRef<HTMLHeadingElement | null>(null);
  const stmtRef = React.useRef<HTMLParagraphElement | null>(null);
  const h2Ref = React.useRef<HTMLHeadingElement | null>(null);
  const splitRef = React.useRef<HTMLElement | null>(null);
  const rowRef = React.useRef<HTMLDivElement | null>(null);
  const videoWrapRef = React.useRef<HTMLVideoElement | null>(null);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const cv = canvasRef.current;
    const h1El = h1Ref.current;
    const stmtEl = stmtRef.current;
    const h2El = h2Ref.current;
    const splitEl = splitRef.current;
    const rowEl = rowRef.current;
    const navEl = navRef.current;
    const videoEl = videoWrapRef.current;

    if (!cv || !h1El || !stmtEl || !h2El || !splitEl || !rowEl || !navEl) return;

    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const W = cv.width;
    const H = cv.height;
    const img = ctx.createImageData(W, H);

    const INK = hexToRgb('#0b1d3a');
    const ACC = hexToRgb('#3f7cff');
    const WHITE: [number, number, number] = [255, 255, 255];
    const CORE = hexToRgb('#8fd5f1');
    const RIM = hexToRgb('#d2daff');
    const DARK_FINAL = hexToRgb('#ffffff');
    const DARK_ACC = hexToRgb('#8fe6f4');
    const DARK_GHOST = hexToRgb('#5c6f92');

    // Preserve original HTML before splitting so StrictMode double-mount stays clean
    const h1Initial = h1El.innerHTML;
    const stmtInitial = stmtEl.innerHTML;
    const h2Initial = h2El.innerHTML;

    const h1Chars = splitToCharRefs(h1El);
    const stmtChars = splitToCharRefs(stmtEl);
    const h2Chars = splitToCharRefs(h2El);

    paintChars(h1Chars, 0, 0.35, INK, ACC, WHITE);
    paintChars(stmtChars, 0, 0.28, INK, ACC, WHITE);
    paintChars(h2Chars, 0, 0.35, DARK_FINAL, DARK_ACC, DARK_GHOST);

    const N = 48;
    const CX = new Float32Array(N);
    const CY = new Float32Array(N);
    const cur = { tip: -0.3, half: 0.3, soft: 0.1 };
    const tgt = { tip: -0.3, half: 0.3, soft: 0.1 };
    let intro = 0;
    let rafBg = 0;
    let rafIntro = 0;
    let t0: number | null = null;
    let rowVisible = false;

    rowEl.style.opacity = '0';
    rowEl.style.transform = 'translateY(14px)';
    rowEl.style.transition =
      'opacity .9s cubic-bezier(.22,.7,.2,1), transform .9s cubic-bezier(.22,.7,.2,1)';

    const drawBg = (t: number) => {
      const vh = Math.max(1, window.innerHeight);
      const asp = window.innerWidth / vh;
      const E = 0.72;
      const RND = 0.25;
      const tip = cur.tip + Math.sin(t * 0.00033 + 1.3) * 0.02;
      const tipD = Math.max(0.05, tip);
      const half = (cur.half + Math.sin(t * 0.0005) * 0.015) * asp;
      const soft = cur.soft;

      for (let j = 0; j < N; j++) {
        const yy = -0.3 + ((tip + 0.3) * j) / (N - 1);
        CY[j] = yy;
        CX[j] = half * Math.pow(Math.max(0, 1 - yy / tipD), E);
      }

      const d = img.data;
      let idx = 0;
      for (let y = 0; y < H; y++) {
        const py = (y + 0.5) / H;
        const wy = py < tip ? half * Math.pow(1 - py / tipD, E) : 0;
        for (let x = 0; x < W; x++) {
          const px = Math.abs(((x + 0.5) / W - 0.5) * asp);
          let m = 1e9;
          for (let j = 0; j < N - 1; j++) {
            const ax = CX[j]!;
            const ay = CY[j]!;
            const bx = CX[j + 1]! - ax;
            const by = CY[j + 1]! - ay;
            const l = bx * bx + by * by;
            const k = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * bx + (py - ay) * by) / l)) : 0;
            const dx = px - ax - k * bx;
            const dy = py - ay - k * by;
            const dd = dx * dx + dy * dy;
            if (dd < m) m = dd;
          }
          const sd = (py < tip && px < wy ? -Math.sqrt(m) : Math.sqrt(m)) - RND;
          const g = 1 - smoothstep((sd + soft) / (2 * soft));
          const c =
            g < 0.38
              ? mixRgb(WHITE, RIM, smoothstep(g / 0.38))
              : mixRgb(RIM, CORE, smoothstep((g - 0.38) / 0.62));
          d[idx++] = c[0];
          d[idx++] = c[1];
          d[idx++] = c[2];
          d[idx++] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    const onScroll = () => {
      const vh = Math.max(1, window.innerHeight);
      const q = window.scrollY / vh;

      tgt.tip = lerp(-0.3, sampleTable(TIP_KEYS, q), intro);
      tgt.half = lerp(0.3, sampleTable(HALF_KEYS, q), intro);
      tgt.soft = lerp(0.1, sampleTable(SOFT_KEYS, q), intro);

      if (intro < 1) {
        cur.tip = tgt.tip;
        cur.half = tgt.half;
        cur.soft = tgt.soft;
      }

      const s = Math.min(1, Math.max(0, (q - 0.69) / 0.74));
      stmtEl.style.transform = `translateY(${(0.205 * (1 - s) * (1 - s) * vh).toFixed(1)}px)`;

      const p = Math.min(1, Math.max(0, (q - 0.56) / 2.03));
      paintChars(stmtChars, p, 0.16, INK, ACC, WHITE);
      navEl.classList.toggle('nav-cta-visible', p > 0.4);

      const sr = splitEl.getBoundingClientRect();
      const p2 = Math.min(1, Math.max(0, (0.8 - sr.top / vh) / 0.65));
      paintChars(h2Chars, p2, 0.35, DARK_FINAL, DARK_ACC, DARK_GHOST);

      const showRow = p2 > 0.92;
      if (showRow !== rowVisible) {
        rowVisible = showRow;
        rowEl.style.opacity = showRow ? '1' : '0';
        rowEl.style.transform = showRow ? 'none' : 'translateY(14px)';
      }

      if (videoEl) {
        const sp = Math.min(1, Math.max(0, 1 - sr.top / vh));
        videoEl.style.transform = `scale(${(1.08 - sp * 0.08).toFixed(4)})`;
      }
    };

    const loopBg = (t: number) => {
      cur.tip += (tgt.tip - cur.tip) * 0.12;
      cur.half += (tgt.half - cur.half) * 0.12;
      cur.soft += (tgt.soft - cur.soft) * 0.12;
      drawBg(t);
      rafBg = requestAnimationFrame(loopBg);
    };

    const introStep = (ts: number) => {
      if (t0 === null) t0 = ts;
      const k = Math.min(1, (ts - t0) / 1000 / 1.25);
      paintChars(h1Chars, k, 0.35, INK, ACC, WHITE);
      intro = smoothstep(Math.min(1, Math.max(0, ((ts - t0) / 1000 - 0.25) / 1.05)));
      onScroll();
      if (k < 1 || intro < 1) {
        rafIntro = requestAnimationFrame(introStep);
      }
    };

    setReady(true);
    rafIntro = requestAnimationFrame(introStep);
    rafBg = requestAnimationFrame(loopBg);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    return () => {
      cancelAnimationFrame(rafBg);
      cancelAnimationFrame(rafIntro);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      h1El.innerHTML = h1Initial;
      stmtEl.innerHTML = stmtInitial;
      h2El.innerHTML = h2Initial;
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-white text-[#0b1d3a] font-['Inter_Tight',Inter,system-ui,sans-serif]">
      {/* Bowl glow canvas */}
      <div className="atmo-canvas" aria-hidden="true">
        <canvas ref={canvasRef} width={96} height={60} className="absolute inset-0 w-full h-full block" />
      </div>

      {/* Floating Pill Header */}
      <header
        ref={navRef}
        className="pill-nav group [&.nav-cta-visible_.navcta]:w-[152px] [&.nav-cta-visible_.navcta]:ml-4 [&.nav-cta-visible_.navcta]:scale-100 [&.nav-cta-visible_.navcta_span.lbl]:opacity-100 [&.nav-cta-visible_.login-link]:pr-0"
      >
        <Link to="/" className="flex items-center gap-2.5 font-medium text-[17px] tracking-tight">
          <RecruitFlowMark className="w-[22px] h-[22px]" />
          <span>RecruitFlow</span>
        </Link>

        <nav className="hidden md:flex absolute left-1/2 -translate-x-1/2 items-center gap-8 text-[14px] font-medium tracking-[-0.005em]">
          <a href="#platform" className="opacity-90 hover:opacity-55 transition-opacity">
            Platform
          </a>
          <a href="#screening" className="opacity-90 hover:opacity-55 transition-opacity">
            AI Screening
          </a>
          <Link to="/careers" className="opacity-90 hover:opacity-55 transition-opacity">
            Careers
          </Link>
          <a href="#security" className="opacity-90 hover:opacity-55 transition-opacity">
            Security
          </a>
        </nav>

        <div className="ml-auto flex items-center">
          <Link
            to={isSignedIn ? '/dashboard' : '/sign-in'}
            className="login-link text-[14px] font-medium px-3.5 transition-all"
          >
            {isSignedIn ? 'Dashboard' : 'Login'}
          </Link>
          <div
            className="navcta w-[42px] h-[42px] overflow-hidden rounded-full -ml-[42px] scale-0 origin-right transition-all duration-500"
          >
            <Link to="/careers" className="dot-cta w-[152px]">
              <span className="lbl opacity-0 transition-opacity duration-400">Open Roles</span>
              <span className="dot">
                <ChevronSvg />
              </span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Scene 1: Hero */}
        <section
          id="platform"
          className="relative h-screen min-h-[640px] px-[var(--gut)]"
        >
          <h1
            ref={h1Ref}
            className="absolute left-[var(--gut)] top-[21.5vh] font-normal text-[clamp(32px,4.5vw,68px)] leading-[1.03] tracking-[-0.035em] max-w-[90vw] md:whitespace-nowrap"
          >
            Meet <span className="hl text-[#5b7cf0]">RecruitFlow</span>, your AI engine
            <br />
            for resume screening
          </h1>

          <p
            className={`absolute left-[var(--gut)] top-[56vh] text-[clamp(15px,1.28vw,19px)] tracking-[-0.015em] text-[#1d2f4f] transition-all duration-700 ${
              ready ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
            }`}
            style={{ transitionDelay: '1.05s' }}
          >
            Cloud-native recruitment & deterministic rubric scoring
          </p>

          <div
            className={`absolute left-[var(--gut)] bottom-[7.5vh] flex flex-wrap items-center gap-4 transition-all duration-700 ${
              ready ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
            }`}
            style={{ transitionDelay: '1.2s' }}
          >
            <Link to="/careers" className="dot-cta lg">
              Explore Careers
              <span className="dot">
                <ChevronSvg />
              </span>
            </Link>
            <Link
              to={isSignedIn ? '/dashboard' : '/sign-up'}
              className="inline-flex items-center h-[62px] px-7 rounded-full border border-[#0b1d3a]/15 bg-white/80 backdrop-blur-sm text-[15px] font-medium text-[#0b1d3a] hover:bg-white transition-colors"
            >
              {isSignedIn ? 'Open Recruiter Console' : 'Create Recruiter Workspace'}
            </Link>
          </div>

          {/* 4x2 System Capability Grid */}
          <div className="hidden lg:grid absolute right-0 w-1/2 top-[55vh] bottom-0 grid-cols-4 grid-rows-2">
            {CAPABILITY_GRID.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={`relative grid place-items-center text-[#3e4d68] before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-0 before:w-px before:bg-gradient-to-b before:from-[#0b1d3a]/10 before:to-[#0b1d3a]/5 ${
                    idx >= 4
                      ? "after:content-[''] after:absolute after:left-0 after:right-0 after:top-0 after:h-px after:bg-[#0b1d3a]/10"
                      : ''
                  } transition-all duration-700 ${
                    ready ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
                  }`}
                  style={{ transitionDelay: `${1.2 + idx * 0.07}s` }}
                >
                  <div className="flex items-center gap-2 text-[12px] tracking-[0.08em] font-semibold">
                    <Icon className="h-4 w-4 text-[#5b7cf0]" />
                    <span>{item.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Scene 2: Pinned Statement */}
        <section
          id="screening"
          className="relative h-[280vh] -mt-[30vh] pointer-events-none"
        >
          <div className="sticky top-0 h-screen px-[var(--gut)]">
            <p
              ref={stmtRef}
              className="absolute left-4 right-4 top-[40vh] text-center font-normal text-[clamp(21px,2.7vw,40px)] leading-[1.16] tracking-[-0.03em] text-[#0b1d3a] will-change-transform max-w-5xl mx-auto"
            >
              RecruitFlow parses PDF and DOCX resumes,
              <br /> redacts PII, verifies every quote against source text,
              <br /> and computes deterministic rubric scores
              <br /> so hiring teams decide with clarity
            </p>
          </div>
        </section>

        {/* Scene 3: Dark Split with Pure Background Video */}
        <section
          id="security"
          ref={splitRef}
          className="relative z-20 bg-[#0e1f3d] text-white min-h-screen grid grid-cols-1 lg:grid-cols-[58.3%_41.7%]"
        >
          <div className="relative pl-[var(--gut)] pb-16">
            <div className="hidden lg:block absolute left-[var(--gut)] top-0 bottom-0 w-px bg-white/12" />
            <h2
              ref={h2Ref}
              className="font-normal text-[clamp(30px,3.1vw,46px)] leading-[1.08] tracking-[-0.03em] pt-[16vh] lg:pl-[5vw] pr-6 max-w-[15em]"
            >
              AI screening built for
              <br />
              human hiring decisions
            </h2>

            <div
              ref={rowRef}
              className="mt-12 border-t border-white/12 grid grid-cols-1 sm:grid-cols-2 gap-8 pt-8 pr-8 lg:pl-[5vw]"
            >
              <div className="space-y-2">
                <h3 className="font-normal text-[clamp(17px,1.4vw,21px)] tracking-[-0.02em]">
                  Recruiter & Reviewer Teams
                </h3>
                <p className="text-sm leading-relaxed text-white/60">
                  <strong className="font-medium text-white">
                    Multi-tenant RBAC. Private cloud storage. Full audit trails.
                  </strong>{' '}
                  Upload resumes safely, inspect page-cited evidence excerpts, and advance candidates
                  through verified hiring stages.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="font-normal text-[clamp(17px,1.4vw,21px)] tracking-[-0.02em]">
                  Gemini + OpenRouter Resilience
                </h3>
                <p className="text-sm leading-relaxed text-white/60">
                  <strong className="font-medium text-white">
                    Structured JSON. Zero fabricated quotes.
                  </strong>{' '}
                  Automatic OpenRouter fallback, deterministic backend weighted scoring, and
                  explicit insufficient-evidence safeguards.
                </p>
                <div className="pt-4 flex flex-wrap gap-3">
                  <Link
                    to="/sign-up"
                    className="inline-flex items-center rounded-full bg-white text-[#0b1d3a] px-5 py-2.5 text-sm font-medium hover:bg-white/90 transition-colors"
                  >
                    Start Organization
                  </Link>
                  <Link
                    to="/careers"
                    className="inline-flex items-center rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
                  >
                    Browse Public Jobs
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="relative min-h-[55vh] lg:min-h-screen overflow-hidden">
            <video
              ref={videoWrapRef}
              className="absolute inset-0 w-full h-full object-cover will-change-transform"
              autoPlay
              muted
              loop
              playsInline
            >
              <source src={HERO_BACKGROUND_VIDEO_URL} type="video/mp4" />
            </video>
          </div>
        </section>
      </main>
    </div>
  );
}
