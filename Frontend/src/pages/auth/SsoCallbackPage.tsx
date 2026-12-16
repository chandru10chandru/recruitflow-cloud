import { HandleSSOCallback } from '@clerk/react';
import { useNavigate } from 'react-router-dom';

export function SsoCallbackPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center bg-white text-slate-600 text-sm">
      <div className="space-y-2 text-center">
        <p className="font-medium text-slate-900">Completing authentication...</p>
        <HandleSSOCallback
          navigateToApp={({ session, decorateUrl }) => {
            const dest = decorateUrl(session?.currentTask ? '/onboarding' : '/dashboard');
            if (dest.startsWith('http')) {
              window.location.href = dest;
            } else {
              navigate(dest);
            }
          }}
          navigateToSignIn={() => navigate('/sign-in')}
          navigateToSignUp={() => navigate('/sign-up')}
        />
      </div>
    </div>
  );
}
