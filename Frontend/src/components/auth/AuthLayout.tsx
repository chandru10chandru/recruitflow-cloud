import { Circle } from 'lucide-react';
import { motion } from 'motion/react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { HERO_BACKGROUND_VIDEO_URL } from '../../lib/utils.js';

export function StepItem({
  number,
  text,
  active = false,
}: {
  number: number;
  text: string;
  active?: boolean;
}) {
  return (
    <div
      className={
        active
          ? 'flex items-center gap-3.5 rounded-2xl bg-white text-slate-900 border border-white px-4 py-3 shadow-sm'
          : 'flex items-center gap-3.5 rounded-2xl bg-white/85 backdrop-blur-md text-slate-900 px-4 py-3'
      }
    >
      <div
        className={
          active
            ? 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white'
            : 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-600'
        }
      >
        {number}
      </div>
      <span className="text-sm font-medium">{text}</span>
    </div>
  );
}

export function SocialButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export interface InputGroupProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  rightAdornment?: React.ReactNode;
}

export const InputGroup = React.forwardRef<HTMLInputElement, InputGroupProps>(
  ({ label, error, rightAdornment, className = '', ...props }, ref) => (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-800">{label}</label>
      <div className="relative">
        <input
          ref={ref}
          className={`w-full rounded-xl bg-slate-100 border border-slate-200/80 h-11 px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all ${
            rightAdornment ? 'pr-11' : ''
          } ${className}`}
          {...props}
        />
        {rightAdornment && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">{rightAdornment}</div>
        )}
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  )
);
InputGroup.displayName = 'InputGroup';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
      delayChildren: 0.2,
    },
  },
};

const childVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5 },
  },
};

export function AuthSplitLayout({
  heroTitle,
  heroSubtitle,
  activeStep = 1,
  children,
}: {
  heroTitle: string;
  heroSubtitle: string;
  activeStep?: number;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen w-full bg-white text-slate-900 selection:bg-indigo-100 p-2 lg:h-screen lg:overflow-hidden lg:p-4 transition-all duration-500">
      {/* Left Column: Hero & Pure Background Video (no overlay/tint) */}
      <div className="hidden lg:flex w-[52%] relative flex-col items-center justify-end pb-24 px-12 rounded-3xl overflow-hidden shadow-2xl h-full">
        <video
          className="absolute inset-0 w-full h-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        >
          <source src={HERO_BACKGROUND_VIDEO_URL} type="video/mp4" />
        </video>

        <motion.div
          className="relative z-10 w-full max-w-xs space-y-8"
          variants={containerVariants}
          initial="hidden"
          animate="visible"
        >
          <motion.div variants={childVariants} className="flex items-center gap-2.5 text-white">
            <Link to="/" className="flex items-center gap-2.5">
              <Circle className="h-5 w-5 fill-white text-white" />
              <span className="text-xl font-semibold tracking-tight">RecruitFlow</span>
            </Link>
          </motion.div>

          <motion.div variants={childVariants} className="space-y-2 text-white">
            <h2 className="text-4xl font-medium tracking-tight whitespace-nowrap">{heroTitle}</h2>
            <p className="text-white/85 text-sm leading-relaxed">{heroSubtitle}</p>
          </motion.div>

          <motion.div variants={childVariants} className="space-y-3">
            <StepItem number={1} text="Create your recruiter identity" active={activeStep === 1} />
            <StepItem number={2} text="Configure your organization" active={activeStep === 2} />
            <StepItem number={3} text="Launch AI resume screening" active={activeStep === 3} />
          </motion.div>
        </motion.div>
      </div>

      {/* Right Column: Light-Mode Clerk Form */}
      <div className="flex-1 flex flex-col items-center justify-center py-10 lg:py-6 px-4 sm:px-12 lg:px-16 xl:px-24 overflow-y-auto bg-white">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          className="w-full max-w-xl space-y-8 lg:space-y-6"
        >
          <div className="lg:hidden flex items-center justify-between mb-2">
            <Link to="/" className="flex items-center gap-2 text-slate-900 font-semibold">
              <Circle className="h-5 w-5 fill-indigo-600 text-indigo-600" />
              <span>RecruitFlow</span>
            </Link>
            <Link to="/careers" className="text-xs font-medium text-indigo-600 hover:underline">
              Public Careers
            </Link>
          </div>
          {children}
        </motion.div>
      </div>
    </main>
  );
}
