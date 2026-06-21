import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function SettingsLoading() {
  return (
    <div className={styles.screen}>
      {[1, 2, 3].map((s) => (
        <section key={s} className={styles.section}>
          <Bone w={`${120 + s * 40}px`} h="18px" r="6px" />
          <Bone w="260px" h="12px" r="5px" />
          <div className={styles.card}>
            {[1, 2, 3].map((r) => (
              <div key={r} className={styles.settingRow}>
                <div className={styles.settingInfo}>
                  <Bone w={`${80 + r * 20}px`} h="14px" r="6px" />
                  <Bone w={`${140 + r * 15}px`} h="11px" r="5px" />
                </div>
                <Bone w="72px" h="32px" r="8px" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
