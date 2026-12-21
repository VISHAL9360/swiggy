import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { getSupabaseAuthClient } from '../lib/supabaseAuth';
import { defaultRouteForRole, useAuth } from '../lib/auth';
import { Button, Card, LoadingState, useToast } from '../components/ui';

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { exchangeSupabaseToken } = useAuth();
  const { showToast } = useToast();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const finishOAuth = async () => {
      const errorDesc = searchParams.get('error_description') || searchParams.get('error');
      if (errorDesc) {
        if (!cancelled) setError(decodeURIComponent(errorDesc.replace(/\+/g, ' ')));
        return;
      }

      const client = getSupabaseAuthClient();
      if (!client) {
        if (!cancelled) setError('Google login is not configured on this site yet.');
        return;
      }

      const roleParam = searchParams.get('role') || sessionStorage.getItem('bb_oauth_role') || 'STUDENT';
      const code = searchParams.get('code');

      try {
        if (code) {
          const { error: exErr } = await client.auth.exchangeCodeForSession(code);
          if (exErr) throw exErr;
        }

        const { data: sessionData, error: sErr } = await client.auth.getSession();
        if (sErr) throw sErr;

        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          throw new Error('Could not complete Google login. Please try again.');
        }

        const user = await exchangeSupabaseToken(accessToken, roleParam);
        sessionStorage.removeItem('bb_oauth_role');
        await client.auth.signOut({ scope: 'local' }).catch(() => {});

        if (!cancelled) {
          showToast({ title: `Welcome, ${user.full_name}!`, tone: 'success' });
          navigate(defaultRouteForRole(user.role), { replace: true });
        }
      } catch (err: any) {
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
        if (!cancelled) {
          setError(err?.message || 'Google login failed. Please try again.');
        }
      }
    };

    void finishOAuth();
    return () => {
      cancelled = true;
    };
  }, [exchangeSupabaseToken, navigate, searchParams, showToast]);

  if (error) {
    return (
      <div className="max-w-md mx-auto py-14">
        <Card padding="lg" className="text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-swiggy-red mx-auto" />
          <h1 className="text-[20px] font-extrabold text-swiggy-navy">Login Failed</h1>
          <p className="text-[13.5px] text-swiggy-text-secondary leading-relaxed">{error}</p>
          <Link to="/login">
            <Button fullWidth>
              <ArrowLeft className="h-4 w-4" />
              Back to Login
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="py-20">
      <LoadingState label="Completing your login..." />
    </div>
  );
}

export default AuthCallbackPage;
