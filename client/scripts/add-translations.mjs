// One-time translation key injection. Adds missing keys to all 4 locales
// to preserve parity. Run with: node scripts/add-translations.mjs
import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const localesDir = path.resolve(__dirname, "..", "src", "i18n", "locales");

// Flat path -> [ru, en, be, zh] values
const additions = {
  // Settings — passwords, dialogs, buttons
  "settings.password": ["Пароль", "Password", "Пароль", "密码"],
  "settings.passwordDesc": ["Измените пароль для входа в аккаунт", "Change your account password", "Змяніце пароль для ўваходу ў акаўнт", "更改您的账号密码"],
  "settings.emailChangeNote": ["Для смены email — поддержка", "To change email contact support", "Для змены email — звярніцеся ў службу падтрымкі", "更改邮箱请联系客服"],
  "settings.cancel": ["Отмена", "Cancel", "Адмена", "取消"],
  "settings.change": ["Изменить", "Change", "Змяніць", "更改"],
  "settings.confirm": ["Подтвердить", "Confirm", "Пацвердзіць", "确认"],
  "settings.confirmLogoutTitle": ["Выйти из аккаунта?", "Sign out of your account?", "Выйсці з акаўнта?", "退出登录？"],
  "settings.confirmLogoutMessage": ["Вы будете перенаправлены на страницу входа. Данные сохранятся.", "You will be redirected to the sign-in page. Your data stays saved.", "Вы будзеце перанакіраваны на старонку ўваходу. Даныя захаваюцца.", "您将被重定向到登录页。数据已保存。"],
  "settings.confirmLogout": ["Выйти", "Sign out", "Выйсці", "退出"],
  "settings.confirmDeleteTitle": ["Удалить аккаунт?", "Delete account?", "Выдаліць акаўнт?", "删除账户？"],
  "settings.confirmDeleteMessage": ["Все ваши данные будут безвозвратно удалены. Это действие нельзя отменить.", "All your data will be permanently deleted. This cannot be undone.", "Усе вашы даныя будуць беззваротна выдалены. Гэта дзеянне немагчыма адмяніць.", "您的所有数据将被永久删除，操作不可撤销。"],
  "settings.deleteForever": ["Удалить навсегда", "Delete permanently", "Выдаліць назаўсёды", "永久删除"],
  "settings.deleting": ["Удаление…", "Deleting…", "Выдаленне…", "删除中…"],
  "settings.confirmDowngradeTitle": ["Перейти на бесплатный план?", "Switch to the free plan?", "Перайсці на бясплатны план?", "切换到免费套餐？"],
  "settings.confirmDowngradeMessage": ["Вы перейдёте на бесплатный план. Некоторые функции станут недоступны.", "You will switch to the free plan. Some features will become unavailable.", "Вы пяройдзеце на бясплатны план. Некаторыя функцыі стануць недаступныя.", "您将切换到免费套餐，部分功能将不再可用。"],
  "settings.activating": ["Открываем…", "Opening…", "Адкрываем…", "正在打开…"],
  "settings.activate": ["Активировать", "Activate", "Актываваць", "激活"],
  "settings.openPayment": ["Перейти", "Switch", "Перайсці", "切换"],
  "settings.enterCurrentPassword": ["Введите текущий пароль", "Enter your current password", "Увядзіце бягучы пароль", "输入当前密码"],
  "settings.failedDelete": ["Не удалось удалить аккаунт", "Failed to delete account", "Не атрымалася выдаліць акаўнт", "删除账户失败"],
  "settings.failedPayment": ["Не удалось открыть платёжный шлюз", "Failed to open payment gateway", "Не атрымалася адкрыць плацежны шлюз", "无法打开支付网关"],

  // TripSelector
  "tripSelector.title": ["Мои путешествия", "My trips", "Мае падарожжы", "我的行程"],
  "tripSelector.emptyTitle": ["Нет путешествий", "No trips yet", "Няма падарожжаў", "暂无行程"],

  // TripChecklist — empty states
  "tripChecklist.emptyTitle": ["Список задач пуст", "Task list is empty", "Спіс задач пусты", "任务清单为空"],
  "tripChecklist.emptyText": ["Добавьте, что нужно сделать перед поездкой", "Add what needs to be done before the trip", "Дадайце, што трэба зрабіць перад паездкай", "添加出行前需要完成的事项"],

  // PublicLayout link label
  "publicLayout.tariffs": ["Тарифы", "Pricing", "Тарыфы", "价格"],

  // ChatScreen — chip labels + side-panel headings
  "chat.budget": ["Бюджет", "Budget", "Бюджэт", "预算"],
  "chat.days": ["Дни", "Days", "Дні", "天数"],
  "chat.company": ["Компания", "Companions", "Кампанія", "同行人数"],
  "chat.interests": ["Интересы", "Interests", "Цікаўнасці", "兴趣"],
  "chat.food": ["Питание", "Food", "Харчаванне", "饮食"],
  "chat.fromWhere": ["Откуда", "From", "Адкуль", "出发地"],
  "chat.budgetFill": ["Мой бюджет: ", "My budget: ", "Мой бюджэт: ", "我的预算："],
  "chat.daysFill": ["Количество дней: ", "Number of days: ", "Колькасць дзён: ", "天数："],
  "chat.companyFill": ["Еду с: ", "Traveling with: ", "Еду з: ", "同行："],
  "chat.interestsFill": ["Мои интересы: ", "My interests: ", "Мае цікаўнасці: ", "我的兴趣："],
  "chat.foodFill": ["Предпочтения по еде: ", "Food preferences: ", "Перавагі ў ежы: ", "饮食偏好："],
  "chat.fromFill": ["Еду из: ", "Traveling from: ", "Еду з: ", "出发地："],
  "chat.routePoints": ["Точки маршрута", "Route points", "Кропкі маршруту", "路线点位"],
  "chat.tripBudget": ["Бюджет поездки", "Trip budget", "Бюджэт паездкі", "行程预算"],
  "chat.collapsedExpand": ["Развернуть панель", "Expand panel", "Разгарнуць панэль", "展开面板"],
  "chat.collapsedCollapse": ["Свернуть панель", "Collapse panel", "Згарнуць панэль", "收起面板"],

  // Planner screen — filter labels, placeholders
  "planner.city": ["Город", "City", "Горад", "城市"],
  "planner.allCities": ["Все города", "All cities", "Усе гарады", "所有城市"],
  "planner.category": ["Категории", "Categories", "Катэгорыі", "类别"],
  "planner.selectedPoints": ["Выбрано точек", "Selected points", "Выбрана кропак", "已选项"],
  "planner.freeActivity": ["Бесплатно", "Free", "Бясплатна", "免费"],
  "planner.cityFilter": ["Фильтр по городу", "Filter by city", "Фільтр па горадзе", "按城市筛选"],
  "planner.maxBudget": ["Максимальный бюджет", "Maximum budget", "Максімальны бюджэт", "最高预算"],
  "planner.sort": ["Сортировка", "Sort", "Сартаванне", "排序"],
  "planner.viewGrid": ["Сетка", "Grid", "Сетка", "网格"],
  "planner.viewList": ["Список", "List", "Спіс", "列表"],
  "planner.vote": ["Проголосовать", "Vote", "Прагаласаваць", "投票"],
  "planner.unvote": ["Убрать голос", "Remove vote", "Зняць голас", "取消投票"],
  "planner.placeholder": ["Поиск мест, городов…", "Search places, cities…", "Пошук месцаў, гарадоў…", "搜索地点、城市…"],

  // CatalogScreenClient — no results
  "catalog.noResults": ["Ничего не найдено. Попробуйте изменить фильтры.", "Nothing found. Try changing filters.", "Нічога не знойдзена. Паспрабуйце змяніць фільтры.", "未找到结果。请尝试更改筛选。"],

  // PaymentHistory
  "paymentHistory.addPayment": ["Добавить платёж", "Add payment", "Дадаць плацёж", "添加支付"],
  "paymentHistory.title": ["История платежей", "Payment history", "Гісторыя плацяжоў", "支付历史"],
  "paymentHistory.allStatuses": ["Все статусы", "All statuses", "Усе статусы", "所有状态"],
  "paymentHistory.allCategories": ["Все категории", "All categories", "Усе катэгорыі", "所有类别"],
  "paymentHistory.allPayers": ["Все плательщики", "All payers", "Усе плацельшчыкі", "所有付款人"],

  // PlaceDetailsModal — labels
  "placeModal.city": ["Город", "City", "Горад", "城市"],
  "placeModal.region": ["Регион", "Region", "Рэгіён", "地区"],
  "placeModal.time": ["Время", "Duration", "Час", "时长"],
  "placeModal.cost": ["Стоимость", "Cost", "Кошт", "费用"],
  "placeModal.rating": ["Рейтинг", "Rating", "Рэйтынг", "评分"],
  "placeModal.category": ["Категория", "Category", "Катэгорыя", "类别"],

  // GroupChat — aria labels and placeholders
  "groupChat.reply": ["Ответить", "Reply", "Адказаць", "回复"],
  "groupChat.reaction": ["Реакция", "Reaction", "Рэакцыя", "反应"],
  "groupChat.createPoll": ["Создать опрос", "Create poll", "Стварыць апытанне", "发起投票"],
  "groupChat.searchPlaceholder": ["Поиск по чату", "Search chat", "Пошук у чаце", "搜索聊天"],
  "groupChat.search": ["Поиск по чату", "Search chat", "Пошук у чаце", "搜索聊天"],
  "groupChat.clearSearch": ["Очистить поиск", "Clear search", "Ачысціць пошук", "清除搜索"],
  "groupChat.emoji": ["Эмодзи", "Emoji", "Эмодзі", "表情"],
  "groupChat.send": ["Отправить", "Send", "Адправіць", "发送"],
  "groupChat.deleteOption": ["Удалить вариант", "Delete option", "Выдаліць варыянт", "删除选项"],
  "groupChat.cancelReply": ["Отменить ответ", "Cancel reply", "Адмяніць адказ", "取消回复"],
  "groupChat.mention": ["Упомянуть участника", "Mention member", "Згадаць удзельніка", "提及成员"],
  "groupChat.messagePlaceholder": ["Написать сообщение...", "Write a message...", "Напісаць паведамленне...", "写消息..."],
  "groupChat.close": ["Закрыть", "Close", "Закрыць", "关闭"],
  "groupChat.label": ["Групповой чат", "Group chat", "Групавы чат", "群聊"],

  // GroupManagement — labels and placeholders
  "group.namePlaceholder": ["Название группы", "Group name", "Назва групы", "群组名称"],
  "group.save": ["Сохранить", "Save", "Захаваць", "保存"],
  "group.cancel": ["Отмена", "Cancel", "Адмена", "取消"],
  "group.editName": ["Редактировать название", "Edit name", "Рэдагаваць назву", "编辑名称"],
  "group.preferences": ["Предпочтения", "Preferences", "Перавагі", "偏好"],
  "group.memberPreferences": ["Предпочтения участника", "Member preferences", "Перавагі ўдзельніка", "成员偏好"],
  "group.placeholderDiet": ["вегетарианец, без глютена…", "vegetarian, gluten-free…", "вегетарыянцы, без глютена…", "素食、不含麸质……"],
  "group.placeholderEquipment": ["палатка, аптечка…", "tent, first-aid kit…", "палатка, аптэчка…", "帐篷、急救箱……"],
  "group.placeholderNotes": ["Любые пожелания…", "Any wishes…", "Любыя пажаданні…", "任何愿望……"],

  // Itinerary
  "itinerary.dragHandle": ["Перетащить", "Drag", "Перацягнуць", "拖动"],
  "itinerary.removeFromSchedule": ["Убрать из расписания", "Remove from schedule", "Прыбраць з раскладу", "从日程移除"],
  "itinerary.exportIcs": ["Экспорт в .ics (Google Calendar, Apple Calendar)", "Export to .ics (Google Calendar, Apple Calendar)", "Экспарт у .ics (Google Calendar, Apple Calendar)", "导出 .ics（Google 日历、Apple 日历）"],

  // MapView aria label
  "map.openRouteMenu": ["Открыть меню маршрута", "Open route menu", "Адкрыць меню маршруту", "打开路线菜单"],

  // Blog — modal labels
  "blog.titlePlaceholder": ["Например: Уикенд в Гродно без спешки", "Example: Weekend in Grodno at a relaxed pace", "Напрыклад: Уікэнд у Гродна без мітусні", "例如：悠闲的格罗德诺周末游"],
  "blog.categoryLabel": ["Категория", "Category", "Катэгорыя", "类别"],
  "blog.shortDesc": ["Короткое описание", "Short description", "Кароткае апісанне", "简短描述"],
  "blog.coverUrl": ["Обложка URL", "Cover URL", "Вокладка URL", "封面 URL"],
  "blog.coverPlaceholder": ["Можно оставить пустым", "Can be left blank", "Можна пакінуць пустым", "可留空"],
  "blog.tags": ["Теги", "Tags", "Тэгі", "标签"],
  "blog.tagsPlaceholder": ["Минск, кафе, маршрут", "Minsk, café, route", "Мінск, кафэ, маршрут", "明斯克、咖啡馆、路线"],
  "blog.body": ["Текст статьи", "Article body", "Тэкст артыкула", "正文"],
  "blog.bodyPlaceholder": ["Расскажите маршрут, детали, советы и личные наблюдения...", "Tell about the route, details, tips and observations...", "Распавядзіце пра маршрут, дэталі, парады і асабістыя назіранні...", "描述路线、细节、建议和个人观察……"],
  "blog.pagination": ["Навигация по страницам", "Pagination", "Навігацыя па старонках", "翻页"],
  "blog.prevPage": ["Предыдущая страница", "Previous page", "Папярэдняя старонка", "上一页"],
  "blog.nextPage": ["Следующая страница", "Next page", "Наступная старонка", "下一页"],

  // Escort request form — city placeholders (location names can stay, but labels should be t())
  "escort.fromCityPlaceholder": ["Минск", "Minsk", "Мінск", "明斯克"],
  "escort.toCityPlaceholder": ["Берлин", "Berlin", "Берлін", "柏林"],
  "escort.hotelCityPlaceholder": ["Варшава", "Warsaw", "Варшава", "华沙"],
  "escort.phonePlaceholder": ["+375 XX XXX XX XX", "+375 XX XXX XX XX", "+375 XX XXX XX XX", "+375 XX XXX XX XX"],

  // AppShell
  "appShell.primaryNavigation": ["Основная навигация", "Primary navigation", "Асноўная навігацыя", "主导航"],

  // Auth — guest title for drawer
  "auth.guestTitle": ["Войдите, чтобы сохранить маршруты", "Sign in to save your routes", "Увайдзіце, каб захаваць маршруты", "请登录以保存您的路线"],

  // Planner category
  "planner.allCategories": ["Все", "All", "Усе", "全部"],
  "planner.culture": ["Культура", "Culture", "Культура", "文化"],
  "planner.food": ["Еда", "Food", "Ежа", "美食"],
  "planner.nature": ["Природа", "Nature", "Прырода", "自然"],
  "planner.entertainment": ["Развлечения", "Entertainment", "Забавы", "娱乐"],
  "planner.other": ["Прочее", "Other", "Рознае", "其他"],
  "planner.sortDefault": ["По умолчанию", "Default", "Па змаўчанні", "默认"],
  "planner.sortPriceAsc": ["Цена ↑", "Price ↑", "Цана ↑", "价格 ↑"],
  "planner.sortPriceDesc": ["Цена ↓", "Price ↓", "Цана ↓", "价格 ↓"],
  "planner.sortRatingDesc": ["Рейтинг ↓", "Rating ↓", "Рэйтынг ↓", "评分 ↓"],
  "planner.sortNameAsc": ["Название А–Я", "Name A–Z", "Назва А–Я", "名称 A–Z"],
  "planner.sortVotesDesc": ["По голосам ↓", "By votes ↓", "Па галасах ↓", "按票数 ↓"],

  // Planner prefilled prompts
  "planner.presetMinskBrest": ["Минск → Брест", "Minsk → Brest", "Мінск → Брэст", "明斯克 → 布列斯特"],
  "planner.presetCastlesGrodno": ["Замки Гродно", "Castles of Grodno", "Замі Гродна", "格罗德诺城堡"],
  "planner.presetNatureVitebsk": ["Природа Витебска", "Nature of Vitebsk", "Прырода Віцебска", "维捷布斯克自然风光"],
  "planner.presetGastroMinsk": ["Гастротур", "Food tour", "Гастратур", "美食之旅"],

  // Settings theme labels
  "settings.colorTitle": ["Основной цвет", "Accent color", "Асноўны колер", "主题颜色"],
  "settings.colorDesc": ["Акцент для кнопок, ссылок, статусов и активных элементов", "Accent for buttons, links, statuses and active elements", "Акцэнт для кнопак, спасылак, статусаў і актыўных элементаў", "按钮、链接、状态和激活元素的强调色"],
};

function applyToFile(file, additions) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));

  // Get nested value
  function get(obj, path) {
    return path.split(".").reduce((a, c) => (a == null ? undefined : a[c]), obj);
  }
  // Set via dot-path
  function setPath(obj, path, value) {
    const parts = path.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  const localeKeys = { ru: 0, en: 1, be: 2, zh: 3 };
  const idx = localeKeys[file.split(path.sep).at(-2)];
  let added = 0;
  for (const [key, vals] of Object.entries(additions)) {
    if (get(data, key) === undefined) {
      setPath(data, key, vals[idx]);
      added++;
    }
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return added;
}

const dirs = ["ru", "en", "be", "zh"];
for (const dir of dirs) {
  const file = path.join(localesDir, dir, "translation.json");
  const n = applyToFile(file, additions);
  console.log(`[${dir}] added ${n} keys`);
}
