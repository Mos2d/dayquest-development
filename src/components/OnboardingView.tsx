import React, { useState } from 'react';
import { ArrowRight, Check, ShieldCheck, Users } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_OPTIONS } from '../lib/constants';
import { UserAvatar } from './AvatarBadgeArt';
import { PWAInstallButton } from '../hooks/usePWAInstall';

interface Props {
  onStartDemo: (name: string, avatarId: string, avatarColor: string) => void;
  onGoogleLogin: () => Promise<{ ok: boolean; error?: string }>;
}

export const OnboardingView: React.FC<Props> = ({ onStartDemo, onGoogleLogin }) => {
  const [step, setStep] = useState<'welcome' | 'customize'>('welcome');
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState('falcon');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0].hex);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    const res = await onGoogleLogin();
    setLoading(false);
    if (!res.ok) {
      setError('Google Sign-In could not finish in this window. You can continue immediately with local mode.');
    }
  };

  const handleFinishDemo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter your display name to get started.');
      return;
    }
    onStartDemo(trimmed, avatarId, avatarColor);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0D1117] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 max-w-6xl w-full mx-auto">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          DayQuest
        </span>
        <PWAInstallButton compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left editorial intro */}
          <div className="lg:col-span-6 space-y-6">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.1] [text-wrap:balance]">
              Plan everyday life with calm focus.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
              Organize study blocks, Quran revision, chores, groceries, exercise, and rest in one quiet place — with optional family challenges and smart scheduling.
            </p>
            <div className="space-y-3 pt-2 text-sm text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300">
                  <Check className="h-4 w-4" />
                </span>
                <span>Partial progress, checklists, habits, and distraction-free focus timer</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300">
                  <Users className="h-4 w-4" />
                </span>
                <span>Private personal tasks with opt-in shared family lists &amp; rewards</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <span>Built for free-tier cloud sync and offline-friendly PWA install</span>
              </div>
            </div>
          </div>

          {/* Right onboarding card */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-6 sm:p-8 shadow-sm">
              {step === 'welcome' ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      Get started
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Sign in with Google for cloud sync across devices, or try DayQuest right away with sample data.
                    </p>
                  </div>

                  {error && (
                    <p role="alert" className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
                      {error}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={loading}
                    className="w-full min-h-[48px] flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-60"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
                    </svg>
                    <span>{loading ? 'Connecting…' : 'Continue with Google'}</span>
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                    <span className="px-3 text-xs text-slate-400">or</span>
                    <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep('customize');
                    }}
                    className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
                  >
                    <span>Set up profile &amp; try demo</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                    Sample data can be cleared anytime in Settings. Personal religious goals stay private and separate from Points rankings.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleFinishDemo} className="space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                        Create your profile
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Customize anytime in Settings.
                      </p>
                    </div>
                    <UserAvatar avatarId={avatarId} color={avatarColor} name={name || 'You'} size="lg" />
                  </div>

                  <div>
                    <label htmlFor="onboard-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Display name
                    </label>
                    <input
                      id="onboard-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setError('');
                      }}
                      placeholder="e.g., Youssof, Maya, Omar"
                      maxLength={60}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    {error && (
                      <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                        {error}
                      </p>
                    )}
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Avatar color
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={`Color ${c.name}`}
                          onClick={() => setAvatarColor(c.hex)}
                          className={`h-9 w-9 rounded-xl transition-transform ${
                            avatarColor === c.hex ? 'ring-2 ring-offset-2 ring-teal-600 dark:ring-offset-slate-900 scale-105' : ''
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Choose an avatar
                    </span>
                    <div className="grid grid-cols-6 gap-2 max-h-40 overflow-y-auto pr-1">
                      {AVATAR_OPTIONS.slice(0, 18).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-label={`Avatar ${opt.label}`}
                          onClick={() => setAvatarId(opt.id)}
                          className={`flex items-center justify-center rounded-2xl p-1 transition-all ${
                            avatarId === opt.id
                              ? 'ring-2 ring-teal-600 bg-teal-50 dark:bg-teal-900/30'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <UserAvatar avatarId={opt.id} color={avatarColor} name={name || 'You'} size="sm" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setStep('welcome')}
                      className="min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="flex-1 min-h-[46px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
                    >
                      Open DayQuest
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
