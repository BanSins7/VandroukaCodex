/** Recipient-facing transactional copy. User-authored names and trip titles stay verbatim. */
export type PublicMessageLocale = "ru" | "be" | "en" | "zh";

export function normalizePublicMessageLocale(value: unknown): PublicMessageLocale {
  const first = typeof value === "string" ? value.split(",")[0]?.trim().toLowerCase() ?? "" : "";
  if (/^be(?:-|$)/.test(first)) return "be";
  if (/^zh(?:-|$)/.test(first)) return "zh";
  if (/^en(?:-|$)/.test(first)) return "en";
  return "ru";
}

export function userMessageLocale(profile: unknown, requestLanguage?: unknown): PublicMessageLocale {
  const pref = profile && typeof profile === "object" && !Array.isArray(profile)
    ? (profile as Record<string, unknown>).language : undefined;
  return normalizePublicMessageLocale(typeof pref === "string" && pref.trim() ? pref : requestLanguage);
}

export function escapeMessageHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

type MailCopy = { subject: string; title: string; intro: string; action: string; footer: string };

export function emailVerificationCopy(locale: PublicMessageLocale, isLogin: boolean, minutes: number) {
  const copy: Record<PublicMessageLocale, {
    login: Omit<MailCopy,"footer">; verify: Omit<MailCopy,"footer">; code: string; page: string; expiry: string; ignore: string;
  }> = {
    ru: { login: { subject: "Код для входа в BELTRIP", title: "Вход в BELTRIP", intro: "Введите этот код на странице входа.", action: "Открыть BELTRIP" }, verify: { subject: "Код подтверждения BELTRIP", title: "Подтвердите email", intro: "Введите этот код, чтобы завершить регистрацию.", action: "Открыть BELTRIP" }, code: "Код", page: "Страница", expiry: `Код действует ${minutes} минут.`, ignore: "Если вы не запрашивали код, проигнорируйте письмо." },
    be: { login: { subject: "Код для ўваходу ў BELTRIP", title: "Уваход у BELTRIP", intro: "Увядзіце гэты код на старонцы ўваходу.", action: "Адкрыць BELTRIP" }, verify: { subject: "Код пацвярджэння BELTRIP", title: "Пацвердзіце email", intro: "Увядзіце гэты код, каб завяршыць рэгістрацыю.", action: "Адкрыць BELTRIP" }, code: "Код", page: "Старонка", expiry: `Код дзейнічае ${minutes} хвілін.`, ignore: "Калі вы не запытвалі код, праігнаруйце ліст." },
    en: { login: { subject: "BELTRIP sign-in code", title: "Sign in to BELTRIP", intro: "Enter this code on the sign-in page.", action: "Open BELTRIP" }, verify: { subject: "BELTRIP verification code", title: "Verify your email", intro: "Enter this code to complete registration.", action: "Open BELTRIP" }, code: "Code", page: "Page", expiry: `Code expires in ${minutes} minutes.`, ignore: "If you didn't request this code, ignore this email." },
    zh: { login: { subject: "BELTRIP 登录验证码", title: "登录 BELTRIP", intro: "请在登录页面输入此验证码。", action: "打开 BELTRIP" }, verify: { subject: "BELTRIP 邮箱验证码", title: "验证您的邮箱", intro: "请输入此验证码以完成注册。", action: "打开 BELTRIP" }, code: "验证码", page: "页面", expiry: `验证码在 ${minutes} 分钟后失效。`, ignore: "如果您没有请求验证码，请忽略此邮件。" },
  };
  const data = copy[locale];
  return { ...(isLogin ? data.login : data.verify), code: data.code, page: data.page, footer: `${data.expiry} ${data.ignore}` };
}

export function passwordResetEmailCopy(locale: PublicMessageLocale, url: string) {
  const copies: Record<PublicMessageLocale, { subject: string; text: string }> = {
    ru: { subject: "Сброс пароля BELTRIP", text: `Перейдите по ссылке для сброса пароля: ${url}` },
    be: { subject: "Скід пароля BELTRIP", text: `Перайдзіце па спасылцы, каб скінуць пароль: ${url}` },
    en: { subject: "Reset your BELTRIP password", text: `Follow this link to reset your password: ${url}` },
    zh: { subject: "重置 BELTRIP 密码", text: `请使用以下链接重置密码：${url}` },
  };
  return copies[locale];
}

export function friendRequestEmailCopy(locale: PublicMessageLocale, inviter: string, url: string) {
  const copies: Record<PublicMessageLocale, { subject: string; intro: string; action: string }> = {
    ru: { subject: `BELTRIP — заявка в друзья от ${inviter}`, intro: `${inviter} хочет добавить вас в друзья в BELTRIP.`, action: "Открыть заявку" },
    be: { subject: `BELTRIP — заяўка ў сябры ад ${inviter}`, intro: `${inviter} хоча дадаць вас у сябры ў BELTRIP.`, action: "Адкрыць заяўку" },
    en: { subject: `BELTRIP — friend request from ${inviter}`, intro: `${inviter} wants to add you as a friend on BELTRIP.`, action: "View request" },
    zh: { subject: `BELTRIP — 来自 ${inviter} 的好友请求`, intro: `${inviter} 想在 BELTRIP 上添加您为好友。`, action: "查看请求" },
  };
  const copy = copies[locale];
  return { ...copy, text: `${copy.intro}\n\n${copy.action}: ${url}` };
}

export function tripInviteEmailCopy(locale: PublicMessageLocale, inviter: string, trip: string, url: string) {
  const copies: Record<PublicMessageLocale, { subject: string; intro: string; action: string }> = {
    ru: { subject: `Приглашение в поездку «${trip}» на BELTRIP`, intro: `${inviter} приглашает вас в поездку «${trip}» на BELTRIP.`, action: "Посмотреть приглашение" },
    be: { subject: `Запрашэнне ў паездку «${trip}» у BELTRIP`, intro: `${inviter} запрашае вас у паездку «${trip}» у BELTRIP.`, action: "Прагледзець запрашэнне" },
    en: { subject: `BELTRIP trip invitation: ${trip}`, intro: `${inviter} invited you to join “${trip}” on BELTRIP.`, action: "View invitation" },
    zh: { subject: `BELTRIP 行程邀请：${trip}`, intro: `${inviter} 邀请您参加 BELTRIP 上的“${trip}”行程。`, action: "查看邀请" },
  };
  const copy = copies[locale];
  return { ...copy, text: `${copy.intro}\n\n${copy.action}: ${url}` };
}

/** Minimal email HTML: escape external/user-authored strings, only link to a generated application URL. */
export function actionEmailHtml(title: string, intro: string, action: string, url: string) {
  return `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#23312b"><h2>BELTRIP</h2><h3>${escapeMessageHtml(title)}</h3><p>${escapeMessageHtml(intro)}</p><p><a href="${escapeMessageHtml(url)}">${escapeMessageHtml(action)}</a></p></div>`;
}
