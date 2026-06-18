import styles from "./loading.module.scss";

function Bone({ w, h, r }: { w?: string; h?: string; r?: string }) {
  return (
    <div
      className={styles.bone}
      style={{
        width: w ?? "100%",
        height: h ?? "16px",
        borderRadius: r ?? "6px",
      }}
    />
  );
}

export default function DashboardLoading() {
  return (
    <div className={styles.chatLayout}>
      {/* Trips sidebar */}
      <aside className={styles.tripsSidebar}>
        <div className={styles.sidebarTop}>
          <Bone w="110px" h="18px" r="8px" />
          <Bone w="32px" h="32px" r="12px" />
        </div>
        <div className={styles.tripsList}>
          {[1, 2, 3].map((i) => (
            <div key={i} className={styles.tripItem}>
              <Bone w="40px" h="40px" r="14px" />
              <div className={styles.tripItemBody}>
                <Bone w="75%" h="13px" r="6px" />
                <Bone w="55%" h="11px" r="5px" />
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Chat main area */}
      <div className={styles.chatArea}>
        <div className={styles.messages}>
          <div className={styles.aiMsg}>
            <Bone w="34px" h="34px" r="50%" />
            <div className={styles.bubble}>
              <Bone h="13px" />
              <Bone w="78%" h="13px" />
              <Bone w="52%" h="13px" />
            </div>
          </div>

          <div className={styles.userMsg}>
            <Bone w="200px" h="44px" r="18px" />
          </div>

          <div className={styles.aiMsg}>
            <Bone w="34px" h="34px" r="50%" />
            <div className={styles.bubble}>
              <Bone h="13px" />
              <Bone w="68%" h="13px" />
              <Bone w="44%" h="13px" />
            </div>
          </div>

          <div className={styles.userMsg}>
            <Bone w="148px" h="44px" r="18px" />
          </div>

          <div className={styles.aiMsg}>
            <Bone w="34px" h="34px" r="50%" />
            <div className={styles.bubble}>
              <Bone h="13px" />
              <Bone w="85%" h="13px" />
              <Bone w="36%" h="13px" />
            </div>
          </div>
        </div>

        <div className={styles.chatInput}>
          <Bone w="100%" h="52px" r="18px" />
        </div>
      </div>
    </div>
  );
}
