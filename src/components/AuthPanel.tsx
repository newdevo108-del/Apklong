import { useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, Shield } from 'lucide-react';
import {
  registerDeveloperWithEmail,
  signInDeveloperWithEmail,
  signInDeveloperWithGoogle,
} from '../lib/firebase';

interface AuthPanelProps {
  heading?: string;
  subheading?: string;
  onSuccess?: () => void;
}

export function AuthPanel({
  heading = 'Sign In',
  subheading = 'Sign in to manage your profile and post reviews. Browsing and downloading remain open to everyone.',
  onSuccess,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInDeveloperWithGoogle();
      onSuccess?.();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setError('Browser blocked the sign-in popup. Please allow popups for this site.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setError(
          `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'register') {
        await registerDeveloperWithEmail(email.trim(), password, displayName);
        setNotice('Account created. A verification email has been sent — verify it before publishing.');
      } else {
        await signInDeveloperWithEmail(email.trim(), password);
      }
      onSuccess?.();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In above, or enable Email/Password under Firebase Console → Authentication → Sign-in method.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Invalid email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An account with that email already exists. Try signing in instead.');
      } else if (code === 'auth/weak-password') {
        setError('Password must be at least 6 characters.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto rounded-2xl bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 p-6 md:p-8">
      <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-4">
        <Shield className="w-5 h-5" />
      </div>
      <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
        {heading}
      </h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        {subheading}
      </p>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="mt-6 w-full h-11 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-medium text-sm inline-flex items-center justify-center gap-2.5 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
        <span>Continue with Google</span>
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        <span>or email</span>
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
      </div>

      <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1319] mb-4">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError('');
          }}
          className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError('');
          }}
          className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'register'
              ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Create account
        </button>
      </div>

      <form onSubmit={handleEmailSubmit} className="space-y-3">
        {mode === 'register' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Developer name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Northstar Studio"
              className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Email address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="dev@example.com"
            className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Password
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1319] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-3 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-3 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-10 mt-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Mail className="w-4 h-4" />
          <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign in with email' : 'Create developer account'}</span>
        </button>
      </form>
    </div>
  );
}
