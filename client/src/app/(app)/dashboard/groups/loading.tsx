import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function GroupsLoading() {
  return (
    <div className={styles.wrapper}>
      <div className={styles.tabBar}>
        {[1, 2, 3].map((i) => (
          <div key={i} className={styles.tab}>
            <Bone w="100%" h="100%" r="0" />
          </div>
        ))}
      </div>
      <div className={styles.tabContent}>
        <div className={styles.messages}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={i % 2 === 0 ? styles.userMsg : styles.otherMsg}>
              {i % 2 !== 0 && <Bone w="30px" h="30px" r="50%" />}
              <Bone w={`${120 + i * 30}px`} h="36px" r="14px" />
            </div>
          ))}
        </div>
        <div className={styles.inputBar}>
          <Bone w="100%" h="44px" r="14px" />
        </div>
      </div>
    </div>
  );
}
