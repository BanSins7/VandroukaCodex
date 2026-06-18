import styles from "./PublicPage.module.scss";

export function PrivacyContent() {
  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>Документы</div>
        <h1 className={styles.heroTitle}>Политика конфиденциальности</h1>
        <p className={styles.heroMeta}>Последнее обновление: 1 января 2026 г.</p>
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>1. Общие положения</h2>
          <p className={styles.sectionText}>
            Настоящая Политика конфиденциальности описывает, как платформа Vandrouka
            (далее — «Платформа», «мы») собирает, использует и защищает информацию,
            которую вы предоставляете при использовании наших услуг.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>2. Какие данные мы собираем</h2>
          <ul className={styles.list}>
            <li>Данные аккаунта: имя, адрес электронной почты при регистрации.</li>
            <li>Данные использования: маршруты, выбранные активности, настройки.</li>
            <li>Технические данные: тип браузера, операционная система, IP-адрес.</li>
            <li>Данные геолокации: только с вашего явного разрешения, для определения города отправления.</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>3. Как мы используем данные</h2>
          <ul className={styles.list}>
            <li>Для предоставления и улучшения услуг Платформы.</li>
            <li>Для персонализации рекомендаций AI-гида.</li>
            <li>Для отправки уведомлений (только с вашего согласия).</li>
            <li>Для анализа использования и устранения ошибок.</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>4. Хранение данных</h2>
          <p className={styles.sectionText}>
            Большинство данных (маршруты, настройки) хранятся локально в вашем браузере
            (localStorage). Мы не передаём их на сервер без вашего явного действия.
            Данные аккаунта хранятся на защищённых серверах.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>5. Передача данных третьим лицам</h2>
          <p className={styles.sectionText}>
            Мы не продаём и не передаём ваши персональные данные третьим лицам,
            за исключением случаев, предусмотренных законодательством Республики Беларусь,
            или с вашего явного согласия.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>6. Ваши права</h2>
          <ul className={styles.list}>
            <li>Право на доступ к своим данным.</li>
            <li>Право на исправление неточных данных.</li>
            <li>Право на удаление данных («право на забвение»).</li>
            <li>Право на отзыв согласия на обработку данных.</li>
          </ul>
          <p className={styles.sectionText}>
            Для реализации прав обратитесь по адресу:{" "}
            <a href="mailto:privacy@vandrouka.by">privacy@vandrouka.by</a>
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>7. Контакты</h2>
          <p className={styles.sectionText}>
            По вопросам конфиденциальности: <a href="mailto:privacy@vandrouka.by">privacy@vandrouka.by</a>
            <br />
            Tourist Information Centre for Belarus, г. Минск, Беларусь.
          </p>
        </div>
      </div>
    </div>
  );
}
