import type { ReactNode } from "react";
import styles from "./app-shell.module.css";

type PageHeadingProps = {
  title: string;
  description?: string;
  eyebrow?: string;
  children?: ReactNode;
};

export function PageHeading({
  title,
  description,
  eyebrow = "SIGNAL DESK / WORKSPACE",
  children,
}: PageHeadingProps) {
  return (
    <header className={styles.pageHeading}>
      <div className={styles.pageHeadingCopy}>
        <div className={styles.pageHeadingEyebrow}>
          <span aria-hidden="true" />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {children ? <div className={styles.pageHeadingActions}>{children}</div> : null}
    </header>
  );
}

type PageHeadingMetricProps = {
  label: string;
  value: ReactNode;
  note?: string;
};

export function PageHeadingMetric({ label, value, note }: PageHeadingMetricProps) {
  return (
    <div className={styles.pageHeadingMetric}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </div>
  );
}
