import fs from "node:fs";
function setPath(o, p, v){const ps=p.split(".");let c=o;for(let i=0;i<ps.length-1;i++){if(c[ps[i]]==null||typeof c[ps[i]]!=="object")c[ps[i]]={};c=c[ps[i]];}c[ps[ps.length-1]]=v;return o;}
const idx = {"ru":0,"en":1,"be":2,"zh":3};
const ex = {
  // ── Pricing page (legacy hardcoded RU) ──────────────────────────────────────
  "pricing.descFree": ["Для первого знакомства — базовые функции для планирования.", "Get started — basic planning features.", "Для першага знаёмства — базавыя функцыі планавання.", "入门体验 — 基础规划功能。"],
  "pricing.descPaid": ["Для активных путешественников — безлимит и групповые поездки.", "For active travelers — unlimited routes and group trips.", "Для актыўных падарожнікаў — безліміт і групавыя падарожжы.", "适合活跃旅行者 — 无限路线和团体行程。"],
  "pricing.descEscort": ["Полный сервис с персональным менеджером и бронированием.", "Full service with a personal manager and booking.", "Поўны сэрвіс з персанальным менеджарам і браніраваннем.", "包含专属管家和预订的全方位服务。"],
  "pricing.featureHeader": ["Функция", "Feature", "Функцыя", "功能"],

  // Comparison features (12 rows)
  "pricing.feat.points": ["Точки в маршруте", "Route points", "Кропкі ў маршруце", "路线点位"],
  "pricing.feat.budget": ["Расчёт бюджета", "Budget calculation", "Разлік бюджэту", "预算计算"],
  "pricing.feat.pdf": ["Экспорт в PDF", "PDF export", "Экспарт у PDF", "PDF 导出"],
  "pricing.feat.map": ["Интерактивная карта", "Interactive map", "Інтэрактыўная карта", "交互式地图"],
  "pricing.feat.mapBasic": ["Базовая", "Basic", "Базавая", "基础"],
  "pricing.feat.pointsUpTo5": ["до 5", "up to 5", "да 5", "最多 5"],
  "pricing.feat.organizer": ["Личный кабинет организатора", "Organizer dashboard", "Асабісты кабінет арганізатара", "组织者面板"],
  "pricing.feat.groupChat": ["Групповой чат", "Group chat", "Групавы чат", "群聊"],
  "pricing.feat.invite": ["Приглашение участников", "Invite members", "Запрашэнне ўдзельнікаў", "邀请成员"],
  "pricing.feat.notifications": ["Push-уведомления", "Push notifications", "Push-апавяшчэнні", "推送通知"],
  "pricing.feat.history": ["История поездок", "Trip history", "Гісторыя падарожжаў", "行程历史"],
  "pricing.feat.tickets": ["Бронирование билетов", "Ticket booking", "Браніраванне квіткоў", "预订门票"],
  "pricing.feat.hotels": ["Бронирование отелей", "Hotel booking", "Браніраванне гасцініц", "预订酒店"],
  "pricing.feat.transfer": ["Заказ трансфера", "Transfer booking", "Заказ трансфера", "接送服务"],
  "pricing.feat.support247": ["Поддержка 24/7", "24/7 Support", "Падтрымка 24/7", "24/7 全天候支持"],

  // FAQ items
  "pricing.faq.freeTrial.q": ["Можно ли попробовать бесплатно?", "Can I try it for free?", "Ці магу я паспрабаваць бясплатна?", "可以免费试用吗？"],
  "pricing.faq.freeTrial.a": ["Да. Тариф Free доступен сразу после регистрации без ввода банковской карты. Вы можете пользоваться всеми базовыми функциями без ограничения по времени.", "Yes. The Free plan is available right after registration, without entering a bank card. You can use all basic features with no time limit.", "Так. Тарыф Free даступны адразу пасля рэгістрацыі без уводу банкаўскай карты. Вы можаце карыстацца ўсімі базавымі функцыямі без абмежавання па часе.", "是的。免费套餐无需银行卡，注册后立即可用。所有基础功能均无时间限制。"],
  "pricing.faq.howToPay.q": ["Как оплатить подписку?", "How do I pay for a subscription?", "Як аплаціць падпіску?", "如何支付订阅？"],
  "pricing.faq.howToPay.a": ["Оплата через bePaid — белорусский платёжный шлюз. Принимаются карты Visa, Mastercard, Maestro. Данные карты не хранятся на наших серверах.", "Payment through bePaid — a Belarusian payment gateway. Visa, Mastercard and Maestro cards are accepted. Card data is not stored on our servers.", "Аплата праз bePaid — беларускі плацежны шлюз. Прымаюцца карты Visa, Mastercard, Maestro. Даныя карты не захоўваюцца на нашых серверах.", "通过 bePaid（白俄罗斯支付网关）付款。支持 Visa、Mastercard 和 Maestro 卡。卡信息不会存储在我们的服务器上。"],
  "pricing.faq.cancel.q": ["Можно ли отменить подписку?", "Can I cancel my subscription?", "Ці магу я адмяніць падпіску?", "可以取消订阅吗？"],
  "pricing.faq.cancel.a": ["Да, в любой момент в разделе «Настройки → Подписка». Доступ ко всем функциям сохраняется до конца оплаченного периода.", "Yes, at any time in Settings → Subscription. Access to all features remains until the end of the paid period.", "Так, у любы момант у раздзеле «Налады → Падпіска». Доступ да ўсіх функцый захоўваецца да канца аплачанага перыяду.", "可以，随时在 设置 → 订阅 中取消。在已支付周期结束前所有功能仍可使用。"],
  "pricing.faq.escort.q": ["Что входит в тариф Escort?", "What does the Escort plan include?", "Што ўваходзіць у тарыф Escort?", "Escort 套餐包含什么？"],
  "pricing.faq.escort.a": ["Персональный менеджер берёт на себя бронирование билетов, отелей и трансфера. Онлайн-поддержка 24/7 в течение всей поездки. Идеально для тех, кто хочет путешествовать без забот.", "A personal manager handles booking of tickets, hotels and transfers. 24/7 online support throughout your trip. Ideal for those who want to travel worry-free.", "Персанальны менеджар бярэ на сябе браніраванне квіткоў, гасцініц і трансфера. Анлайн-падтрымка 24/7 на працягу ўсяго падарожжа. Ідэальна для тых, хто хоча падарожнічаць без клопатаў.", "专属管家负责机票、酒店和接送预订。整个行程期间提供 24/7 在线支持。适合想要无忧出行的旅行者。"],

  // ── Document/legal pages ─────────────────────────────────────────────────────
  "legal.documents": ["Документы", "Documents", "Дакументы", "文档"],
  "legal.lastUpdated": ["Последнее обновление: {{date}}", "Last updated: {{date}}", "Апошняе абнаўленне: {{date}}", "最后更新：{{date}}"],
  "legal.dateValue": ["1 января 2026 г.", "1 January 2026", "1 студзеня 2026 г.", "2026 年 1 月 1 日"],

  // Privacy policy
  "privacy.title": ["Политика конфиденциальности", "Privacy Policy", "Палітыка канфідэнцыяльнасці", "隐私政策"],
  "privacy.s1Title": ["1. Общие положения", "1. General Provisions", "1. Агульныя палажэнні", "1. 一般条款"],
  "privacy.s1Text": ["Настоящая Политика конфиденциальности описывает, как платформа Vandrouka (далее — «Платформа», «мы») собирает, использует и защищает информацию, которую вы предоставляете при использовании наших услуг.", "This Privacy Policy describes how the Vandrouka platform (the \"Platform\", \"we\") collects, uses and protects the information you provide when using our services.", "Гэтая Палітыка канфідэнцыяльнасці апісвае, як платформа Vandrouka (далей — «Платформа», «мы») збірае, выкарыстоўвае і абараняе інфармацыю, якую вы падаеце пры карыстанні нашымі паслугамі.", "本隐私政策介绍 Vandrouka 平台（以下简称\"平台\"、\"我们\"）如何收集、使用和保护您在使用我们服务时提供的信息。"],
  "privacy.s2Title": ["2. Какие данные мы собираем", "2. What data we collect", "2. Якія даныя мы збіраем", "2. 我们收集哪些数据"],
  "privacy.s2Item1": ["Данные аккаунта: имя, адрес электронной почты при регистрации.", "Account data: name and email address at registration.", "Даныя акаўнта: імя і адрас электроннай пошты пры рэгістрацыі.", "账户数据：注册时的姓名和电子邮件地址。"],
  "privacy.s2Item2": ["Данные использования: маршруты, выбранные активности, настройки.", "Usage data: routes, selected activities, settings.", "Даныя выкарыстання: маршруты, выбраныя актыўнасці, налады.", "使用数据：路线、已选活动、设置。"],
  "privacy.s2Item3": ["Технические данные: тип браузера, операционная система, IP-адрес.", "Technical data: browser type, operating system, IP address.", "Тэхнічныя даныя: тып браўзера, аперацыйная сістэма, IP-адрас.", "技术数据：浏览器类型、操作系统、IP 地址。"],
  "privacy.s2Item4": ["Данные геолокации: только с вашего явного разрешения, для определения города отправления.", "Geolocation data: only with your explicit consent, to determine the departure city.", "Даныя геалакацыі: толькі з вашага відавочнага дазволу, для вызначэння горада адпраўлення.", "地理位置数据：仅在您明确同意后用于确定出发城市。"],
  "privacy.s3Title": ["3. Как мы используем данные", "3. How we use data", "3. Як мы выкарыстоўваем даныя", "3. 我们如何使用数据"],
  "privacy.s3Item1": ["Для предоставления и улучшения услуг Платформы.", "To provide and improve the Platform's services.", "Для забеспячэння і паляпшэння паслуг Платформы.", "用于提供和改进平台服务。"],
  "privacy.s3Item2": ["Для персонализации рекомендаций AI-гида.", "To personalize AI Guide recommendations.", "Для персаналізацыі рэкамендацый AI-гiда.", "用于个性化 AI 向导的推荐。"],
  "privacy.s3Item3": ["Для отправки уведомлений (только с вашего согласия).", "To send notifications (only with your consent).", "Для адпраўкі апавяшчэнняў (толькі з вашай згоды).", "用于发送通知（仅在您同意后）。"],
  "privacy.s3Item4": ["Для анализа использования и устранения ошибок.", "To analyse usage and fix issues.", "Для аналізу выкарыстання і ліквідацыі памылак.", "用于分析使用情况和修复错误。"],
  "privacy.s4Title": ["4. Хранение данных", "4. Data storage", "4. Захоўванне даных", "4. 数据存储"],
  "privacy.s4Text": ["Большинство данных (маршруты, настройки) хранятся локально в вашем браузере (localStorage). Мы не передаём их на сервер без вашего явного действия. Данные аккаунта хранятся на защищённых серверах.", "Most data (routes, settings) is stored locally in your browser (localStorage). We do not send it to the server without your explicit action. Account data is stored on secure servers.", "Большасць даных (маршруты, налады) захоўваюцца лакальна ў вашым браўзеры (localStorage). Мы не адпраўляем іх на сервер без вашага відавочнага дзеяння. Даныя акаўнта захоўваюцца на абароненых серверах.", "大多数数据（路线、设置）存储在您浏览器的本地存储中。我们不会在未经您明确操作的情况下将其发送到服务器。账户数据存储在安全的服务器上。"],
  "privacy.s5Title": ["5. Передача данных третьим лицам", "5. Sharing data with third parties", "5. Перадача даных трэцім асобам", "5. 与第三方共享数据"],
  "privacy.s5Text": ["Мы не продаём и не передаём ваши персональные данные третьим лицам, за исключением случаев, предусмотренных законодательством Республики Беларусь, или с вашего явного согласия.", "We do not sell or share your personal data with third parties, except as required by the laws of the Republic of Belarus or with your explicit consent.", "Мы не прадаём і не перадаём вашыя персанальныя даныя трэцім асобам, за выключэннем выпадкаў, прадугледжаных заканадаўствам Рэспублікі Беларусь, або з вашага відавочнага дазволу.", "我们不会出售或分享您的个人数据，除非白俄罗斯共和国法律要求或经您明确同意。"],
  "privacy.s6Title": ["6. Ваши права", "6. Your rights", "6. Вашы правы", "6. 您的权利"],
  "privacy.s6Item1": ["Право на доступ к своим данным.", "Right to access your data.", "Права на доступ да сваіх даных.", "访问自己数据的权利。"],
  "privacy.s6Item2": ["Право на исправление неточных данных.", "Right to correct inaccurate data.", "Права на выпраўленне недакладных даных.", "更正不准确数据的权利。"],
  "privacy.s6Item3": ["Право на удаление данных («право на забвение»).", "Right to delete data (\"right to be forgotten\").", "Права на выдаленне даных («права на забыццё»).", "删除数据的权利（\"被遗忘权\"）。"],
  "privacy.s6Item4": ["Право на отзыв согласия на обработку данных.", "Right to withdraw consent to data processing.", "Права на адкліканне згоды на апрацоўку даных.", "撤回数据处理同意的权利。"],
  "privacy.s6Text": ["Для реализации прав обратитесь по адресу: {{email}}", "To exercise these rights, contact: {{email}}", "Для рэалізацыі правоў звярніцеся па адрасе: {{email}}", "如需行使上述权利，请联系：{{email}}"],
  "privacy.s7Title": ["7. Контакты", "7. Contacts", "7. Кантакты", "7. 联系方式"],
  "privacy.s7Text": ["По вопросам конфиденциальности: {{email}}\nTourist Information Centre for Belarus, г. Минск, Беларусь.", "For privacy questions: {{email}}\nTourist Information Centre for Belarus, Minsk, Belarus.", "Па пытаннях канфідэнцыяльнасці: {{email}}\nTourist Information Centre for Belarus, г. Мінск, Беларусь.", "如有隐私相关问题，请联系：{{email}}\nTourist Information Centre for Belarus，明斯克，白俄罗斯。"],

  // Terms of service
  "terms.title": ["Условия использования", "Terms of Service", "Умовы выкарыстання", "使用条款"],
  "terms.s1Title": ["1. Принятие условий", "1. Acceptance of terms", "1. Прыняцце ўмоў", "1. 接受条款"],
  "terms.s1Text": ["Используя платформу Vandrouka, вы соглашаетесь с настоящими Условиями использования. Если вы не согласны с какими-либо условиями, пожалуйста, прекратите использование Платформы.", "By using the Vandrouka platform you agree to these Terms of Service. If you do not agree with any of the terms, please stop using the Platform.", "Выкарыстоўваючы платформу Vandrouka, вы згаджаецеся з гэтымі Умовамі выкарыстання. Калі вы не згодны з якімі-небудзь ўмовамі, калі ласка, спыніце карыстанне Платформай.", "使用 Vandrouka 平台即表示您同意这些使用条款。如不同意任何条款，请停止使用平台。"],
  "terms.s2Title": ["2. Описание услуг", "2. Description of services", "2. Апісанне паслуг", "2. 服务说明"],
  "terms.s2Text": ["Vandrouka предоставляет инструменты для планирования туристических маршрутов по Беларуси, включая AI-гида, интерактивную карту, расчёт бюджета и функции группового планирования.", "Vandrouka provides tools for planning tourist routes around Belarus, including an AI guide, interactive map, budget calculation and group planning features.", "Vandrouka прадастаўляе інструменты для планавання турыстычных маршрутаў па Беларусі, уключаючы AI-гід, інтэрактыўную карту, разлік бюджэту і функцыі групавога планавання.", "Vandrouka 提供白俄罗斯旅游路线规划工具，包括 AI 向导、交互式地图、预算计算和团队规划功能。"],
  "terms.s3Title": ["3. Регистрация и аккаунт", "3. Registration and account", "3. Рэгістрацыя і акаўнт", "3. 注册与账户"],
  "terms.s3Item1": ["Вы несёте ответственность за сохранность данных своего аккаунта.", "You are responsible for the security of your account credentials.", "Вы нясеце адказнасць за захаванасць даных свайго акаўнта.", "您对账户凭据的安全负责。"],
  "terms.s3Item2": ["Запрещено создавать аккаунты от имени других лиц без их согласия.", "Creating accounts on behalf of other people without their consent is prohibited.", "Забаронена ствараць акаўнты ад імя іншых асоб без іх згоды.", "未经他人同意，禁止以他人名义创建账户。"],
  "terms.s3Item3": ["Мы вправе заблокировать аккаунт при нарушении настоящих условий.", "We may block your account if you violate these terms.", "Мы маем права заблакіраваць акаўнт пры парушэнні гэтых умоў.", "如违反这些条款，我们有权封禁您的账户。"],
  "terms.s4Title": ["4. Допустимое использование", "4. Acceptable use", "4. Допустымае выкарыстанне", "4. 可接受的使用"],
  "terms.s4Intro": ["Запрещается:", "Prohibited:", "Забаронена:", "禁止："],
  "terms.s4Item1": ["Использовать Платформу в незаконных целях.", "Using the Platform for illegal purposes.", "Выкарыстоўваць Платформу ў незаконных мэтах.", "将平台用于非法目的。"],
  "terms.s4Item2": ["Пытаться получить несанкционированный доступ к системам Платформы.", "Attempting to gain unauthorized access to the Platform's systems.", "Спрабаваць атрымаць несанкцыянаваны доступ да сістэм Платформы.", "试图未经授权访问平台系统。"],
  "terms.s4Item3": ["Распространять вредоносное программное обеспечение.", "Distributing malicious software.", "Распаўсюджваць шкоднаснае праграмнае забеспячэнне.", "传播恶意软件。"],
  "terms.s4Item4": ["Нарушать права интеллектуальной собственности.", "Violating intellectual property rights.", "Парушаць правы інтэлектуальнай уласнасці.", "侵犯知识产权。"],
  "terms.s5Title": ["5. Тарифы и оплата", "5. Pricing and payment", "5. Тарыфы і аплата", "5. 价格和付款"],
  "terms.s5Text": ["Базовый функционал Платформы предоставляется бесплатно. Платные тарифы (13€ и 33€ за человека) активируются после оплаты. Возврат средств возможен в течение 14 дней с момента оплаты при условии, что услуги не были использованы.", "The Platform's basic functionality is provided for free. Paid plans (€13 and €33 per person) are activated after payment. Refunds are available within 14 days of payment, provided that the services were not used.", "Базавы функцыянал Платформы прадастаўляецца бясплатна. Тыя, што аплачваюцца, тарыфы (13 € і 33 € за чалавека) актывуюцца пасля аплаты. Вяртанне сродкаў магчыма на працягу 14 дзён з моманту аплаты пры ўмове, што паслугі не былі выкарыстаны.", "平台的基础功能免费提供。付费套餐（人均 13 € 和 33 €）在付款后启用。退款可在付款后 14 天内进行，前提是服务未被使用。"],
  "terms.s6Title": ["6. Ограничение ответственности", "6. Limitation of liability", "6. Абмежаванне адказнасці", "6. 责任限制"],
  "terms.s6Text": ["Платформа предоставляется «как есть». Мы не гарантируем точность информации о достопримечательностях, ценах и расписаниях. Рекомендуем проверять актуальность данных перед поездкой.", "The Platform is provided \"as is\". We do not guarantee the accuracy of information about sights, prices or schedules. Please verify the data before your trip.", "Платформа прадастаўляецца «як ёсць». Мы не гарантуем дакладнасць інфармацыі пра славутасці, цэны і расклады. Рэкамендуем правяраць актуальнасць даных перад падарожжам.", "平台按\"现状\"提供。我们不保证景点、价格或时刻表信息的准确性。请在出行前核实相关信息。"],
  "terms.s7Title": ["7. Изменение условий", "7. Changes to the terms", "7. Змена ўмоў", "7. 条款变更"],
  "terms.s7Text": ["Мы вправе изменять настоящие Условия. Об изменениях мы уведомим вас по email или через уведомление в Платформе. Продолжение использования после уведомления означает принятие новых условий.", "We may modify these Terms. We will notify you of changes by email or via an in-Platform notification. Continued use after such notice means acceptance of the new terms.", "Мы маем права змяняць гэтыя Умовы. Аб зменах мы паведамім вам па электроннай пошце або праз апавяшчэнне ў Платформе. Працяг карыстання пасля апавяшчэння азначае прыняцце новых умоў.", "我们可能会修改这些条款。变更将通过电子邮件或平台内通知告知您。收到通知后继续使用即视为接受新条款。"],
  "terms.s8Title": ["8. Применимое право", "8. Applicable law", "8. Прымяняльнае права", "8. 适用法律"],
  "terms.s8Text": ["Настоящие Условия регулируются законодательством Республики Беларусь. Споры разрешаются в судах по месту нахождения Tourist Information Centre for Belarus.", "These Terms are governed by the laws of the Republic of Belarus. Disputes are resolved in the courts at the location of the Tourist Information Centre for Belarus.", "Гэтыя Умовы рэгулююцца заканадаўствам Рэспублікі Беларусь. Спрэчкі вырашаюцца ў судах па месцы знаходжання Tourist Information Centre for Belarus.", "这些条款受白俄罗斯共和国法律管辖。争议应在 Tourist Information Centre for Belarus 所在地的法院解决。"],
  "terms.s9Title": ["9. Контакты", "9. Contacts", "9. Кантакты", "9. 联系方式"],
  "terms.s9Text": ["По вопросам условий использования: {{email}}", "For terms-related questions: {{email}}", "Па пытаннях умоў выкарыстання: {{email}}", "如需咨询使用条款，请联系：{{email}}"],

  // Privacy/Terms emails (kept simple, brand-aligned)
  "legal.emailPrivacy": ["privacy@vandrouka.by", "privacy@vandrouka.by", "privacy@vandrouka.by", "privacy@vandrouka.by"],
  "legal.emailLegal": ["legal@vandrouka.by", "legal@vandrouka.by", "legal@vandrouka.by", "legal@vandrouka.by"],
};
for (const l of ["ru","en","be","zh"]) {
  const d = JSON.parse(fs.readFileSync(`src/i18n/locales/${l}/translation.json`, "utf8"));
  for (const [k,v] of Object.entries(ex)) {
    function get(o, p) { return p.split(".").reduce((a,c)=>a==null?undefined:a[c], o); }
    if (get(d, k) === undefined) setPath(d, k, v[idx[l]]);
  }
  fs.writeFileSync(`src/i18n/locales/${l}/translation.json`, JSON.stringify(d, null, 2) + "\n");
}
console.log("ok");
