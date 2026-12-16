import { useAuth, useSignUp } from '@clerk/react';
import { Chrome, Eye, EyeOff, Github } from 'lucide-react';
import * as React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AuthSplitLayout,
  InputGroup,
  SocialButton,
} from '../../components/auth/AuthLayout.js';

export function SignUpPage() {
  const { isSignedIn, isLoaded: authLoaded } = useAuth();
  const { signUp, errors, fetchStatus } = useSignUp();
  const navigate = useNavigate();

  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [verificationCode, setVerificationCode] = React.useState('');
  const [verifying, setVerifying] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  if (authLoaded && isSignedIn) {
    return <Navigate to="/dashboard" replace />;
  }

  const clerkConfigured = Boolean(
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY &&
      !String(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY).includes('replace_me')
  );

  const isFetching = fetchStatus === 'fetching';

  async function handleSocialSignUp(strategy: 'oauth_google' | 'oauth_github') {
    setFormError(null);
    if (!clerkConfigured) {
      setFormError('Configure VITE_CLERK_PUBLISHABLE_KEY to enable Clerk OAuth.');
      return;
    }
    const { error } = await signUp.sso({
      strategy,
      redirectUrl: '/onboarding',
      redirectCallbackUrl: '/sso-callback',
    });
    if (error) {
      setFormError(error.message ?? 'Social sign up failed.');
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!clerkConfigured) {
      setFormError('Configure VITE_CLERK_PUBLISHABLE_KEY in Frontend/.env to sign up with Clerk.');
      return;
    }

    const { error } = await signUp.password({
      emailAddress: email.trim(),
      password,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
    });

    if (error) {
      setFormError(error.message ?? 'Could not create account.');
      return;
    }

    if (signUp.status === 'complete') {
      await signUp.finalize({
        navigate: async ({ decorateUrl }) => {
          const dest = decorateUrl('/onboarding');
          if (dest.startsWith('http')) {
            window.location.href = dest;
          } else {
            navigate(dest);
          }
        },
      });
      return;
    }

    if (
      signUp.status === 'missing_requirements' &&
      signUp.unverifiedFields.includes('email_address')
    ) {
      const { error: sendErr } = await signUp.verifications.sendEmailCode();
      if (sendErr) {
        setFormError(sendErr.message ?? 'Failed to send verification code.');
        return;
      }
      setVerifying(true);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const { error } = await signUp.verifications.verifyEmailCode({
      code: verificationCode.trim(),
    });

    if (error) {
      setFormError(error.message ?? 'Invalid verification code.');
      return;
    }

    if (signUp.status === 'complete') {
      await signUp.finalize({
        navigate: async ({ decorateUrl }) => {
          const dest = decorateUrl('/onboarding');
          if (dest.startsWith('http')) {
            window.location.href = dest;
          } else {
            navigate(dest);
          }
        },
      });
    }
  }

  const globalError = formError ?? errors?.global?.[0]?.message ?? null;

  return (
    <AuthSplitLayout
      heroTitle="Join RecruitFlow"
      heroSubtitle="Follow these 3 quick phases to activate your recruitment workspace."
      activeStep={1}
    >
      <div className="space-y-2">
        <h1 className="text-3xl font-medium tracking-tight text-slate-900">
          {verifying ? 'Verify Your Email' : 'Create Recruiter Account'}
        </h1>
        <p className="text-slate-500 text-sm">
          {verifying
            ? `Enter the verification code sent to ${email}.`
            : 'Input your details to launch your organization workspace.'}
        </p>
      </div>

      {!verifying ? (
        <>
          <div className="grid grid-cols-2 gap-4">
            <SocialButton
              icon={<Chrome className="h-4 w-4 text-slate-700" />}
              label="Google"
              disabled={isFetching}
              onClick={() => void handleSocialSignUp('oauth_google')}
            />
            <SocialButton
              icon={<Github className="h-4 w-4 text-slate-800" />}
              label="GitHub"
              disabled={isFetching}
              onClick={() => void handleSocialSignUp('oauth_github')}
            />
          </div>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-slate-200" />
            <span className="bg-white px-4 text-xs font-medium text-slate-400 uppercase tracking-widest">
              Or
            </span>
          </div>

          <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputGroup
                label="First Name"
                placeholder="Jordan"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                error={errors?.fields?.firstName?.message}
              />
              <InputGroup
                label="Last Name"
                placeholder="Taylor"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                error={errors?.fields?.lastName?.message}
              />
            </div>

            <InputGroup
              label="Work Email"
              placeholder="jordan@company.com"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors?.fields?.emailAddress?.message}
            />

            <div className="space-y-1.5">
              <InputGroup
                label="Password"
                placeholder="Create a strong password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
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
              <p className="text-xs text-slate-400">Requires at least 8 symbols.</p>
            </div>

            <div id="clerk-captcha" />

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
              {isFetching ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        </>
      ) : (
        <form onSubmit={(e) => void handleVerifyCode(e)} className="space-y-4">
          <InputGroup
            label="Email Verification Code"
            placeholder="123456"
            type="text"
            required
            value={verificationCode}
            onChange={(e) => setVerificationCode(e.target.value)}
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
            {isFetching ? 'Verifying...' : 'Verify & Continue'}
          </button>

          <button
            type="button"
            onClick={() => void signUp.verifications.sendEmailCode()}
            className="w-full text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
          >
            Resend verification code
          </button>
        </form>
      )}

      <p className="text-center text-sm text-slate-500">
        Member of the team?{' '}
        <Link to="/sign-in" className="font-semibold text-slate-900 hover:underline">
          Log in
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
