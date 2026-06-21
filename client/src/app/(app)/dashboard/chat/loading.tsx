import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function ChatLoading() {
  return (
    <div className={styles.chatLayout}>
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

      <div className={styles.chatArea}>
        <div className={styles.messages}>
          {[1, 2, 3].map((i) => (
            <div key={i} className={i % 2 === 0 ? styles.userMsg : styles.aiMsg}>
              {i % 2 !== 0 && <Bone w="34px" h="34px" r="50%" />}
              {i % 2 !== 0 ? (
                <div className={styles.bubble}>
                  <Bone h="13px" />
                  <Bone w={`${80 - i * 12}%`} h="13px" />
                </div>
              ) : (
                <Bone w={`${160 + i * 20}px`} h="44px" r="18px" />
              )}
            </div>
          ))}
        </div>
        <div className={styles.chatInput}>
          <Bone w="100%" h="52px" r="18px" />
        </div>
      </div>
    </div>
  );
}
