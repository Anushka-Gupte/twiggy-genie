'use client';

import {
  CITIES,
  DIET_TYPES,
  KNOWN_ALLERGENS,
  type DietType,
} from '@twiggy/shared';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Store,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { sanitizeRedirectPath, useApp } from '@/context/AppContext';
import {
  loginUser,
  requestPasswordReset,
  resetUserPassword,
  signupUser,
} from '@/lib/api-client';
import { TwiggyLogoMark } from './TwiggyLogo';

interface AuthScreenProps {
  mode: 'login' | 'signup';
}

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  address?: string;
  budget?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthModal({ mode }: AuthScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, bootstrapping, handleAuthenticated } = useApp();

  const redirectTo = sanitizeRedirectPath(searchParams.get('redirect'), '/');
  const sessionExpired = searchParams.get('expired') === '1';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCodeSent, setResetCodeSent] = useState<string | null>(null);
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);

  // Shared auth fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Signup-only profile fields
  const [name, setName] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState<string>('500');

  // Logged-in users should not unnecessarily remain on /login or /signup
  useEffect(() => {
    if (!bootstrapping && isAuthenticated) {
      router.replace(redirectTo);
    }
  }, [bootstrapping, isAuthenticated, redirectTo, router]);

  function clearFieldError(field: keyof FieldErrors) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function toggleAllergen(allergen: string) {
    setAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen],
    );
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) return;
    setAllergens((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setCustomAllergen('');
  }

  function validateForm(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Please enter your password.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        errors.name = 'Please enter your full name.';
      }
      if (!address.trim()) {
        errors.address = 'Please enter your delivery address.';
      }
      const parsedBudget = Number(budget);
      if (!Number.isFinite(parsedBudget) || parsedBudget < 100 || parsedBudget > 20000) {
        errors.budget = 'Budget must be between ₹100 and ₹20,000.';
      }
    }

    return errors;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const errors = validateForm();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginUser({ email: email.trim(), password });
        setSuccessMessage('Signed in successfully. Redirecting...');
        handleAuthenticated(res.token, res.profile);
        router.replace(redirectTo);
      } else {
        const res = await signupUser({
          email: email.trim(),
          password,
          name: name.trim(),
          city,
          address: address.trim(),
          diet,
          allergens,
          budget: Math.round(Number(budget) || 500),
        });
        setSuccessMessage('Account created. Opening Twiggy Genie...');
        handleAuthenticated(res.token, res.profile);
        router.replace(redirectTo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function openForgotPassword() {
    setResetMode(true);
    setResetStep('request');
    setResetCodeSent(null);
    setResetCodeInput('');
    setNewPassword('');
    setConfirmNewPassword('');
    setError(null);
    setSuccessMessage(null);
    setFieldErrors({});
  }

  function exitForgotPassword(banner?: string) {
    setResetMode(false);
    setResetStep('request');
    setResetCodeSent(null);
    setResetCodeInput('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPassword('');
    setError(null);
    setSuccessMessage(banner ?? null);
  }

  async function handleRequestResetCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    if (!email.trim() || !EMAIL_REGEX.test(email.trim())) {
      setError('Please enter a valid account email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await requestPasswordReset(email.trim());
      setResetCodeSent(res.reset_code);
      setResetCodeInput(res.reset_code);
      setResetStep('confirm');
      setSuccessMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    if (!resetCodeInput.trim()) {
      setError('Enter the 6-character verification code.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await resetUserPassword({
        email: email.trim(),
        reset_code: resetCodeInput.trim(),
        new_password: newPassword,
      });
      exitForgotPassword(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  }

  const customAddedAllergens = allergens.filter(
    (a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a),
  );

  const inputBase =
    'w-full rounded-xl bg-white border px-3.5 py-2.5 text-sm text-[#252525] placeholder:text-[#858585]/80 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#F36B43]/20';

  const alternateHref =
    mode === 'login'
      ? redirectTo !== '/'
        ? `/signup?redirect=${encodeURIComponent(redirectTo)}`
        : '/signup'
      : redirectTo !== '/'
        ? `/login?redirect=${encodeURIComponent(redirectTo)}`
        : '/login';

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#FFF8F1] text-[#252525] overflow-x-hidden">
      {/* Left Section: Editorial Brand & Food Photography Hero */}
      <section
        aria-label="Twiggy Genie food showcase"
        className="relative w-full lg:w-1/2 min-h-[270px] sm:min-h-[320px] lg:min-h-screen overflow-hidden flex flex-col justify-between bg-[#252525]"
      >
        <img
          src="/auth-food-hero.jpg"
          alt="Overhead Indian vegetarian thali featuring paneer curry, dal, aloo gobi, basmati rice, raita, gulab jamun, crispy papad, and warm naan on a wooden table"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/10 to-black/80"
        />

        {/* Top Bar: Compact Brand Identity (left) + Translucent Guardrails Pill (right) */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 p-5 sm:p-7 lg:p-10">
          <Link href="/" className="flex items-center gap-2.5">
            <TwiggyLogoMark className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#FFF8F1] p-1 shadow-md shadow-black/25 shrink-0" />
            <div className="leading-tight">
              <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white block">
                Twiggy Genie
              </span>
              <span className="text-[11px] font-medium text-white/80 block">
                AI Food Discovery &amp; Ordering
              </span>
            </div>
          </Link>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/30 backdrop-blur-md border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-medium text-white/95">
            <ShieldCheck className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            <span>Diet &amp; allergen checks</span>
          </div>
        </div>

        {/* Bottom-Left Editorial Copy directly over the photography */}
        <div className="relative z-10 p-5 sm:p-7 lg:p-10 pt-8 space-y-4 lg:space-y-5">
          <div className="max-w-lg space-y-2.5">
            <h2 className="font-display text-2xl sm:text-3xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.12] drop-shadow-xs">
              Good food. Made personal.
            </h2>
            <p className="text-xs sm:text-sm lg:text-[15px] text-white/90 leading-relaxed max-w-md">
              Tell Genie what you&apos;re craving. Discover meals that match your taste,
              preferences and budget.
            </p>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/12 backdrop-blur-md border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-medium text-white/95 whitespace-nowrap">
              <Store className="w-3.5 h-3.5 text-[#F36B43] shrink-0" aria-hidden="true" />
              120+ Restaurants
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/12 backdrop-blur-md border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-medium text-white/95 whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5 text-[#F36B43] shrink-0" aria-hidden="true" />
              Smart Recommendations
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/12 backdrop-blur-md border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-medium text-white/95 whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[#F36B43] shrink-0" aria-hidden="true" />
              Live Order Tracking
            </span>
          </div>
        </div>
      </section>

      {/* Right Section: Sign-in / Sign-up Form Panel */}
      <main className="w-full lg:w-1/2 flex flex-col justify-center items-center px-4 sm:px-8 lg:px-12 py-6 sm:py-8 lg:py-10 bg-[#FFF8F1]">
        <div className="w-full max-w-[440px]">
          <Link
            href="/"
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6560] hover:text-[#252525] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Discover
          </Link>

          <div className="bg-white rounded-2xl border border-[#E9E2DA] shadow-[0_10px_35px_rgba(37,37,37,0.06)] p-6 sm:p-8 space-y-6">
            {resetMode && mode === 'login' ? (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => exitForgotPassword()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B6560] hover:text-[#252525] mb-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign in
                  </button>
                  <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#252525]">
                    Reset your password
                  </h1>
                  <p className="text-sm text-[#858585]">
                    {resetStep === 'request'
                      ? 'Enter your account email to generate a 10-minute verification code.'
                      : 'Enter your verification code and choose a new password.'}
                  </p>
                </div>

                {resetStep === 'request' ? (
                  <form onSubmit={handleRequestResetCode} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="reset-email"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Email address
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setError(null);
                        }}
                        placeholder="Enter your account email"
                        className={`${inputBase} border-[#E9E2DA] focus:border-[#F36B43]`}
                      />
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium"
                      >
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm shadow-sm shadow-[#F36B43]/30 transition-all flex items-center justify-center gap-2"
                    >
                      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                      {loading ? 'Generating code...' : 'Send Reset Code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmResetPassword} noValidate className="space-y-4">
                    {resetCodeSent && (
                      <div className="rounded-xl bg-[#FFF4EB] border border-[#F3D2BE] px-4 py-3 space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D94E26]">
                          One-Time Verification Code (valid 10 min)
                        </p>
                        <p className="font-mono text-lg font-bold tracking-[0.2em] text-[#111111]">
                          {resetCodeSent}
                        </p>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="reset-code"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Verification code
                      </label>
                      <input
                        id="reset-code"
                        type="text"
                        value={resetCodeInput}
                        onChange={(e) => {
                          setResetCodeInput(e.target.value.toUpperCase());
                          setError(null);
                        }}
                        placeholder="6-character code"
                        className={`${inputBase} font-mono tracking-widest uppercase border-[#E9E2DA] focus:border-[#F36B43]`}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="reset-new-password"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        New password
                      </label>
                      <div className="relative">
                        <input
                          id="reset-new-password"
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            setError(null);
                          }}
                          placeholder="Create a new password (6+ chars)"
                          className={`${inputBase} pr-11 border-[#E9E2DA] focus:border-[#F36B43]`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#858585] hover:text-[#252525]"
                        >
                          {showNewPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reset-confirm-password"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Confirm new password
                      </label>
                      <input
                        id="reset-confirm-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setConfirmNewPassword(e.target.value);
                          setError(null);
                        }}
                        placeholder="Re-enter your new password"
                        className={`${inputBase} border-[#E9E2DA] focus:border-[#F36B43]`}
                      />
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium"
                      >
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm shadow-sm shadow-[#F36B43]/30 transition-all flex items-center justify-center gap-2"
                    >
                      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                      {loading ? 'Updating password...' : 'Update Password'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#252525]">
                {mode === 'login' ? 'Welcome back!' : 'Create your account'}
              </h1>
              <p className="text-sm text-[#858585]">
                {mode === 'login'
                  ? 'Sign in to discover your next favourite meal.'
                  : 'Set your taste, dietary and budget preferences once.'}
              </p>
            </div>

            {sessionExpired && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 font-medium"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>Your session expired. Sign in again to continue where you left off.</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[#252525] mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearFieldError('name');
                    }}
                    placeholder="Enter your full name"
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                    className={`${inputBase} ${
                      fieldErrors.name
                        ? 'border-red-400 focus:border-red-500'
                        : 'border-[#E9E2DA] focus:border-[#F36B43]'
                    }`}
                  />
                  {fieldErrors.name && (
                    <p id="auth-name-error" className="mt-1 text-xs text-red-600">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
              )}

              {/* Email Field */}
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#252525] mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                  placeholder="Enter your email address"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                  className={`${inputBase} ${
                    fieldErrors.email
                      ? 'border-red-400 focus:border-red-500'
                      : 'border-[#E9E2DA] focus:border-[#F36B43]'
                  }`}
                />
                {fieldErrors.email && (
                  <p id="auth-email-error" className="mt-1 text-xs text-red-600">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#252525]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={openForgotPassword}
                      className="text-xs font-medium text-[#F36B43] hover:text-[#E25B34] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43]/40 rounded transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError('password');
                    }}
                    placeholder={
                      mode === 'login' ? 'Enter your password' : 'Create a password (6+ chars)'
                    }
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                    className={`${inputBase} pr-11 ${
                      fieldErrors.password
                        ? 'border-red-400 focus:border-red-500'
                        : 'border-[#E9E2DA] focus:border-[#F36B43]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#858585] hover:text-[#252525] hover:bg-[#FFF8F1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43]/40 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="auth-password-error" className="mt-1 text-xs text-red-600">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {/* Signup-Only Fields */}
              {mode === 'signup' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="auth-city"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        City
                      </label>
                      <select
                        id="auth-city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className={`${inputBase} border-[#E9E2DA] focus:border-[#F36B43]`}
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="auth-diet"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Diet
                      </label>
                      <select
                        id="auth-diet"
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as DietType)}
                        className={`${inputBase} border-[#E9E2DA] focus:border-[#F36B43]`}
                      >
                        {DIET_TYPES.map((d) => (
                          <option key={d} value={d}>
                            {d.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="auth-address"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Delivery address
                      </label>
                      <input
                        id="auth-address"
                        type="text"
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          clearFieldError('address');
                        }}
                        placeholder="12 MG Road, Indiranagar"
                        aria-invalid={Boolean(fieldErrors.address)}
                        aria-describedby={fieldErrors.address ? 'auth-address-error' : undefined}
                        className={`${inputBase} ${
                          fieldErrors.address
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-[#E9E2DA] focus:border-[#F36B43]'
                        }`}
                      />
                      {fieldErrors.address && (
                        <p id="auth-address-error" className="mt-1 text-xs text-red-600">
                          {fieldErrors.address}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="auth-budget"
                        className="block text-xs font-semibold text-[#252525] mb-1.5"
                      >
                        Budget (₹)
                      </label>
                      <input
                        id="auth-budget"
                        type="number"
                        min={100}
                        max={20000}
                        step={50}
                        value={budget}
                        onChange={(e) => {
                          setBudget(e.target.value);
                          clearFieldError('budget');
                        }}
                        aria-invalid={Boolean(fieldErrors.budget)}
                        className={`${inputBase} ${
                          fieldErrors.budget
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-[#E9E2DA] focus:border-[#F36B43]'
                        }`}
                      />
                      {fieldErrors.budget && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.budget}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-0.5">
                    <label className="block text-xs font-semibold text-[#252525]">
                      Allergens to check &amp; restrict
                    </label>

                    <div className="flex flex-wrap gap-1.5">
                      {KNOWN_ALLERGENS.map((allergen) => {
                        const active = allergens.includes(allergen);
                        return (
                          <button
                            key={allergen}
                            type="button"
                            onClick={() => toggleAllergen(allergen)}
                            aria-pressed={active}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                              active
                                ? 'bg-[#FFF0EB] border-[#F36B43] text-[#C84A24]'
                                : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D] hover:border-[#F36B43]/60'
                            }`}
                          >
                            {allergen.replace('_', ' ')}
                          </button>
                        );
                      })}

                      {customAddedAllergens.map((allergen) => (
                        <span
                          key={allergen}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[#FFF0EB] border border-[#F36B43] text-[#C84A24]"
                        >
                          {allergen.replace('_', ' ')}
                          <button
                            type="button"
                            onClick={() => toggleAllergen(allergen)}
                            aria-label={`Remove ${allergen}`}
                            className="hover:text-[#252525]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customAllergen}
                        onChange={(e) => setCustomAllergen(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomAllergen();
                          }
                        }}
                        placeholder="Add custom allergen (e.g. sesame, mustard)"
                        aria-label="Add custom allergen"
                        className="flex-1 rounded-xl bg-white border border-[#E9E2DA] px-3 py-2 text-xs text-[#252525] placeholder:text-[#858585]/80 focus:outline-none focus:border-[#F36B43] focus:ring-2 focus:ring-[#F36B43]/20"
                      />
                      <button
                        type="button"
                        onClick={addCustomAllergen}
                        disabled={!customAllergen.trim()}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#FFF8F1] hover:bg-[#F36B43]/10 disabled:opacity-45 border border-[#E9E2DA] px-3 py-2 text-xs font-semibold text-[#252525] transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#F36B43]" /> Add
                      </button>
                    </div>
                  </div>
                </>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/25 px-3.5 py-2.5 text-xs text-[#26845B] font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#26845B] shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] rounded-xl bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 text-sm shadow-sm shadow-[#F36B43]/30 transition-all duration-150 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] focus-visible:ring-offset-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>

            {/* Sign up / Sign in Route Link */}
            <p className="text-center text-sm text-[#858585] pt-1">
              {mode === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <Link
                    href={alternateHref}
                    className="font-semibold text-[#F36B43] hover:text-[#E25B34] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43]/40 rounded transition-colors"
                  >
                    Sign up
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link
                    href={alternateHref}
                    className="font-semibold text-[#F36B43] hover:text-[#E25B34] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43]/40 rounded transition-colors"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </p>
              </>
            )}
          </div>

          <div
            aria-label="Account and ordering protections"
            className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#858585]"
          >
            <span className="inline-flex items-center gap-1.5">
              <UtensilsCrossed className="w-3.5 h-3.5 text-[#26845B]" aria-hidden="true" />
              Dietary checks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-[#26845B]" aria-hidden="true" />
              Budget controls
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#26845B]" aria-hidden="true" />
              Secure account
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
