import styles from "./SkeletonBone.module.scss";

export function Bone({ w, h, r }: { w?: string; h?: string; r?: string }) {
  return (
    <div
      className={styles.bone}
      style={{ width: w ?? "100%", height: h ?? "16px", borderRadius: r ?? "6px" }}
    />
  );
}
