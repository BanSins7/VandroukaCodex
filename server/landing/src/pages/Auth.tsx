import { useState } from "react";
import { useTranslation } from "react-i18next";

export default function Auth() {
  const [isLogin, setIsLogin] = useState(false);
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6 text-black font-sans pt-24">
      
      <div className="w-full max-w-md bg-white p-8 md:p-10 rounded-3xl border border-black/5">
        <h1 className="text-3xl font-black uppercase tracking-tight mb-2">
          {isLogin ? t("landingAuth.welcomeBack") : t("landingAuth.createAccount")}
        </h1>
        <p className="text-gray-600 mb-8 text-sm font-light">
          {isLogin ? t("landingAuth.loginHint") : t("landingAuth.registerHint")}
        </p>

        <button className="w-full bg-white text-black font-bold uppercase tracking-wider py-4 rounded-xl flex items-center justify-center gap-3 mb-6 border border-black/10 hover:bg-white transition-colors">
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          {t("landingAuth.google")}
        </button>

        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1 h-px bg-black/10"></div>
          <span className="text-gray-500 text-xs uppercase tracking-widest font-semibold">{t("landingAuth.orEmail")}</span>
          <div className="flex-1 h-px bg-black/10"></div>
        </div>

        <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
          {!isLogin && (
            <div>
              <input type="text" placeholder={t("landingAuth.name")} className="w-full bg-white border border-black/5 rounded-xl px-4 py-4 text-black placeholder:text-black/30 focus:outline-none focus:border-black transition-colors" />
            </div>
          )}
          <div>
            <input type="email" placeholder={t("landingAuth.email")} className="w-full bg-white border border-black/5 rounded-xl px-4 py-4 text-black placeholder:text-black/30 focus:outline-none focus:border-black transition-colors" />
          </div>
          <div>
            <input type="password" placeholder={t("landingAuth.password")} className="w-full bg-white border border-black/5 rounded-xl px-4 py-4 text-black placeholder:text-black/30 focus:outline-none focus:border-black transition-colors" />
          </div>
          <button className="w-full bg-black text-white font-bold uppercase tracking-widest py-4 rounded-xl hover:bg-neutral-800 transition-colors mt-2">
            {isLogin ? t("landingAuth.login") : t("landingAuth.continue")}
          </button>
        </form>

        <div className="mt-8 text-center">
          <button 
            onClick={() => setIsLogin(!isLogin)} 
            className="text-gray-600 hover:text-black transition-colors text-sm"
          >
            {isLogin ? t("landingAuth.noAccount") : t("landingAuth.hasAccount")}
          </button>
        </div>
      </div>
    </div>
  );
}
