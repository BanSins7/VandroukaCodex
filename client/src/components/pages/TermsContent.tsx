import styles from "./PublicPage.module.scss";

export function TermsContent() {
  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>Документы</div>
        <h1 className={styles.heroTitle}>Условия использования</h1>
        <p className={styles.heroMeta}>Последнее обновление: 1 января 2026 г.</p>
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>1. Принятие условий</h2>
          <p className={styles.sectionText}>
            Используя платформу Vandrouka, вы соглашаетесь с настоящими Условиями использования.
            Если вы не согласны с какими-либо условиями, пожалуйста, прекратите использование Платформы.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>2. Описание услуг</h2>
          <p className={styles.sectionText}>
            Vandrouka предоставляет инструменты для планирования туристических маршрутов по Беларуси,
            включая AI-гида, интерактивную карту, расчёт бюджета и функции группового планирования.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>3. Регистрация и аккаунт</h2>
          <ul className={styles.list}>
            <li>Вы несёте ответственность за сохранность данных своего аккаунта.</li>
            <li>Запрещено создавать аккаунты от имени других лиц без их согласия.</li>
            <li>Мы вправе заблокировать аккаунт при нарушении настоящих условий.</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>4. Допустимое использование</h2>
          <p className={styles.sectionText}>Запрещается:</p>
          <ul className={styles.list}>
            <li>Использовать Платформу в незаконных целях.</li>
            <li>Пытаться получить несанкционированный доступ к системам Платформы.</li>
            <li>Распространять вредоносное программное обеспечение.</li>
            <li>Нарушать права интеллектуальной собственности.</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>5. Тарифы и оплата</h2>
          <p className={styles.sectionText}>
            Базовый функционал Платформы предоставляется бесплатно. Платные тарифы (13€ и 33€ за человека)
            активируются после оплаты. Возврат средств возможен в течение 14 дней с момента оплаты
            при условии, что услуги не были использованы.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>6. Ограничение ответственности</h2>
          <p className={styles.sectionText}>
            Платформа предоставляется «как есть». Мы не гарантируем точность информации о
            достопримечательностях, ценах и расписаниях. Рекомендуем проверять актуальность
            данных перед поездкой.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>7. Изменение условий</h2>
          <p className={styles.sectionText}>
            Мы вправе изменять настоящие Условия. Об изменениях мы уведомим вас по email
            или через уведомление в Платформе. Продолжение использования после уведомления
            означает принятие новых условий.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>8. Применимое право</h2>
          <p className={styles.sectionText}>
            Настоящие Условия регулируются законодательством Республики Беларусь.
            Споры разрешаются в судах по месту нахождения Tourist Information Centre for Belarus.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>9. Контакты</h2>
          <p className={styles.sectionText}>
            По вопросам условий использования: <a href="mailto:legal@vandrouka.by">legal@vandrouka.by</a>
          </p>
        </div>
      </div>
    </div>
  );
}
