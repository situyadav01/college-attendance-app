import { useState } from "react";
import { CheckCircle2, GraduationCap, ShieldCheck, Sparkles } from "lucide-react";
import { ThemeToggle } from "./ui/primitives";
import { useCollege } from "../context/CollegeContext";
import { AUTH_IMAGES } from "../lib/authImages";

/**
 * Shared split-screen auth shell with responsive campus photography:
 * - variant="login": wide campus photo (top text cropped out), 55/45 split, headline + 3 trust points
 * - variant="signup": academic building photo with "I ♥ GECWC" sign preserved clear at bottom-left
 * - variant="compact": lighter 45/55 variant for Setup, Forgot/Reset Password, OTP, Claim, Change Password
 */
export default function AuthShell({ variant = "compact", headline, subtitle, children }) {
  const { college } = useCollege() || {};
  const [imgFailed, setImgFailed] = useState(false);

  const displayName = college?.name || "College Attendance Portal";
  const shortCode = college?.code || "ERP";
  const city = college?.city || "";
  const logoUrl = college?.logoUrl || "";

  const imgKey = variant === "signup" ? "signup" : "login";
  const img = AUTH_IMAGES[imgKey];
  const isSignup = variant === "signup";
  const isLogin = variant === "login";

  const resolvedHeadline =
    headline ||
    (isLogin
      ? "Smart attendance for every class"
      : isSignup
      ? "Join your college on one platform"
      : "Secure campus attendance portal");

  const resolvedSubtitle =
    subtitle ||
    (isLogin
      ? "Track lectures, manage approvals, and keep every semester's attendance transparent."
      : isSignup
      ? "Create your account, verify your email, and connect with your department."
      : "");

  return (
    <div className={`auth-page auth-page--${variant}`}>
      {/* Theme toggle pinned top-right (above banner on mobile) */}
      <div className="auth-theme-slot">
        <ThemeToggle compact />
      </div>

      {/* Campus Photography Panel */}
      <aside className="auth-hero" aria-label="Campus portal overview">
        {!imgFailed && (
          <div
            className="auth-hero-media"
            style={{ backgroundImage: `url("${img.lqip}")` }}
            aria-hidden="true"
          >
            <picture>
              <source
                type="image/avif"
                srcSet={img.avifSrcSet}
                sizes={isLogin || isSignup ? "(max-width: 1023px) 100vw, 55vw" : "(max-width: 1023px) 100vw, 45vw"}
              />
              <source
                type="image/webp"
                srcSet={img.webpSrcSet}
                sizes={isLogin || isSignup ? "(max-width: 1023px) 100vw, 55vw" : "(max-width: 1023px) 100vw, 45vw"}
              />
              <img
                src={img.fallbackSrc}
                srcSet={img.jpgSrcSet}
                sizes={isLogin || isSignup ? "(max-width: 1023px) 100vw, 55vw" : "(max-width: 1023px) 100vw, 45vw"}
                width={img.width}
                height={img.height}
                alt=""
                aria-hidden="true"
                decoding="async"
                fetchpriority="high"
                onError={() => setImgFailed(true)}
                className="auth-hero-img"
              />
            </picture>
          </div>
        )}

        {/* Calm deep-blue gradient scrim (signup scrim stays strictly in upper sky area) */}
        <div className={`auth-scrim auth-scrim--${variant}`} aria-hidden="true" />

        {/* Top: Real college logo + name from College Settings */}
        <div className="auth-hero-brand flex flex-col gap-3">
          <div className="flex items-center gap-3 pr-12 lg:pr-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${displayName} logo`}
                width={44}
                height={44}
                className="h-10 w-10 sm:h-11 sm:w-11 rounded-lg object-contain bg-white p-0.5 border border-white/25 shrink-0 shadow-sm"
              />
            ) : (
              <div className="h-10 w-10 rounded-lg grid place-items-center bg-white/15 border border-white/25 text-white shrink-0">
                <GraduationCap className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-semibold text-white leading-snug drop-shadow-sm truncate sm:whitespace-normal">
                {displayName}
              </div>
              {city && (
                <div className="text-xs text-slate-200/90 drop-shadow-sm truncate">
                  {city}
                </div>
              )}
            </div>
          </div>

          {/* Signup headline placed strictly in the top sky area so bottom-left "I ♥ GECWC" sign stays clear */}
          {isSignup && (
            <div className="max-w-md pt-1 sm:pt-3">
              <h1 className="m-0 text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white leading-tight drop-shadow-sm">
                {resolvedHeadline}
              </h1>
              {resolvedSubtitle && (
                <p className="hidden sm:block m-0 mt-2 text-sm text-slate-100/90 leading-relaxed drop-shadow-sm">
                  {resolvedSubtitle}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bottom: Login headline + 3 concise trust points (never shown on signup so sign stays unobstructed) */}
        {isLogin && (
          <div className="auth-hero-copy max-w-lg mt-auto pt-4">
            <h1 className="m-0 text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white leading-tight drop-shadow-sm">
              {resolvedHeadline}
            </h1>
            <p className="hidden sm:block m-0 mt-2 text-sm text-slate-100/90 leading-relaxed drop-shadow-sm">
              {resolvedSubtitle}
            </p>
            <div className="hidden lg:flex flex-wrap gap-2.5 mt-5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/35 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                Real-time attendance
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/35 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                <ShieldCheck className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                Secure sign-in
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/35 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5 text-amber-200 shrink-0" aria-hidden="true" />
                Easy to use
              </span>
            </div>
          </div>
        )}

        {/* Compact variant subtle headline */}
        {variant === "compact" && (
          <div className="auth-hero-copy max-w-sm mt-auto pt-2 hidden sm:block">
            <h1 className="m-0 text-xl lg:text-2xl font-bold tracking-tight text-white leading-tight drop-shadow-sm">
              {resolvedHeadline}
            </h1>
            <div className="mt-2 text-xs text-slate-200/80">
              {shortCode} · Attendance Management Portal
            </div>
          </div>
        )}
      </aside>

      {/* Right Column: Solid Form Card */}
      <main className="auth-main">{children}</main>
    </div>
  );
}
