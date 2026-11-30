"use client";

import type { ReactNode } from "react";
import styles from "./app-shell.module.css";

type PageHeadingProps = {
  title: string;
  description?: string;
  children?: ReactNode;
};

export function PageHeading({ title, description, children }: PageHeadingProps) {
  return (
    <header className={styles.pageHeading}>
      <div className={styles.pageHeadingCopy}>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {children ? <div className={styles.pageHeadingActions}>{children}</div> : null}
    </header>
  );
}
