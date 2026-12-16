import { useAuth, useSignIn } from '@clerk/react';
import { Chrome, Eye, EyeOff, Github } from 'lucide-react';
import * as React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AuthSplitLayout,
  InputGroup,
  SocialButton,
} from '../../components/auth/AuthLayout.js';

export function SignInPage() {
  const { isSignedIn, isLoaded: authLoaded } = useAuth();
  const { signIn, errors, fetchStatus } = useSignIn();
  const navigate = useNavigate();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [mfaCode, setMfaCode] = React.useState('');
  const [needsMfa, setNeedsMfa] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  if (authLoaded && isSignedIn) {
    return <Navigate to="/dashboard" replace />;
  }

  const clerkConfigured = Boolean(
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY &&
      !String(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY).includes('replace_me')
  );

  const isFetching = fetchStatus === 'fetching';

  async function finalizeSession() {
    await signIn.finalize({
      navigate: async ({ decorateUrl }) => {
        const dest = decorateUrl('/dashboard');
        if (dest.startsWith('http')) {
          window.location.href = dest;
        } else {
          navigate(dest);
        }
      },
    });
  }

  async function handleSocialSignIn(strategy: 'oauth_google' | 'oauth_github') {
    setFormError(null);
    if (!clerkConfigured) {
      setFormError('Configure VITE_CLERK_PUBLISHABLE_KEY to enable Clerk OAuth.');
      return;
    }
    const { error } = await signIn.sso({
      strategy,
      redirectUrl: '/dashboard',
      redirectCallbackUrl: '/sso-callback',
    });
    if (error) {
      setFormError(error.message ?? 'Social sign in failed.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!clerkConfigured) {
      setFormError('Configure VITE_CLERK_PUBLISHABLE_KEY in Frontend/.env to sign in with Clerk.');
      return;
    }

    const { error } = await signIn.password({
      identifier: email.trim(),
      password,
    });

    if (error) {
      setFormError(error.message ?? 'Invalid email or password.');
      return;
    }

    if (signIn.status === 'complete') {
      await finalizeSession();
      return;
    }

    if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
      await signIn.mfa.sendEmailCode();
      setNeedsMfa(true);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const { error } = await signIn.mfa.verifyEmailCode({ code: mfaCode.trim() });
    if (error) {
      setFormError(error.message ?? 'Verification failed.');
      return;
    }
    if (signIn.status === 'complete') {
      await finalizeSession();
    }
  }

  const globalError = formError ?? errors?.global?.[0]?.message ?? null;

  return (
    <AuthSplitLayout
      heroTitle="Welcome Back"
      heroSubtitle="Sign in to review screened candidates, manage rubrics, and advance hiring stages."
      activeStep={1}
    >
      <div className="space-y-2">
        <h1 className="text-3xl font-medium tracking-tight text-slate-900">
          {needsMfa ? 'Two-Step Verification' : 'Sign In to RecruitFlow'}
        </h1>
        <p className="text-slate-500 text-sm">
          {needsMfa
            ? 'Enter the verification code sent to your email address.'
            : 'Access your organization recruitment workspace.'}
        </p>
      </div>

      {!needsMfa ? (
        <>
          <div className="grid grid-cols-2 gap-4">
            <SocialButton
              icon={<Chrome className="h-4 w-4 text-slate-700" />}
              label="Google"
              disabled={isFetching}
              onClick={() => void handleSocialSignIn('oauth_google')}
            />
            <SocialButton
              icon={<Github className="h-4 w-4 text-slate-800" />}
              label="GitHub"
              disabled={isFetching}
              onClick={() => void handleSocialSignIn('oauth_github')}
            />
          </div>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-slate-200" />
            <span className="bg-white px-4 text-xs font-medium text-slate-400 uppercase tracking-widest">
              Or
            </span>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <InputGroup
              label="Work Email"
              placeholder="jordan@company.com"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors?.fields?.identifier?.message}
            />

            <InputGroup
              label="Password"
              placeholder="Enter your password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors?.fields?.password?.message}
              rightAdornment={
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            {globalError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {globalError}
              </div>
            )}

            <button
              type="submit"
              disabled={isFetching}
              className="w-full h-14 bg-[#0b1d3a] text-white font-semibold rounded-xl hover:bg-[#162d55] active:scale-[0.98] transition-all mt-2 disabled:opacity-50 cursor-pointer"
            >
              {isFetching ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        </>
      ) : (
        <form onSubmit={(e) => void handleMfaSubmit(e)} className="space-y-4">
          <InputGroup
            label="Security Verification Code"
            placeholder="123456"
            type="text"
            required
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            error={errors?.fields?.code?.message}
          />
          {globalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {globalError}
            </div>
          )}
          <button
            type="submit"
            disabled={isFetching}
            className="w-full h-14 bg-[#0b1d3a] text-white font-semibold rounded-xl hover:bg-[#162d55] active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
          >
            {isFetching ? 'Verifying...' : 'Verify & Sign In'}
          </button>
        </form>
      )}

      <p className="text-center text-sm text-slate-500">
        New to RecruitFlow?{' '}
        <Link to="/sign-up" className="font-semibold text-slate-900 hover:underline">
          Create account
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
